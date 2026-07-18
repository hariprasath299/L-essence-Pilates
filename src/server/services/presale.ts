import { DateTime } from 'luxon';
import type Stripe from 'stripe';
import { MembershipStatus, PlanCode, PresaleStatus } from '../../generated/prisma/enums';
import { db } from '../lib/db';
import {
  presaleConfirmationEmail,
  presaleMissedOutEmail,
  presaleRefundEmail,
  sendEmail,
} from '../lib/email';
import { HttpError } from '../lib/errors';
import { stripe } from '../lib/stripe';
import { MEL } from '../lib/time';

// Founding-membership presale (phases/PHASE-4-presale.md). First 100 members,
// $0 today: a SetupIntent saves the card, the subscription is *scheduled* to
// start on opening day, never billed here. Sequence numbers are allocated only
// in confirmClaim, inside a Serializable transaction — the unique constraint
// on PresaleClaim.sequence is the backstop, not the mechanism.

export const PRESALE_CAP = 100;

/** Opening day, first debit: Mon 5 Oct 2026, midnight Melbourne. */
export function openingDayUtc(): Date {
  return DateTime.fromISO('2026-10-05T00:00:00', { zone: MEL }).toUTC().toJSDate();
}

export type PresaleStatusSummary = { confirmed: number; remaining: number; soldOut: boolean };

export async function getStatus(): Promise<PresaleStatusSummary> {
  const confirmed = await db.presaleClaim.count({ where: { status: PresaleStatus.confirmed } });
  const remaining = Math.max(0, PRESALE_CAP - confirmed);
  return { confirmed, remaining, soldOut: remaining === 0 };
}

const SOLD_OUT = 'All 100 founding memberships are taken.';

export type StartClaimResult = { clientSecret: string };

/**
 * Create (or resume) this user's claim and the SetupIntent behind it.
 * Reused while pending_card so a page reload doesn't strand the user; any
 * settled claim (confirmed, missed out, refunded, converted) is final.
 */
export async function startClaim(userId: string): Promise<StartClaimResult> {
  if ((await getStatus()).soldOut) throw new HttpError(409, SOLD_OUT);

  const user = await db.user.findUnique({ where: { id: userId }, include: { presaleClaim: true } });
  if (!user) throw new HttpError(401, 'Sign in to continue.');

  const resume = async (claim: { stripeSetupIntentId: string }) => {
    const intent = await stripe().setupIntents.retrieve(claim.stripeSetupIntentId);
    if (!intent.client_secret) throw new HttpError(500, 'Stripe did not return a client secret.');
    return { clientSecret: intent.client_secret };
  };

  if (user.presaleClaim) {
    if (user.presaleClaim.status === PresaleStatus.pending_card) return resume(user.presaleClaim);
    throw new HttpError(409, 'You already have a founding membership claim on this account.');
  }

  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe().customers.create({
      email: user.email,
      name: user.name,
      ...(user.phone ? { phone: user.phone } : {}),
      metadata: { userId: user.id },
    });
    customerId = customer.id;
    await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: customerId } });
  }

  const intent = await stripe().setupIntents.create({
    customer: customerId,
    usage: 'off_session',
    // cards only: the saved method must support unattended weekly debits, and
    // the dashboard's default method list includes redirect-based ones that don't
    payment_method_types: ['card'],
    metadata: { userId: user.id },
  });
  if (!intent.client_secret) throw new HttpError(500, 'Stripe did not return a client secret.');

  try {
    await db.presaleClaim.create({ data: { userId: user.id, stripeSetupIntentId: intent.id } });
  } catch (error) {
    // two tabs raced the unique userId constraint — resume the winner's claim
    if ((error as { code?: string }).code === 'P2002') {
      const existing = await db.presaleClaim.findUnique({ where: { userId: user.id } });
      if (existing?.status === PresaleStatus.pending_card) return resume(existing);
      throw new HttpError(409, 'You already have a founding membership claim on this account.');
    }
    throw error;
  }

  return { clientSecret: intent.client_secret };
}

/**
 * The Subscription Schedule for a confirmed founding member: 52 weeks at the
 * founding price from opening day (the phase spec's "52 weekly iterations",
 * expressed as this API version's `duration`), then one week at the standard
 * two-a-week price which `release` lets run on indefinitely.
 * Pure — exists so tests can pin the payload shape without Stripe.
 */
export function buildSchedulePayload(
  customerId: string,
  foundingPriceId: string,
  standardPriceId: string,
): Stripe.SubscriptionScheduleCreateParams {
  return {
    customer: customerId,
    start_date: Math.floor(openingDayUtc().getTime() / 1000),
    end_behavior: 'release',
    phases: [
      {
        items: [{ price: foundingPriceId, quantity: 1 }],
        duration: { interval: 'week', interval_count: 52 },
      },
      {
        items: [{ price: standardPriceId, quantity: 1 }],
        duration: { interval: 'week', interval_count: 1 },
      },
    ],
  };
}

// Serialization failures arrive as Prisma P2034 through the classic engine
// and as DriverAdapterError{ cause.kind: 'TransactionWriteConflict' } through
// the pg driver adapter this app runs on.
const isSerializationConflict = (error: unknown): boolean => {
  const e = error as { code?: string; message?: string; cause?: { kind?: string } };
  return (
    e?.code === 'P2034' ||
    e?.cause?.kind === 'TransactionWriteConflict' ||
    (typeof e?.message === 'string' && e.message.includes('TransactionWriteConflict'))
  );
};

type Allocation =
  | { outcome: 'confirmed'; sequence: number }
  | { outcome: 'missed_out' }
  | { outcome: 'already_settled' };

/**
 * Allocate the next sequence number (or miss out at the cap) atomically.
 * Serializable so two concurrent webhook deliveries cannot both read the same
 * count/max; conflicts retry. Exported for the concurrency tests.
 */
export async function allocateSequence(claimId: string): Promise<Allocation> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
          const claim = await tx.presaleClaim.findUnique({ where: { id: claimId } });
          if (!claim || claim.status !== PresaleStatus.pending_card) {
            return { outcome: 'already_settled' } as const;
          }

          const confirmed = await tx.presaleClaim.count({
            where: { status: PresaleStatus.confirmed },
          });
          if (confirmed >= PRESALE_CAP) {
            await tx.presaleClaim.update({
              where: { id: claimId },
              data: { status: PresaleStatus.missed_out },
            });
            return { outcome: 'missed_out' } as const;
          }

          const head = await tx.presaleClaim.aggregate({ _max: { sequence: true } });
          const sequence = (head._max.sequence ?? 0) + 1;
          await tx.presaleClaim.update({
            where: { id: claimId },
            data: { status: PresaleStatus.confirmed, sequence, confirmedAt: new Date() },
          });
          return { outcome: 'confirmed', sequence } as const;
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (error) {
      if (isSerializationConflict(error) && attempt < 30) {
        // jittered backoff — under heavy contention (webhook bursts) immediate
        // retries would keep colliding with each other
        await new Promise((r) => setTimeout(r, Math.random() * 40 * attempt));
        continue;
      }
      throw error;
    }
  }
}

/**
 * Settle a claim after Stripe reports its SetupIntent succeeded. Called only
 * from the webhook (never from client-side success). Throws on our own
 * failures so the webhook 500s and Stripe retries; every step after the
 * sequence allocation is idempotent, so a retry resumes where it failed.
 */
export async function confirmClaim(setupIntentId: string): Promise<void> {
  const claim = await db.presaleClaim.findUnique({
    where: { stripeSetupIntentId: setupIntentId },
    include: { user: true },
  });
  if (!claim) {
    // a SetupIntent we didn't create (or a claim expired before the card
    // save landed) — nothing to settle
    console.log(`presale: ignoring setup_intent ${setupIntentId} with no claim`);
    return;
  }

  const { user } = claim;
  const legalUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/legal`;

  const allocation = await allocateSequence(claim.id);
  if (allocation.outcome === 'missed_out') {
    await sendEmail({ to: user.email, ...presaleMissedOutEmail(user.name) });
    return;
  }
  if (allocation.outcome === 'already_settled' && claim.status !== PresaleStatus.pending_card) {
    // webhook redelivery of a fully settled claim; the WebhookEvent table
    // catches exact duplicates, this catches Stripe sending distinct events
    // for the same intent
    const membership = await db.membership.findUnique({ where: { userId: user.id } });
    if (membership?.stripeScheduleId) return;
  }

  const sequence =
    allocation.outcome === 'confirmed'
      ? allocation.sequence
      : (await db.presaleClaim.findUniqueOrThrow({ where: { id: claim.id } })).sequence;
  if (sequence == null) return; // settled as missed_out/refunded on a previous delivery

  // From here every step is a retry-safe resume: default payment method is a
  // plain overwrite, the schedule create is pinned by an idempotency key, the
  // membership row is an upsert, and the email only sends once the rest held.
  const intent = await stripe().setupIntents.retrieve(setupIntentId);
  const customerId =
    typeof intent.customer === 'string' ? intent.customer : intent.customer?.id;
  const paymentMethodId =
    typeof intent.payment_method === 'string' ? intent.payment_method : intent.payment_method?.id;
  if (!customerId || !paymentMethodId) {
    throw new Error(`presale: setup_intent ${setupIntentId} lacks customer or payment method`);
  }

  await stripe().customers.update(customerId, {
    invoice_settings: { default_payment_method: paymentMethodId },
  });

  const [foundingPlan, standardPlan] = await Promise.all([
    db.plan.findUniqueOrThrow({ where: { code: PlanCode.founding_two } }),
    db.plan.findUniqueOrThrow({ where: { code: PlanCode.two } }),
  ]);
  if (!foundingPlan.stripePriceId || !standardPlan.stripePriceId) {
    throw new Error('presale: Plan.stripePriceId missing — run `pnpm stripe:setup` first');
  }

  const schedule = await stripe().subscriptionSchedules.create(
    buildSchedulePayload(customerId, foundingPlan.stripePriceId, standardPlan.stripePriceId),
    { idempotencyKey: `presale-schedule-${claim.id}` },
  );

  await db.membership.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      planCode: PlanCode.founding_two,
      status: MembershipStatus.pending_presale,
      founding: true,
      stripeScheduleId: schedule.id,
    },
    update: { stripeScheduleId: schedule.id },
  });

  await sendEmail({ to: user.email, ...presaleConfirmationEmail(user.name, sequence, legalUrl) });
}

export const REFUND_DEADLINE_MEL = '2026-11-01'; // not open by this day → refund everyone
export const STUDIO_OPENED_KEY = 'studio_opened_at';

/**
 * The 1 November promise, run daily by cron: if the studio hasn't been marked
 * open (scripts/mark-open.ts) by the deadline, cancel every founding schedule,
 * refund anything already charged since opening day, and email each member.
 * Per-claim failures are logged and skipped so one bad claim can't wedge the
 * rest; the next daily run retries the leftovers.
 */
export async function runRefundGuard(
  now: Date = new Date(),
): Promise<{ triggered: boolean; refunded: number; failed: number }> {
  const todayMel = DateTime.fromJSDate(now).setZone(MEL).toFormat('yyyy-LL-dd');
  if (todayMel < REFUND_DEADLINE_MEL) return { triggered: false, refunded: 0, failed: 0 };

  const opened = await db.appSetting.findUnique({ where: { key: STUDIO_OPENED_KEY } });
  if (opened) return { triggered: false, refunded: 0, failed: 0 };

  const claims = await db.presaleClaim.findMany({
    where: { status: PresaleStatus.confirmed },
    include: { user: true },
  });

  let refunded = 0;
  let failed = 0;
  for (const claim of claims) {
    try {
      const membership = await db.membership.findUnique({ where: { userId: claim.userId } });

      if (membership?.stripeScheduleId) {
        const schedule = await stripe().subscriptionSchedules.retrieve(membership.stripeScheduleId);
        if (schedule.status === 'not_started' || schedule.status === 'active') {
          await stripe().subscriptionSchedules.cancel(schedule.id);
        } else if (schedule.status === 'released' && schedule.released_subscription) {
          await stripe().subscriptions.cancel(schedule.released_subscription);
        }
      }

      if (claim.user.stripeCustomerId) {
        const sinceOpening = Math.floor(openingDayUtc().getTime() / 1000);
        const invoices = await stripe().invoices.list({
          customer: claim.user.stripeCustomerId,
          status: 'paid',
          created: { gte: sinceOpening },
          limit: 100,
          expand: ['data.payments'],
        });
        for (const invoice of invoices.data) {
          for (const invoicePayment of invoice.payments?.data ?? []) {
            if (invoicePayment.status !== 'paid') continue;
            const paymentIntentId =
              typeof invoicePayment.payment.payment_intent === 'string'
                ? invoicePayment.payment.payment_intent
                : invoicePayment.payment.payment_intent?.id;
            if (paymentIntentId) {
              await stripe().refunds.create(
                { payment_intent: paymentIntentId },
                { idempotencyKey: `presale-refund-${invoicePayment.id}` },
              );
            }
          }
        }
      }

      await db.presaleClaim.update({
        where: { id: claim.id },
        data: { status: PresaleStatus.refunded },
      });
      if (membership) {
        await db.membership.update({
          where: { id: membership.id },
          data: { status: MembershipStatus.cancelled },
        });
      }
      await sendEmail({ to: claim.user.email, ...presaleRefundEmail(claim.user.name) });
      refunded++;
    } catch (error) {
      failed++;
      console.error(`presale refund guard: claim ${claim.id} failed, will retry tomorrow`, error);
    }
  }

  return { triggered: true, refunded, failed };
}

const STALE_CLAIM_MS = 24 * 60 * 60 * 1000;

/** Drop pending_card claims older than 24h — frees the funnel, nothing was charged. */
export async function expireStaleClaims(): Promise<number> {
  const { count } = await db.presaleClaim.deleteMany({
    where: {
      status: PresaleStatus.pending_card,
      createdAt: { lt: new Date(Date.now() - STALE_CLAIM_MS) },
    },
  });
  if (count > 0) console.log(`presale: expired ${count} stale claim(s)`);
  return count;
}
