import { existsSync } from 'node:fs';
import { DateTime } from 'luxon';
import type Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/server/lib/errors';

// Phase 5 billing tests: webhook handlers, freeze matrix, cancel, dunning
// tokens, checkout guards, one-off purchase fulfilment. Stripe is always
// mocked; everything touching rows is DB-gated like the other suites.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.TOKEN_PEPPER ??= 'vitest-pepper';
process.env.RESEND_API_KEY = '';

const hasDb = Boolean(process.env.DATABASE_URL);

const stripeMock = {
  customers: { create: vi.fn(), update: vi.fn() },
  subscriptions: { create: vi.fn(), retrieve: vi.fn(), update: vi.fn(), list: vi.fn(), cancel: vi.fn() },
  subscriptionSchedules: { retrieve: vi.fn(), cancel: vi.fn(), release: vi.fn() },
  setupIntents: { create: vi.fn() },
  paymentIntents: { create: vi.fn() },
};
vi.mock('@/server/lib/stripe', () => ({
  STRIPE_API_VERSION: 'test',
  stripe: () => stripeMock,
}));

const EMAIL_SUFFIX = '@phase5-billing.lessence.test';
const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}${EMAIL_SUFFIX}`;

const DAY_MS = 24 * 60 * 60 * 1000;
const unix = (ms: number) => Math.floor(ms / 1000);

const fakeSub = (over: Record<string, unknown> = {}) =>
  ({
    id: 'sub_default',
    schedule: null,
    metadata: {},
    status: 'active',
    cancel_at: null,
    pause_collection: null,
    items: { data: [{ current_period_end: unix(Date.now() + 7 * DAY_MS) }] },
    ...over,
  }) as unknown as Stripe.Subscription;

const fakeInvoice = (over: Record<string, unknown> = {}) =>
  ({
    id: `in_${Math.random().toString(36).slice(2)}`,
    billing_reason: 'subscription_cycle',
    parent: { subscription_details: { subscription: 'sub_default' } },
    ...over,
  }) as unknown as Stripe.Invoice;

describe.skipIf(!hasDb)('billing (integration — requires DATABASE_URL)', () => {
  const cleanup = async () => {
    const { db } = await import('../src/server/lib/db');
    const users = await db.user.findMany({
      where: { email: { endsWith: EMAIL_SUFFIX } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await db.creditLedger.deleteMany({ where: { userId: { in: ids } } });
    await db.creditGrant.deleteMany({ where: { userId: { in: ids } } });
    await db.actionToken.deleteMany({ where: { userId: { in: ids } } });
    await db.presaleClaim.deleteMany({ where: { userId: { in: ids } } });
    await db.membership.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  };

  beforeAll(async () => {
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    await cleanup();
    const { db } = await import('../src/server/lib/db');
    await db.$disconnect();
  }, 120_000);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const makeUser = async (tag: string, extra: Record<string, unknown> = {}) => {
    const { db } = await import('../src/server/lib/db');
    return db.user.create({
      data: { name: `P5B ${tag}`, email: uniqueEmail(tag), passwordHash: 'x', ...extra },
    });
  };

  // —— invoice.paid ——

  it(
    'invoice.paid grants weekly credits exactly once per invoice, syncs the period, clears past_due',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { handleInvoicePaid } = await import('../src/server/services/billing');
      const { getBalance } = await import('../src/server/services/credits');

      const user = await makeUser('invpaid');
      const subId = `sub_${user.id}`;
      await db.membership.create({
        data: { userId: user.id, planCode: 'two', status: 'past_due', stripeSubscriptionId: subId },
      });
      const periodEnd = unix(Date.now() + 7 * DAY_MS);
      stripeMock.subscriptions.retrieve.mockResolvedValue(
        fakeSub({ id: subId, items: { data: [{ current_period_end: periodEnd }] } }),
      );

      const invoice = fakeInvoice({
        parent: { subscription_details: { subscription: subId } },
      });
      await handleInvoicePaid(invoice);
      // replayed delivery of the same invoice (WebhookEvent row was wiped by a
      // partial failure, say) must not grant twice
      await handleInvoicePaid(invoice);

      expect(await getBalance(user.id)).toBe(2);
      const grants = await db.creditGrant.findMany({ where: { userId: user.id } });
      expect(grants).toHaveLength(1);
      expect(grants[0].source).toBe('weekly');
      const ttlDays = (grants[0].expiresAt!.getTime() - Date.now()) / DAY_MS;
      expect(ttlDays).toBeGreaterThan(13.9);
      expect(ttlDays).toBeLessThanOrEqual(14);

      const membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(membership.status).toBe('active');
      expect(membership.currentPeriodEnd?.getTime()).toBe(periodEnd * 1000);
      expect(membership.startedAt).not.toBeNull();
    },
    120_000,
  );

  it(
    'a first invoice with no membership row creates one from the subscription metadata',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { handleInvoicePaid } = await import('../src/server/services/billing');
      const { getBalance } = await import('../src/server/services/credits');

      const user = await makeUser('firstinv');
      const subId = `sub_first_${user.id}`;
      stripeMock.subscriptions.retrieve.mockResolvedValue(
        fakeSub({ id: subId, metadata: { userId: user.id, planCode: 'one' } }),
      );

      await handleInvoicePaid(
        fakeInvoice({
          billing_reason: 'subscription_create',
          parent: { subscription_details: { subscription: subId } },
        }),
      );

      const membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(membership.status).toBe('active');
      expect(membership.planCode).toBe('one');
      expect(membership.stripeSubscriptionId).toBe(subId);
      expect(await getBalance(user.id)).toBe(1);
    },
    120_000,
  );

  it(
    'frozen membership: a paid invoice grants nothing and the status stays frozen',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { handleInvoicePaid } = await import('../src/server/services/billing');
      const { getBalance } = await import('../src/server/services/credits');

      const user = await makeUser('frozeninv');
      const subId = `sub_frozen_${user.id}`;
      await db.membership.create({
        data: { userId: user.id, planCode: 'two', status: 'frozen', stripeSubscriptionId: subId },
      });
      stripeMock.subscriptions.retrieve.mockResolvedValue(fakeSub({ id: subId }));

      await handleInvoicePaid(
        fakeInvoice({ parent: { subscription_details: { subscription: subId } } }),
      );

      expect(await getBalance(user.id)).toBe(0);
      const membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(membership.status).toBe('frozen');
    },
    120_000,
  );

  // —— presale conversion ——

  it(
    'subscription.created born from a founding schedule attaches the subscription and converts the claim',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { handleSubscriptionCreated } = await import('../src/server/services/billing');

      const user = await makeUser('convert');
      const scheduleId = `sch_${user.id}`;
      await db.membership.create({
        data: {
          userId: user.id,
          planCode: 'founding_two',
          status: 'pending_presale',
          founding: true,
          stripeScheduleId: scheduleId,
        },
      });
      // sequence left null so the presale suite's global sequence assertions
      // can never see a foreign number, even from an interrupted run
      await db.presaleClaim.create({
        data: {
          userId: user.id,
          stripeSetupIntentId: `seti_conv_${user.id}`,
          status: 'confirmed',
          confirmedAt: new Date(),
        },
      });

      const sub = fakeSub({ id: `sub_conv_${user.id}`, schedule: scheduleId });
      await handleSubscriptionCreated(sub);
      await handleSubscriptionCreated(sub); // redelivery — no change

      const membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(membership.status).toBe('active');
      expect(membership.stripeSubscriptionId).toBe(`sub_conv_${user.id}`);
      const claim = await db.presaleClaim.findUniqueOrThrow({ where: { userId: user.id } });
      expect(claim.status).toBe('converted');

      await db.presaleClaim.delete({ where: { userId: user.id } });
    },
    120_000,
  );

  // —— subscription sync ——

  it(
    'subscription.updated syncs status, cancelAt and pause state; deleted cancels',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { handleSubscriptionUpdated, handleSubscriptionDeleted } = await import(
        '../src/server/services/billing'
      );

      const user = await makeUser('sync');
      const subId = `sub_sync_${user.id}`;
      await db.membership.create({
        data: { userId: user.id, planCode: 'two', status: 'active', stripeSubscriptionId: subId },
      });

      const cancelAt = unix(Date.now() + 3 * DAY_MS);
      await handleSubscriptionUpdated(fakeSub({ id: subId, cancel_at: cancelAt }));
      let m = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(m.status).toBe('active');
      expect(m.cancelAt?.getTime()).toBe(cancelAt * 1000);

      await handleSubscriptionUpdated(fakeSub({ id: subId, status: 'past_due', cancel_at: null }));
      m = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(m.status).toBe('past_due');
      expect(m.cancelAt).toBeNull();

      const resumesAt = unix(Date.now() + 14 * DAY_MS);
      await handleSubscriptionUpdated(
        fakeSub({ id: subId, pause_collection: { behavior: 'void', resumes_at: resumesAt } }),
      );
      m = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(m.status).toBe('frozen');
      expect(m.frozenUntil?.getTime()).toBe(resumesAt * 1000);

      await handleSubscriptionDeleted(fakeSub({ id: subId }));
      m = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(m.status).toBe('cancelled');
      expect(m.frozenUntil).toBeNull();
    },
    120_000,
  );

  // —— dunning ——

  it(
    'invoice.payment_failed on a cycle marks past_due and mints a 7-day card_update token; checkout failures are ignored',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { handleInvoicePaymentFailed } = await import('../src/server/services/billing');

      const user = await makeUser('dun');
      const subId = `sub_dun_${user.id}`;
      await db.membership.create({
        data: { userId: user.id, planCode: 'two', status: 'active', stripeSubscriptionId: subId },
      });

      // a declined card at checkout is not a dunning case
      await handleInvoicePaymentFailed(
        fakeInvoice({
          billing_reason: 'subscription_create',
          parent: { subscription_details: { subscription: subId } },
        }),
      );
      expect(await db.actionToken.count({ where: { userId: user.id } })).toBe(0);

      await handleInvoicePaymentFailed(
        fakeInvoice({ parent: { subscription_details: { subscription: subId } } }),
      );
      const membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(membership.status).toBe('past_due');

      const tokens = await db.actionToken.findMany({ where: { userId: user.id } });
      expect(tokens).toHaveLength(1);
      expect(tokens[0].purpose).toBe('card_update');
      expect(tokens[0].usedAt).toBeNull();
      const ttlDays = (tokens[0].expiresAt.getTime() - Date.now()) / DAY_MS;
      expect(ttlDays).toBeGreaterThan(6.9);
      expect(ttlDays).toBeLessThanOrEqual(7);
    },
    120_000,
  );

  it(
    'card-update token: valid → SetupIntent; expired → 410; used once by the webhook → dead',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { startCardUpdate, handleCardUpdateSetupSucceeded } = await import(
        '../src/server/services/billing'
      );
      const { generateToken, hashToken } = await import('../src/server/lib/token');

      const user = await makeUser('token', { stripeCustomerId: `cus_tok_${Date.now()}` });
      const subId = `sub_tok_${user.id}`;
      await db.membership.create({
        data: { userId: user.id, planCode: 'two', status: 'past_due', stripeSubscriptionId: subId },
      });

      const raw = generateToken();
      const token = await db.actionToken.create({
        data: {
          tokenHash: hashToken(raw),
          purpose: 'card_update',
          userId: user.id,
          expiresAt: new Date(Date.now() + 7 * DAY_MS),
        },
      });

      stripeMock.setupIntents.create.mockResolvedValue({ id: 'seti_card', client_secret: 'cs_card' });
      const started = await startCardUpdate(raw);
      expect(started.clientSecret).toBe('cs_card');
      const [params] = stripeMock.setupIntents.create.mock.calls[0];
      expect(params.metadata).toEqual({ userId: user.id, purpose: 'card_update', tokenId: token.id });
      expect(params.payment_method_types).toEqual(['card']);

      // webhook lands the new card: defaults set on customer + subscription, token burned
      const intent = {
        id: 'seti_card',
        customer: user.stripeCustomerId,
        payment_method: 'pm_new',
        metadata: { userId: user.id, purpose: 'card_update', tokenId: token.id },
      } as unknown as Stripe.SetupIntent;
      await handleCardUpdateSetupSucceeded(intent);
      expect(stripeMock.customers.update).toHaveBeenCalledWith(user.stripeCustomerId, {
        invoice_settings: { default_payment_method: 'pm_new' },
      });
      expect(stripeMock.subscriptions.update).toHaveBeenCalledWith(subId, {
        default_payment_method: 'pm_new',
      });
      expect(
        (await db.actionToken.findUniqueOrThrow({ where: { id: token.id } })).usedAt,
      ).not.toBeNull();

      // redelivery is a no-op
      stripeMock.customers.update.mockClear();
      await handleCardUpdateSetupSucceeded(intent);
      expect(stripeMock.customers.update).not.toHaveBeenCalled();

      // the link is single-use
      const reuse = await startCardUpdate(raw).catch((e: unknown) => e);
      expect(reuse).toBeInstanceOf(HttpError);
      expect((reuse as HttpError).status).toBe(410);

      // and an expired link never starts
      const staleRaw = generateToken();
      await db.actionToken.create({
        data: {
          tokenHash: hashToken(staleRaw),
          purpose: 'card_update',
          userId: user.id,
          expiresAt: new Date(Date.now() - 1000),
        },
      });
      const stale = await startCardUpdate(staleRaw).catch((e: unknown) => e);
      expect(stale).toBeInstanceOf(HttpError);
      expect((stale as HttpError).status).toBe(410);
    },
    120_000,
  );

  // —— freeze matrix ——

  it(
    'freeze validation: 3rd freeze, sub-week freeze, and a 7th cumulative week are all rejected; year rollover resets',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { freezeMembership, resumeMembership } = await import('../src/server/services/billing');

      const user = await makeUser('freeze');
      const subId = `sub_frz_${user.id}`;
      const membership = await db.membership.create({
        data: { userId: user.id, planCode: 'two', status: 'active', stripeSubscriptionId: subId },
      });
      stripeMock.subscriptions.update.mockResolvedValue(fakeSub({ id: subId }));
      const year = DateTime.now().setZone('Australia/Melbourne').year;

      const expectReject = async (weeks: number, status: number) => {
        const err = await freezeMembership(user.id, weeks).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(HttpError);
        expect((err as HttpError).status).toBe(status);
      };

      // "5-day freeze" — freezes run in whole weeks, minimum one
      await expectReject(0, 400);
      await expectReject(5 / 7, 400);

      // 3rd freeze this year
      await db.membership.update({
        where: { id: membership.id },
        data: { freezeYear: year, freezesUsedThisYear: 2, freezeWeeksUsedTotal: 2 },
      });
      await expectReject(1, 409);

      // 7th cumulative week (5 used + 2 asked)
      await db.membership.update({
        where: { id: membership.id },
        data: { freezesUsedThisYear: 1, freezeWeeksUsedTotal: 5 },
      });
      await expectReject(2, 409);

      // last year's usage doesn't count — rollover resets the counters
      await db.membership.update({
        where: { id: membership.id },
        data: { freezeYear: year - 1, freezesUsedThisYear: 2, freezeWeeksUsedTotal: 6 },
      });
      await freezeMembership(user.id, 2);
      let m = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(m.status).toBe('frozen');
      expect(m.freezeYear).toBe(year);
      expect(m.freezesUsedThisYear).toBe(1);
      expect(m.freezeWeeksUsedTotal).toBe(2);
      const frozenDays = (m.frozenUntil!.getTime() - Date.now()) / DAY_MS;
      expect(frozenDays).toBeGreaterThan(13.9);
      expect(frozenDays).toBeLessThanOrEqual(14);
      const [, params] = stripeMock.subscriptions.update.mock.calls.at(-1)!;
      expect(params.pause_collection.behavior).toBe('void');
      expect(params.pause_collection.resumes_at).toBeGreaterThan(unix(Date.now()));

      // frozen membership can't stack another freeze
      await expectReject(1, 409);

      // resume clears the pause and the weeks stay spent
      await resumeMembership(user.id);
      m = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(m.status).toBe('active');
      expect(m.frozenUntil).toBeNull();
      expect(m.freezeWeeksUsedTotal).toBe(2);
      const [, resumeParams] = stripeMock.subscriptions.update.mock.calls.at(-1)!;
      expect(resumeParams.pause_collection).toBe('');
    },
    120_000,
  );

  // —— cancel ——

  it(
    'cancel sets cancel_at_period_end and records cancelAt; a pre-opening founding member cancels the schedule instead',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { cancelMembership } = await import('../src/server/services/billing');

      const user = await makeUser('cancel');
      const subId = `sub_cxl_${user.id}`;
      await db.membership.create({
        data: { userId: user.id, planCode: 'two', status: 'active', stripeSubscriptionId: subId },
      });
      const cancelAtUnix = unix(Date.now() + 4 * DAY_MS);
      stripeMock.subscriptions.update.mockResolvedValue(fakeSub({ id: subId, cancel_at: cancelAtUnix }));

      const { cancelAt } = await cancelMembership(user.id);
      expect(cancelAt?.getTime()).toBe(cancelAtUnix * 1000);
      expect(stripeMock.subscriptions.update).toHaveBeenCalledWith(subId, {
        cancel_at_period_end: true,
      });
      const m = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(m.cancelAt?.getTime()).toBe(cancelAtUnix * 1000);
      expect(m.status).toBe('active'); // stays active until the deletion webhook

      // founding member before opening day: schedule only, no subscription
      const founder = await makeUser('cancel-founder');
      await db.membership.create({
        data: {
          userId: founder.id,
          planCode: 'founding_two',
          status: 'pending_presale',
          founding: true,
          stripeScheduleId: `sch_cxl_${founder.id}`,
        },
      });
      stripeMock.subscriptionSchedules.retrieve.mockResolvedValue({
        id: `sch_cxl_${founder.id}`,
        status: 'not_started',
      });
      await cancelMembership(founder.id);
      expect(stripeMock.subscriptionSchedules.cancel).toHaveBeenCalledWith(`sch_cxl_${founder.id}`);
      const fm = await db.membership.findUniqueOrThrow({ where: { userId: founder.id } });
      expect(fm.status).toBe('cancelled');
    },
    120_000,
  );

  // —— checkout ——

  it(
    'checkout: an existing live membership is refused; otherwise a default_incomplete card-only subscription is created',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { startMembershipCheckout } = await import('../src/server/services/billing');

      const busyUser = await makeUser('checkout-busy');
      await db.membership.create({
        data: { userId: busyUser.id, planCode: 'two', status: 'active', stripeSubscriptionId: `sub_busy_${busyUser.id}` },
      });
      const refused = await startMembershipCheckout(busyUser.id, 'two').catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(HttpError);
      expect((refused as HttpError).status).toBe(409);

      const user = await makeUser('checkout');
      stripeMock.customers.create.mockResolvedValue({ id: `cus_co_${user.id}` });
      stripeMock.subscriptions.list.mockResolvedValue({ data: [] });
      stripeMock.subscriptions.create.mockResolvedValue({ id: 'sub_co_1' });
      stripeMock.subscriptions.retrieve.mockResolvedValue({
        id: 'sub_co_1',
        latest_invoice: { confirmation_secret: { client_secret: 'pi_secret_co' } },
      });

      const plan = await db.plan.findUniqueOrThrow({ where: { code: 'two' } });
      const started = await startMembershipCheckout(user.id, 'two');
      expect(started.clientSecret).toBe('pi_secret_co');
      expect(started.dueTodayCents).toBe(5600);

      const [params] = stripeMock.subscriptions.create.mock.calls[0];
      expect(params.items).toEqual([{ price: plan.stripePriceId, quantity: 1 }]);
      expect(params.payment_behavior).toBe('default_incomplete');
      expect(params.payment_settings).toEqual({
        save_default_payment_method: 'on_subscription',
        payment_method_types: ['card'],
      });
      expect(params.metadata).toEqual({ userId: user.id, planCode: 'two' });

      // no membership row until the webhook says paid
      expect(await db.membership.findUnique({ where: { userId: user.id } })).toBeNull();
    },
    120_000,
  );

  // —— one-off purchases ——

  it(
    'payment_intent.succeeded fulfils a purchase exactly once with the right validity; foreign intents are ignored',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { fulfillPurchase } = await import('../src/server/services/purchases');
      const { getBalance } = await import('../src/server/services/credits');

      const user = await makeUser('purchase');
      const intent = {
        id: `pi_${user.id}`,
        metadata: { kind: 'lessence_purchase', userId: user.id, product: 'pack_5' },
      } as unknown as Stripe.PaymentIntent;

      await fulfillPurchase(intent);
      await fulfillPurchase(intent); // replay → still one grant

      expect(await getBalance(user.id)).toBe(5);
      const grants = await db.creditGrant.findMany({ where: { userId: user.id } });
      expect(grants).toHaveLength(1);
      expect(grants[0].source).toBe('pack_5');
      const ttlDays = (grants[0].expiresAt!.getTime() - Date.now()) / DAY_MS;
      expect(ttlDays).toBeGreaterThan(85); // ~3 months
      expect(ttlDays).toBeLessThan(95);

      // an intent that isn't ours (e.g. a subscription invoice) does nothing
      await fulfillPurchase({ id: 'pi_foreign', metadata: {} } as unknown as Stripe.PaymentIntent);
      expect(await getBalance(user.id)).toBe(5);

      // casual validity defaults to one month (deviation log)
      const casualUser = await makeUser('casual');
      await fulfillPurchase({
        id: `pi_casual_${casualUser.id}`,
        metadata: { kind: 'lessence_purchase', userId: casualUser.id, product: 'casual' },
      } as unknown as Stripe.PaymentIntent);
      const casualGrant = await db.creditGrant.findFirstOrThrow({
        where: { userId: casualUser.id },
      });
      expect(casualGrant.remaining).toBe(1);
      const casualDays = (casualGrant.expiresAt!.getTime() - Date.now()) / DAY_MS;
      expect(casualDays).toBeGreaterThan(27);
      expect(casualDays).toBeLessThan(32);
    },
    120_000,
  );
});
