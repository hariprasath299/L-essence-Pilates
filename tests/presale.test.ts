import { existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/server/lib/errors';

// Phase 4 presale tests. Pure tests (schedule payload, opening instant) run
// everywhere; everything touching PresaleClaim runs only with Neon
// credentials, like the other integration suites. Stripe is always mocked —
// no test talks to Stripe.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.TOKEN_PEPPER ??= 'vitest-pepper';
process.env.RESEND_API_KEY = ''; // console mode — tests never send real email

const hasDb = Boolean(process.env.DATABASE_URL);

// —— Stripe mock: every call the presale service makes, spy-able ——
const stripeMock = {
  setupIntents: { create: vi.fn(), retrieve: vi.fn() },
  customers: { create: vi.fn(), update: vi.fn() },
  subscriptionSchedules: { create: vi.fn(), retrieve: vi.fn(), cancel: vi.fn() },
  subscriptions: { cancel: vi.fn() },
  invoices: { list: vi.fn() },
  refunds: { create: vi.fn() },
};
vi.mock('@/server/lib/stripe', () => ({
  STRIPE_API_VERSION: 'test',
  stripe: () => stripeMock,
}));

const EMAIL_SUFFIX = '@phase4-tests.lessence.test';
const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}${EMAIL_SUFFIX}`;

describe('schedule payload (pure)', () => {
  it('opening day is midnight 5 Oct 2026 Melbourne — AEDT, the day after the DST change', async () => {
    const { openingDayUtc } = await import('../src/server/services/presale');
    // Melbourne enters AEDT (UTC+11) on Sun 4 Oct 2026, so midnight Monday
    // 5 Oct local is 13:00 UTC on the 4th — not 14:00 (the AEST arithmetic).
    expect(openingDayUtc().toISOString()).toBe('2026-10-04T13:00:00.000Z');
  });

  it('builds phase 1 = founding price × 52 weeks, phase 2 = standard price, released', async () => {
    const { buildSchedulePayload, openingDayUtc } = await import(
      '../src/server/services/presale'
    );
    const payload = buildSchedulePayload('cus_123', 'price_founding', 'price_two');
    expect(payload).toEqual({
      customer: 'cus_123',
      start_date: Math.floor(openingDayUtc().getTime() / 1000),
      end_behavior: 'release',
      phases: [
        {
          items: [{ price: 'price_founding', quantity: 1 }],
          duration: { interval: 'week', interval_count: 52 },
        },
        {
          items: [{ price: 'price_two', quantity: 1 }],
          duration: { interval: 'week', interval_count: 1 },
        },
      ],
    });
  });
});

describe.skipIf(!hasDb)('presale (integration — requires DATABASE_URL)', () => {
  const cleanup = async () => {
    const { db } = await import('../src/server/lib/db');
    const users = await db.user.findMany({
      where: { email: { endsWith: EMAIL_SUFFIX } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await db.membership.deleteMany({ where: { userId: { in: ids } } });
    await db.presaleClaim.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  };

  beforeAll(async () => {
    await cleanup(); // leftovers from an interrupted previous run
  }, 120_000);

  afterAll(async () => {
    await cleanup();
    const { db } = await import('../src/server/lib/db');
    await db.$disconnect();
  }, 120_000);

  const makeUser = async (tag: string) => {
    const { db } = await import('../src/server/lib/db');
    return db.user.create({
      data: { name: `P4 ${tag}`, email: uniqueEmail(tag), passwordHash: 'x' },
    });
  };

  it(
    'startClaim creates customer + SetupIntent + pending claim, and resumes (not duplicates) on retry',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { startClaim } = await import('../src/server/services/presale');
      const user = await makeUser('start');

      stripeMock.customers.create.mockResolvedValue({ id: 'cus_test_1' });
      stripeMock.setupIntents.create.mockResolvedValue({
        id: `seti_start_${user.id}`,
        client_secret: 'cs_first',
      });
      const first = await startClaim(user.id);
      expect(first.clientSecret).toBe('cs_first');
      expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).stripeCustomerId).toBe(
        'cus_test_1',
      );
      const claim = await db.presaleClaim.findUniqueOrThrow({ where: { userId: user.id } });
      expect(claim.status).toBe('pending_card');
      expect(claim.sequence).toBeNull();

      // second call resumes the same SetupIntent instead of minting another
      stripeMock.setupIntents.retrieve.mockResolvedValue({
        id: claim.stripeSetupIntentId,
        client_secret: 'cs_resumed',
      });
      const again = await startClaim(user.id);
      expect(again.clientSecret).toBe('cs_resumed');
      expect(stripeMock.setupIntents.create).toHaveBeenCalledTimes(1);
      expect(await db.presaleClaim.count({ where: { userId: user.id } })).toBe(1);
    },
    120_000,
  );

  it(
    'confirmClaim allocates the sequence, sets the default payment method, creates the schedule from Plan price ids, upserts the membership — and a redelivery changes nothing',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { confirmClaim, getStatus } = await import('../src/server/services/presale');
      const user = await makeUser('confirm');
      const setupIntentId = `seti_confirm_${user.id}`;
      await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: 'cus_conf_1' } });
      await db.presaleClaim.create({ data: { userId: user.id, stripeSetupIntentId: setupIntentId } });

      stripeMock.setupIntents.retrieve.mockResolvedValue({
        id: setupIntentId,
        customer: 'cus_conf_1',
        payment_method: 'pm_conf_1',
      });
      stripeMock.subscriptionSchedules.create.mockResolvedValue({ id: 'sub_sched_conf_1' });

      const before = (await getStatus()).confirmed;
      await confirmClaim(setupIntentId);

      const claim = await db.presaleClaim.findUniqueOrThrow({ where: { userId: user.id } });
      expect(claim.status).toBe('confirmed');
      expect(claim.sequence).toBeGreaterThan(0);
      expect(claim.confirmedAt).not.toBeNull();
      expect((await getStatus()).confirmed).toBe(before + 1);

      expect(stripeMock.customers.update).toHaveBeenCalledWith('cus_conf_1', {
        invoice_settings: { default_payment_method: 'pm_conf_1' },
      });

      const [founding, standard] = await Promise.all([
        db.plan.findUniqueOrThrow({ where: { code: 'founding_two' } }),
        db.plan.findUniqueOrThrow({ where: { code: 'two' } }),
      ]);
      const [payload, options] = stripeMock.subscriptionSchedules.create.mock.calls[0];
      expect(payload.customer).toBe('cus_conf_1');
      expect(payload.phases[0].items[0].price).toBe(founding.stripePriceId);
      expect(payload.phases[0].duration).toEqual({ interval: 'week', interval_count: 52 });
      expect(payload.phases[1].items[0].price).toBe(standard.stripePriceId);
      expect(options.idempotencyKey).toBe(`presale-schedule-${claim.id}`);

      const membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
      expect(membership.status).toBe('pending_presale');
      expect(membership.founding).toBe(true);
      expect(membership.planCode).toBe('founding_two');
      expect(membership.stripeScheduleId).toBe('sub_sched_conf_1');

      // Stripe redelivers a distinct event for the same intent → no new
      // sequence, no second schedule
      const schedulesBefore = stripeMock.subscriptionSchedules.create.mock.calls.length;
      await confirmClaim(setupIntentId);
      const after = await db.presaleClaim.findUniqueOrThrow({ where: { userId: user.id } });
      expect(after.sequence).toBe(claim.sequence);
      expect(stripeMock.subscriptionSchedules.create.mock.calls.length).toBe(schedulesBefore);
    },
    120_000,
  );

  it(
    'a SetupIntent with no claim behind it is ignored',
    async () => {
      const { confirmClaim, getStatus } = await import('../src/server/services/presale');
      const before = (await getStatus()).confirmed;
      await confirmClaim('seti_unknown_never_created');
      expect((await getStatus()).confirmed).toBe(before);
    },
    120_000,
  );

  it(
    'expireStaleClaims deletes pending_card claims older than 24h and keeps fresh ones',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { expireStaleClaims } = await import('../src/server/services/presale');
      const stale = await makeUser('stale');
      const fresh = await makeUser('fresh');
      await db.presaleClaim.create({
        data: {
          userId: stale.id,
          stripeSetupIntentId: `seti_stale_${stale.id}`,
          createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        },
      });
      await db.presaleClaim.create({
        data: { userId: fresh.id, stripeSetupIntentId: `seti_fresh_${fresh.id}` },
      });

      await expireStaleClaims();
      expect(await db.presaleClaim.findUnique({ where: { userId: stale.id } })).toBeNull();
      expect(await db.presaleClaim.findUnique({ where: { userId: fresh.id } })).not.toBeNull();
    },
    120_000,
  );

  it(
    'concurrency: 20 parallel allocations against a near-full state → no duplicate sequences, nobody past 100, the rest miss out',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { allocateSequence, getStatus } = await import('../src/server/services/presale');

      // fixture-fill confirmed claims to exactly 95 (sequences continue from
      // the current global max, so uniqueness holds)
      const status = await getStatus();
      const toFill = 95 - status.confirmed;
      expect(toFill).toBeGreaterThan(0);
      const head = await db.presaleClaim.aggregate({ _max: { sequence: true } });
      let seq = head._max.sequence ?? 0;
      for (let i = 0; i < toFill; i++) {
        const user = await makeUser(`fill${i}`);
        await db.presaleClaim.create({
          data: {
            userId: user.id,
            stripeSetupIntentId: `seti_fill_${user.id}`,
            status: 'confirmed',
            sequence: ++seq,
            confirmedAt: new Date(),
          },
        });
      }
      expect((await getStatus()).confirmed).toBe(95);

      const contenders: string[] = [];
      for (let i = 0; i < 20; i++) {
        const user = await makeUser(`race${i}`);
        const claim = await db.presaleClaim.create({
          data: { userId: user.id, stripeSetupIntentId: `seti_race_${user.id}` },
        });
        contenders.push(claim.id);
      }

      const results = await Promise.all(contenders.map((id) => allocateSequence(id)));
      const confirmed = results.filter((r) => r.outcome === 'confirmed');
      const missed = results.filter((r) => r.outcome === 'missed_out');
      expect(confirmed.length).toBe(5);
      expect(missed.length).toBe(15);

      const sequences = confirmed
        .map((r) => (r.outcome === 'confirmed' ? r.sequence : -1))
        .sort((a, b) => a - b);
      expect(new Set(sequences).size).toBe(5); // no duplicates
      expect(Math.max(...sequences)).toBeLessThanOrEqual(100); // nobody past the cap

      const final = await getStatus();
      expect(final.confirmed).toBe(100);
      expect(final.remaining).toBe(0);
      expect(final.soldOut).toBe(true);

      // global invariant: every confirmed sequence in the DB is unique
      const all = await db.presaleClaim.findMany({
        where: { status: 'confirmed' },
        select: { sequence: true },
      });
      const values = all.map((c) => c.sequence);
      expect(new Set(values).size).toBe(values.length);
    },
    300_000,
  );

  it(
    'sold-out gates: startClaim refuses with 409, and a straggler claim allocates to missed_out',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { startClaim, allocateSequence, getStatus } = await import(
        '../src/server/services/presale'
      );
      expect((await getStatus()).soldOut).toBe(true); // state left by the previous test

      const late = await makeUser('late');
      const refused = await startClaim(late.id).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(HttpError);
      expect((refused as HttpError).status).toBe(409);

      // a card save that was already in flight when #100 sold
      const straggler = await makeUser('straggler');
      const claim = await db.presaleClaim.create({
        data: { userId: straggler.id, stripeSetupIntentId: `seti_late_${straggler.id}` },
      });
      const result = await allocateSequence(claim.id);
      expect(result.outcome).toBe('missed_out');
      const row = await db.presaleClaim.findUniqueOrThrow({ where: { id: claim.id } });
      expect(row.status).toBe('missed_out');
      expect(row.sequence).toBeNull();
    },
    120_000,
  );
});
