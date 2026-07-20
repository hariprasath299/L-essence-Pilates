import { DateTime } from 'luxon';
import type Stripe from 'stripe';
import {
  GrantSource,
  LedgerReason,
  MembershipStatus,
  PlanCode,
  PresaleStatus,
  TokenPurpose,
} from '../../generated/prisma/enums';
import { db } from '../lib/db';
import { paymentFailedEmail, sendEmail } from '../lib/email';
import { HttpError } from '../lib/errors';
import { stripe } from '../lib/stripe';
import { MEL } from '../lib/time';
import { generateToken, hashToken } from '../lib/token';
import { grantCredits, lockLedger } from './credits';

// Membership billing (phases/PHASE-5-billing-credits.md tasks 2, 3, 5, 6, 7).
// Checkout creates an incomplete Stripe subscription; every state change —
// activation, weekly credit grants, freeze/cancel sync, dunning — lands here
// from the webhook, never from client-side success. Billing anchor is the
// member's signup day (decision log 2026-07-19): no anchor override, no
// proration — Stripe cycles weekly from the moment the first invoice is paid.

const WEEKLY_CREDIT_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const CARD_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type CheckoutPlanCode = 'one' | 'two' | 'unlimited';

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

async function ensureStripeCustomer(user: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  stripeCustomerId: string | null;
}): Promise<string> {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const customer = await stripe().customers.create({
    email: user.email,
    name: user.name,
    ...(user.phone ? { phone: user.phone } : {}),
    metadata: { userId: user.id },
  });
  await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: customer.id } });
  return customer.id;
}

/** Latest period end across the subscription's items (weekly: the one item). */
function periodEndFromSub(sub: Stripe.Subscription): Date | null {
  const ends = sub.items.data.map((item) => item.current_period_end).filter(Boolean);
  return ends.length ? new Date(Math.max(...ends) * 1000) : null;
}

function confirmationSecretOf(sub: Stripe.Subscription): string | null {
  const invoice = sub.latest_invoice;
  if (!invoice || typeof invoice === 'string') return null;
  return invoice.confirmation_secret?.client_secret ?? null;
}

export type CheckoutStart = { clientSecret: string; dueTodayCents: number };

/**
 * Create (or resume) the incomplete subscription behind /checkout and return
 * the first invoice's PaymentIntent secret for the Payment Element. The
 * membership row is NOT created here — it appears when the first invoice is
 * paid (webhook), so an abandoned checkout leaves nothing behind.
 */
export async function startMembershipCheckout(
  userId: string,
  planCode: CheckoutPlanCode,
): Promise<CheckoutStart> {
  const user = await db.user.findUnique({ where: { id: userId }, include: { membership: true } });
  if (!user) throw new HttpError(401, 'Sign in to continue.');

  const current = user.membership?.status;
  if (current === MembershipStatus.pending_presale) {
    throw new HttpError(409, 'Your founding membership starts on Monday 5 October.');
  }
  if (
    current === MembershipStatus.active ||
    current === MembershipStatus.frozen ||
    current === MembershipStatus.past_due
  ) {
    throw new HttpError(409, 'You already have a membership on this account.');
  }

  const plan = await db.plan.findUniqueOrThrow({ where: { code: PlanCode[planCode] } });
  if (!plan.stripePriceId) {
    throw new Error('billing: Plan.stripePriceId missing — run `pnpm stripe:setup` first');
  }

  const customerId = await ensureStripeCustomer(user);

  // A reload mid-checkout should resume the same incomplete subscription, not
  // mint a second one. A leftover on a different plan is cancelled instead.
  const incomplete = await stripe().subscriptions.list({
    customer: customerId,
    status: 'incomplete',
    expand: ['data.latest_invoice.confirmation_secret'],
  });
  for (const sub of incomplete.data) {
    const samePlan = sub.items.data.some((item) => item.price.id === plan.stripePriceId);
    const secret = samePlan ? confirmationSecretOf(sub) : null;
    if (secret) return { clientSecret: secret, dueTodayCents: plan.weeklyPriceCents };
    await stripe().subscriptions.cancel(sub.id);
  }

  const sub = await stripe().subscriptions.create({
    customer: customerId,
    items: [{ price: plan.stripePriceId, quantity: 1 }],
    payment_behavior: 'default_incomplete',
    payment_settings: {
      save_default_payment_method: 'on_subscription',
      // cards only — the saved method must support unattended weekly debits
      payment_method_types: ['card'],
    },
    metadata: { userId: user.id, planCode },
  });
  // second retrieve rather than a create-expand: create's expand of
  // latest_invoice.confirmation_secret can race invoice finalization
  const full = await stripe().subscriptions.retrieve(sub.id, {
    expand: ['latest_invoice.confirmation_secret'],
  });
  const clientSecret = confirmationSecretOf(full);
  if (!clientSecret) throw new Error(`billing: no confirmation secret on subscription ${sub.id}`);

  return { clientSecret, dueTodayCents: plan.weeklyPriceCents };
}

// —— webhook handlers (idempotent; throwing 500s the route so Stripe retries) ——

function subscriptionIdOfInvoice(invoice: Stripe.Invoice): string | null {
  const ref = invoice.parent?.subscription_details?.subscription;
  return typeof ref === 'string' ? ref : (ref?.id ?? null);
}

/**
 * invoice.paid — the only place weekly credits are granted. Resolves the
 * membership by subscription id; first invoices fall back to the schedule id
 * (presale conversion racing this event) or the subscription's metadata
 * (fresh checkout — this is where the membership row is created). The grant
 * is keyed to the invoice id in the ledger note, so a redelivered or
 * partially-failed event can never grant twice.
 */
export async function handleInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
  const subId = subscriptionIdOfInvoice(invoice);
  if (!subId) return; // not a subscription invoice (one-off purchases use PaymentIntents)

  const sub = await stripe().subscriptions.retrieve(subId);
  let membership = await db.membership.findUnique({ where: { stripeSubscriptionId: subId } });

  if (!membership) {
    const scheduleId = typeof sub.schedule === 'string' ? sub.schedule : sub.schedule?.id;
    if (scheduleId) {
      // founding subscription whose invoice.paid arrived before our
      // customer.subscription.created handling — attach it the same way
      await attachScheduleSubscription(scheduleId, sub);
      membership = await db.membership.findUnique({ where: { stripeSubscriptionId: subId } });
    } else if (sub.metadata.userId && sub.metadata.planCode) {
      membership = await db.membership.upsert({
        where: { userId: sub.metadata.userId },
        create: {
          userId: sub.metadata.userId,
          planCode: sub.metadata.planCode as PlanCode,
          status: MembershipStatus.active,
          stripeSubscriptionId: subId,
          startedAt: new Date(),
        },
        // a returning member: the cancelled row is revived on the new plan
        update: {
          planCode: sub.metadata.planCode as PlanCode,
          status: MembershipStatus.active,
          stripeSubscriptionId: subId,
          startedAt: new Date(),
          cancelAt: null,
          frozenUntil: null,
        },
      });
    }
  }
  if (!membership) {
    console.log(`billing: invoice ${invoice.id} paid for unknown subscription ${subId}, ignoring`);
    return;
  }

  const plan = await db.plan.findUniqueOrThrow({ where: { code: membership.planCode } });
  const frozen = membership.status === MembershipStatus.frozen;

  await db.$transaction(async (tx) => {
    await lockLedger(tx, membership.userId);
    if (plan.weeklyCredits && !frozen) {
      const already = await tx.creditLedger.findFirst({
        where: { userId: membership.userId, reason: LedgerReason.weekly_grant, note: invoice.id },
        select: { id: true },
      });
      if (!already) {
        await grantCredits(
          tx,
          membership.userId,
          plan.weeklyCredits,
          GrantSource.weekly,
          new Date(Date.now() + WEEKLY_CREDIT_TTL_MS),
          invoice.id,
        );
      }
    }
    await tx.membership.update({
      where: { id: membership.id },
      data: {
        // a paid invoice clears past_due; a frozen membership stays frozen
        ...(frozen ? {} : { status: MembershipStatus.active }),
        currentPeriodEnd: periodEndFromSub(sub),
        startedAt: membership.startedAt ?? new Date(),
      },
    });
  });
}

/** Attach a schedule-born subscription to its pending_presale membership. */
async function attachScheduleSubscription(
  scheduleId: string,
  sub: Stripe.Subscription,
): Promise<void> {
  const membership = await db.membership.findUnique({ where: { stripeScheduleId: scheduleId } });
  if (!membership || membership.stripeSubscriptionId === sub.id) return;

  await db.membership.update({
    where: { id: membership.id },
    data: {
      stripeSubscriptionId: sub.id,
      status: MembershipStatus.active,
      startedAt: membership.startedAt ?? new Date(),
      currentPeriodEnd: periodEndFromSub(sub),
    },
  });
  await db.presaleClaim.updateMany({
    where: { userId: membership.userId, status: PresaleStatus.confirmed },
    data: { status: PresaleStatus.converted },
  });
}

/**
 * customer.subscription.created — only interesting when the subscription was
 * born from a founding member's schedule on opening day: attach it to the
 * pending_presale membership and mark the claim converted. (This is the 5 Oct
 * presale conversion; ordinary checkouts are handled on invoice.paid.)
 */
export async function handleSubscriptionCreated(sub: Stripe.Subscription): Promise<void> {
  const scheduleId = typeof sub.schedule === 'string' ? sub.schedule : sub.schedule?.id;
  if (!scheduleId) return;
  await attachScheduleSubscription(scheduleId, sub);
}

/** customer.subscription.updated — sync status, period end, cancelAt. */
export async function handleSubscriptionUpdated(sub: Stripe.Subscription): Promise<void> {
  const membership = await db.membership.findUnique({ where: { stripeSubscriptionId: sub.id } });
  if (!membership) return;
  if (sub.status === 'incomplete' || sub.status === 'incomplete_expired') return;

  const status =
    sub.status === 'canceled'
      ? MembershipStatus.cancelled
      : sub.pause_collection
        ? MembershipStatus.frozen
        : sub.status === 'past_due' || sub.status === 'unpaid'
          ? MembershipStatus.past_due
          : MembershipStatus.active;

  await db.membership.update({
    where: { id: membership.id },
    data: {
      status,
      currentPeriodEnd: periodEndFromSub(sub),
      cancelAt: sub.cancel_at ? new Date(sub.cancel_at * 1000) : null,
      frozenUntil: sub.pause_collection?.resumes_at
        ? new Date(sub.pause_collection.resumes_at * 1000)
        : status === MembershipStatus.frozen
          ? membership.frozenUntil
          : null,
    },
  });
}

/** customer.subscription.deleted — the membership ends; credits and history stay. */
export async function handleSubscriptionDeleted(sub: Stripe.Subscription): Promise<void> {
  await db.membership.updateMany({
    where: { stripeSubscriptionId: sub.id },
    data: { status: MembershipStatus.cancelled, frozenUntil: null },
  });
}

/**
 * invoice.payment_failed — dunning. Booking stays enabled per spec; the
 * member gets a one-tap card-update link (signed single-use token, no login).
 * First-invoice failures (billing_reason subscription_create) are skipped:
 * the member is still on the checkout page watching the error.
 */
export async function handleInvoicePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
  if (invoice.billing_reason === 'subscription_create') return;
  const subId = subscriptionIdOfInvoice(invoice);
  if (!subId) return;

  const membership = await db.membership.findUnique({
    where: { stripeSubscriptionId: subId },
    include: { user: true },
  });
  if (!membership) return;

  await db.membership.update({
    where: { id: membership.id },
    data: { status: MembershipStatus.past_due },
  });

  const token = generateToken();
  await db.actionToken.create({
    data: {
      tokenHash: hashToken(token),
      purpose: TokenPurpose.card_update,
      userId: membership.userId,
      expiresAt: new Date(Date.now() + CARD_TOKEN_TTL_MS),
    },
  });
  const link = `${appUrl()}/account/card?token=${token}`;
  await sendEmail({ to: membership.user.email, ...paymentFailedEmail(membership.user.name, link) });
}

// —— card update (dunning link, works without login) ——

async function validCardToken(rawToken: string) {
  const token = await db.actionToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: true },
  });
  if (!token || token.purpose !== TokenPurpose.card_update) {
    throw new HttpError(400, 'This card-update link is not valid.');
  }
  if (token.usedAt) throw new HttpError(410, 'This card-update link has already been used.');
  if (token.expiresAt <= new Date()) {
    throw new HttpError(410, 'This card-update link has expired.');
  }
  return token;
}

/**
 * Open a card-update: validate the emailed token, hand back a SetupIntent
 * secret for the Payment Element. The token is only marked used when the
 * webhook confirms the new card (setup_intent.succeeded) — a declined card
 * doesn't burn the link.
 */
export async function startCardUpdate(rawToken: string): Promise<{ clientSecret: string }> {
  const token = await validCardToken(rawToken);
  if (!token.user.stripeCustomerId) {
    throw new HttpError(400, 'This account has no payment record to update.');
  }
  const intent = await stripe().setupIntents.create({
    customer: token.user.stripeCustomerId,
    usage: 'off_session',
    payment_method_types: ['card'],
    metadata: { userId: token.userId, purpose: 'card_update', tokenId: token.id },
  });
  if (!intent.client_secret) throw new HttpError(500, 'Stripe did not return a client secret.');
  return { clientSecret: intent.client_secret };
}

/**
 * setup_intent.succeeded with metadata.purpose=card_update — set the new card
 * as the default on the customer and the live subscription, burn the token.
 */
export async function handleCardUpdateSetupSucceeded(intent: Stripe.SetupIntent): Promise<void> {
  const tokenId = intent.metadata?.tokenId;
  if (!tokenId) return;
  const token = await db.actionToken.findUnique({ where: { id: tokenId } });
  if (!token || token.usedAt) return; // redelivery — already applied

  const customerId = typeof intent.customer === 'string' ? intent.customer : intent.customer?.id;
  const paymentMethodId =
    typeof intent.payment_method === 'string' ? intent.payment_method : intent.payment_method?.id;
  if (!customerId || !paymentMethodId) {
    throw new Error(`billing: card-update setup_intent ${intent.id} lacks customer or method`);
  }

  await stripe().customers.update(customerId, {
    invoice_settings: { default_payment_method: paymentMethodId },
  });
  const membership = await db.membership.findUnique({ where: { userId: token.userId } });
  if (membership?.stripeSubscriptionId) {
    await stripe().subscriptions.update(membership.stripeSubscriptionId, {
      default_payment_method: paymentMethodId,
    });
  }
  await db.actionToken.update({ where: { id: token.id }, data: { usedAt: new Date() } });
}

// —— freeze / resume / cancel (self-service) ——

const FREEZES_PER_YEAR = 2;
const FREEZE_WEEKS_MAX = 6;

export type MembershipView = NonNullable<Awaited<ReturnType<typeof getMembership>>>;

export async function getMembership(userId: string) {
  return db.membership.findUnique({ where: { userId }, include: { plan: true } });
}

/** The freeze counters, zeroed if their recorded year has rolled over. */
function freezeCounters(m: { freezeYear: number | null; freezesUsedThisYear: number; freezeWeeksUsedTotal: number }) {
  const year = DateTime.now().setZone(MEL).year;
  const current = m.freezeYear === year;
  return {
    year,
    freezesUsed: current ? m.freezesUsedThisYear : 0,
    weeksUsed: current ? m.freezeWeeksUsedTotal : 0,
  };
}

/**
 * Freeze: free, whole weeks only (1–6), max 2 per Melbourne calendar year,
 * max 6 weeks cumulative per year. Belt: the invoice.paid handler skips
 * grants while frozen. Braces: paused collection produces no invoices.
 */
export async function freezeMembership(userId: string, weeks: number): Promise<void> {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > FREEZE_WEEKS_MAX) {
    throw new HttpError(400, 'Freezes run in whole weeks — one to six.');
  }
  const membership = await db.membership.findUnique({ where: { userId } });
  if (!membership || membership.status !== MembershipStatus.active || !membership.stripeSubscriptionId) {
    throw new HttpError(409, "Your membership can't be frozen right now.");
  }

  const { year, freezesUsed, weeksUsed } = freezeCounters(membership);
  if (freezesUsed >= FREEZES_PER_YEAR) {
    throw new HttpError(409, "You've used both of this year's freezes.");
  }
  if (weeksUsed + weeks > FREEZE_WEEKS_MAX) {
    const left = FREEZE_WEEKS_MAX - weeksUsed;
    throw new HttpError(
      409,
      left > 0
        ? `That would pass six frozen weeks this year — you have ${left} left.`
        : "You've used all six frozen weeks for this year.",
    );
  }

  const resumesAt = new Date(Date.now() + weeks * 7 * 24 * 60 * 60 * 1000);
  // the phase file says behavior 'mark_uncharged', which is not a value the
  // Stripe API has; 'void' is the one that matches the spec's intent — any
  // invoice raised during the pause is voided, nothing collected, nothing
  // owed on resume (deviation log 2026-07-19)
  await stripe().subscriptions.update(membership.stripeSubscriptionId, {
    pause_collection: {
      behavior: 'void',
      resumes_at: Math.floor(resumesAt.getTime() / 1000),
    },
  });
  await db.membership.update({
    where: { id: membership.id },
    data: {
      status: MembershipStatus.frozen,
      frozenUntil: resumesAt,
      freezeYear: year,
      freezesUsedThisYear: freezesUsed + 1,
      freezeWeeksUsedTotal: weeksUsed + weeks,
    },
  });
}

/** End a freeze early. Weeks already booked against the yearly cap stay used. */
export async function resumeMembership(userId: string): Promise<void> {
  const membership = await db.membership.findUnique({ where: { userId } });
  if (!membership || membership.status !== MembershipStatus.frozen || !membership.stripeSubscriptionId) {
    throw new HttpError(409, "Your membership isn't frozen.");
  }
  await stripe().subscriptions.update(membership.stripeSubscriptionId, { pause_collection: '' });
  await db.membership.update({
    where: { id: membership.id },
    data: { status: MembershipStatus.active, frozenUntil: null },
  });
}

/**
 * Cancel: effective end of the paid week (cancel_at_period_end), no exit fee.
 * Credits and history are never deleted — returning members keep both. The
 * deletion webhook flips the status to cancelled when the period lapses.
 * Founding members before opening day have only a schedule — cancelling it
 * simply never starts the subscription.
 */
export async function cancelMembership(userId: string): Promise<{ cancelAt: Date | null }> {
  const membership = await db.membership.findUnique({ where: { userId } });
  if (!membership || membership.status === MembershipStatus.cancelled) {
    throw new HttpError(409, "There's no membership to cancel on this account.");
  }

  if (!membership.stripeSubscriptionId) {
    if (membership.stripeScheduleId) {
      const schedule = await stripe().subscriptionSchedules.retrieve(membership.stripeScheduleId);
      if (schedule.status === 'not_started' || schedule.status === 'active') {
        await stripe().subscriptionSchedules.cancel(schedule.id);
      }
    }
    await db.membership.update({
      where: { id: membership.id },
      data: { status: MembershipStatus.cancelled, cancelAt: new Date() },
    });
    return { cancelAt: new Date() };
  }

  // a subscription still governed by a schedule (founding year) must be
  // released from it before cancel_at_period_end can be set
  if (membership.stripeScheduleId) {
    const schedule = await stripe().subscriptionSchedules.retrieve(membership.stripeScheduleId);
    if (schedule.status === 'active') {
      await stripe().subscriptionSchedules.release(schedule.id);
    }
  }
  const sub = await stripe().subscriptions.update(membership.stripeSubscriptionId, {
    cancel_at_period_end: true,
  });
  const cancelAt = sub.cancel_at ? new Date(sub.cancel_at * 1000) : periodEndFromSub(sub);
  await db.membership.update({ where: { id: membership.id }, data: { cancelAt } });
  return { cancelAt };
}

// —— portal read models (Phase 7) ——

export type LedgerRow = {
  seq: number;
  delta: number;
  reason: LedgerReason;
  balanceAfter: number;
  createdAt: Date;
  /** For booking rows: the class the credit moved for. */
  session: { classType: string; startsAt: Date } | null;
  grantSource: GrantSource | null;
};

export async function getLedger(userId: string, take = 50): Promise<LedgerRow[]> {
  const rows = await db.creditLedger.findMany({
    where: { userId },
    orderBy: { seq: 'desc' },
    take,
    include: {
      booking: { select: { session: { select: { startsAt: true, classType: { select: { name: true } } } } } },
      grant: { select: { source: true } },
    },
  });
  return rows.map((r) => ({
    seq: r.seq,
    delta: r.delta,
    reason: r.reason,
    balanceAfter: r.balanceAfter,
    createdAt: r.createdAt,
    session: r.booking
      ? { classType: r.booking.session.classType.name, startsAt: r.booking.session.startsAt }
      : null,
    grantSource: r.grant?.source ?? null,
  }));
}

export type CardView = { brand: string; last4: string; expMonth: number; expYear: number };

/** The card on file: the customer's default payment method (or newest card). */
export async function getPaymentMethod(userId: string): Promise<CardView | null> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.stripeCustomerId) return null;
  const customer = await stripe().customers.retrieve(user.stripeCustomerId, {
    expand: ['invoice_settings.default_payment_method'],
  });
  if (customer.deleted) return null;
  let pm = customer.invoice_settings?.default_payment_method ?? null;
  if (!pm || typeof pm === 'string') {
    const list = await stripe().paymentMethods.list({
      customer: user.stripeCustomerId,
      type: 'card',
      limit: 1,
    });
    pm = list.data[0] ?? null;
  }
  const card = pm && typeof pm !== 'string' ? pm.card : null;
  if (!card) return null;
  return { brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year };
}

/**
 * Signed-in card update (portal Account tab): same SetupIntent flow as the
 * dunning link, driven by an internal single-use token that is never emailed —
 * so the existing setup_intent.succeeded handler applies the new card.
 */
export async function startCardUpdateForUser(userId: string): Promise<{ clientSecret: string }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.stripeCustomerId) {
    throw new HttpError(400, 'This account has no payment record to update.');
  }
  const token = await db.actionToken.create({
    data: {
      tokenHash: hashToken(generateToken()),
      purpose: TokenPurpose.card_update,
      userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  const intent = await stripe().setupIntents.create({
    customer: user.stripeCustomerId,
    usage: 'off_session',
    payment_method_types: ['card'],
    metadata: { userId, purpose: 'card_update', tokenId: token.id },
  });
  if (!intent.client_secret) throw new HttpError(500, 'Stripe did not return a client secret.');
  return { clientSecret: intent.client_secret };
}
