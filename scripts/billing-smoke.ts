import '../prisma/load-env';
import type Stripe from 'stripe';
import { db } from '../src/server/lib/db';
import { stripe } from '../src/server/lib/stripe';
import {
  cancelMembership,
  freezeMembership,
  handleCardUpdateSetupSucceeded,
  handleInvoicePaid,
  handleInvoicePaymentFailed,
  resumeMembership,
  startCardUpdate,
  startMembershipCheckout,
} from '../src/server/services/billing';
import { getBalance } from '../src/server/services/credits';
import { fulfillPurchase, startPurchase } from '../src/server/services/purchases';

// `pnpm tsx scripts/billing-smoke.ts [--keep]` — the Phase 5 acceptance
// walkthrough: join Two-a-week (real incomplete subscription, first invoice
// paid with Stripe's test card) → 2 credits with ledger + 14-day expiry → buy
// a 5-pack → +5 → freeze (Stripe collection paused; a cycle invoice grants
// nothing) → resume → cancel (cancel_at_period_end, end of paid week) →
// dunning (past_due + working one-tap single-use card-update link, new card
// landing on customer + subscription).
//
// Webhook *handlers* are invoked directly with the real Stripe objects the
// deployed route would receive — signature/idempotency plumbing is covered by
// tests/stripe-webhook.test.ts, and a real weekly cycle can't be waited out
// in a smoke run. The one crafted object is the cycle-failure invoice
// (billing_reason subscription_cycle), since only time can mint a real one.
// Cleans up after itself unless --keep is passed. Test mode only.

function fail(message: string): never {
  throw new Error(`SMOKE FAIL: ${message}`);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const piIdOf = (clientSecret: string) => clientSecret.split('_secret')[0];

async function main(): Promise<void> {
  const keep = process.argv.includes('--keep');
  if (!process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')) {
    throw new Error('refusing to run: STRIPE_SECRET_KEY is not a test-mode key');
  }

  const email = `billing-smoke-${Date.now()}@lessence.test`;
  const user = await db.user.create({
    data: { name: 'Billing Smoke', email, passwordHash: 'not-a-login' },
  });
  console.log(`user ${email}`);

  try {
    // —— 1. join Two-a-week ——
    const checkout = await startMembershipCheckout(user.id, 'two');
    if (checkout.dueTodayCents !== 5600) fail(`due today ${checkout.dueTodayCents}, wanted 5600`);
    const piId = piIdOf(checkout.clientSecret);
    if (!piId.startsWith('pi_')) fail(`unexpected client secret shape ${piId}`);
    await stripe().paymentIntents.confirm(piId, { payment_method: 'pm_card_visa' });
    console.log(`first invoice paid ($56, test card) via ${piId}`);

    const freshUser = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    const customerId = freshUser.stripeCustomerId ?? fail('no stripe customer recorded');
    const subs = await stripe().subscriptions.list({ customer: customerId, limit: 3 });
    const sub = subs.data[0] ?? fail('no subscription on customer');
    const invoiceId =
      typeof sub.latest_invoice === 'string' ? sub.latest_invoice : sub.latest_invoice?.id;
    const invoice = await stripe().invoices.retrieve(invoiceId ?? fail('no latest invoice'));
    if (invoice.status !== 'paid') fail(`invoice status ${invoice.status}, wanted paid`);

    // the webhook route's handler, fed the exact object Stripe would deliver
    await handleInvoicePaid(invoice);
    await handleInvoicePaid(invoice); // replay must not double-grant

    let membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
    if (membership.status !== 'active') fail(`membership ${membership.status}, wanted active`);
    if (!membership.currentPeriodEnd) fail('currentPeriodEnd not synced');
    if ((await getBalance(user.id)) !== 2) fail(`balance ${await getBalance(user.id)}, wanted 2`);
    const weeklyGrant = await db.creditGrant.findFirstOrThrow({
      where: { userId: user.id, source: 'weekly' },
    });
    const ttl = (weeklyGrant.expiresAt!.getTime() - Date.now()) / DAY_MS;
    if (ttl < 13.9 || ttl > 14) fail(`weekly grant expiry ${ttl.toFixed(2)}d, wanted ~14`);
    const ledger = await db.creditLedger.findFirstOrThrow({
      where: { userId: user.id, reason: 'weekly_grant' },
    });
    if (ledger.delta !== 2 || ledger.balanceAfter !== 2) fail('weekly ledger row wrong');
    console.log(
      `membership active · 2 credits granted, expire in ${ttl.toFixed(1)}d, ledger +2 → 2`,
    );

    // —— 2. buy a 5-pack ——
    const purchase = await startPurchase(user.id, 'pack_5');
    if (purchase.amountCents !== 17500) fail(`pack amount ${purchase.amountCents}`);
    const packPi = piIdOf(purchase.clientSecret);
    await stripe().paymentIntents.confirm(packPi, { payment_method: 'pm_card_visa' });
    const paidPi = await stripe().paymentIntents.retrieve(packPi);
    if (paidPi.status !== 'succeeded') fail(`pack PI ${paidPi.status}`);
    await fulfillPurchase(paidPi);
    await fulfillPurchase(paidPi); // replay
    if ((await getBalance(user.id)) !== 7) fail(`balance ${await getBalance(user.id)}, wanted 7`);
    console.log('5-pack bought ($175, test card) · +5 credits → 7');

    // —— 3. freeze: collection paused, a cycle invoice grants nothing ——
    await freezeMembership(user.id, 1);
    const pausedSub = await stripe().subscriptions.retrieve(sub.id);
    if (pausedSub.pause_collection?.behavior !== 'void') fail('Stripe collection not paused');
    membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
    if (membership.status !== 'frozen') fail(`membership ${membership.status}, wanted frozen`);

    const cycleInvoice = {
      ...invoice,
      id: `in_smoke_frozen_${Date.now()}`,
      billing_reason: 'subscription_cycle',
    } as Stripe.Invoice;
    await handleInvoicePaid(cycleInvoice);
    if ((await getBalance(user.id)) !== 7) fail('frozen membership was granted credits');
    console.log('frozen · Stripe pause_collection=void · cycle invoice granted nothing');

    await resumeMembership(user.id);
    const resumedSub = await stripe().subscriptions.retrieve(sub.id);
    if (resumedSub.pause_collection) fail('pause_collection still set after resume');
    console.log('resumed · collection live again');

    // —— 4. cancel: effective end of the paid week ——
    const { cancelAt } = await cancelMembership(user.id);
    const cancelledSub = await stripe().subscriptions.retrieve(sub.id);
    if (!cancelledSub.cancel_at_period_end) fail('cancel_at_period_end not set');
    const periodEnd = Math.max(...cancelledSub.items.data.map((i) => i.current_period_end)) * 1000;
    if (!cancelAt || Math.abs(cancelAt.getTime() - periodEnd) > 60_000) {
      fail(`cancelAt ${cancelAt?.toISOString()} ≠ period end ${new Date(periodEnd).toISOString()}`);
    }
    console.log(`cancelled · effective ${cancelAt.toISOString()} (end of paid week)`);

    // —— 5. dunning: cycle payment fails → past_due + one-tap link ——
    const captured: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      captured.push(args.join(' '));
      origLog(...args);
    };
    try {
      await handleInvoicePaymentFailed({
        id: `in_smoke_dun_${Date.now()}`,
        billing_reason: 'subscription_cycle',
        parent: { subscription_details: { subscription: sub.id } },
      } as unknown as Stripe.Invoice);
    } finally {
      console.log = origLog;
    }
    membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
    if (membership.status !== 'past_due') fail(`membership ${membership.status}, wanted past_due`);
    const linkMatch = captured.join('\n').match(/\/account\/card\?token=([A-Za-z0-9_-]+)/);
    const rawToken = linkMatch?.[1] ?? fail('dunning email carried no card-update link');
    console.log('payment failure → past_due, one-tap link emailed (console mode)');

    const { clientSecret: cardSecret } = await startCardUpdate(rawToken);
    const cardSetupId = cardSecret.split('_secret')[0];
    await stripe().setupIntents.confirm(cardSetupId, { payment_method: 'pm_card_mastercard' });
    const confirmedSetup = await stripe().setupIntents.retrieve(cardSetupId);
    await handleCardUpdateSetupSucceeded(confirmedSetup);

    const customer = (await stripe().customers.retrieve(customerId)) as Stripe.Customer;
    const newDefault = customer.invoice_settings?.default_payment_method;
    const newPm = typeof newDefault === 'string' ? newDefault : newDefault?.id;
    const setupPm =
      typeof confirmedSetup.payment_method === 'string'
        ? confirmedSetup.payment_method
        : confirmedSetup.payment_method?.id;
    if (!newPm || newPm !== setupPm) fail('new card is not the customer default');
    const subAfter = await stripe().subscriptions.retrieve(sub.id);
    const subDefault =
      typeof subAfter.default_payment_method === 'string'
        ? subAfter.default_payment_method
        : subAfter.default_payment_method?.id;
    if (subDefault !== setupPm) fail('new card is not the subscription default');
    const reused = await startCardUpdate(rawToken).then(
      () => fail('used card-update link worked twice'),
      (e: unknown) => e as { status?: number },
    );
    if (reused.status !== 410) fail(`re-used link gave ${reused.status}, wanted 410`);
    console.log('new card saved via one-tap link · defaults updated · link now dead');

    console.log('\nSMOKE PASS');
  } finally {
    if (keep) {
      console.log('--keep: leaving Stripe objects and DB rows in place');
    } else {
      const fresh = await db.user.findUnique({ where: { id: user.id } });
      if (fresh?.stripeCustomerId) {
        const subs = await stripe().subscriptions.list({ customer: fresh.stripeCustomerId });
        for (const s of subs.data) {
          if (s.status !== 'canceled') await stripe().subscriptions.cancel(s.id);
        }
        await stripe().customers.del(fresh.stripeCustomerId);
      }
      await db.creditLedger.deleteMany({ where: { userId: user.id } });
      await db.creditGrant.deleteMany({ where: { userId: user.id } });
      await db.actionToken.deleteMany({ where: { userId: user.id } });
      await db.membership.deleteMany({ where: { userId: user.id } });
      await db.user.deleteMany({ where: { id: user.id } });
      console.log('cleaned up (Stripe subscription + customer, DB rows)');
    }
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
