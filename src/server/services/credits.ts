import type { Prisma } from '../../generated/prisma/client';
import { GrantSource, LedgerReason } from '../../generated/prisma/enums';
import { db } from '../lib/db';
import { HttpError } from '../lib/errors';
import { melbourneDayKey } from '../lib/time';

// The credits ledger (phases/PHASE-5-billing-credits.md task 1). Every credit
// movement in the system funnels through these functions, inside a caller-
// owned transaction, writing an append-only CreditLedger row with the running
// balance. Balance is only ever read from the ledger head (highest seq).
//
// Concurrency: every mutating function first takes
// pg_advisory_xact_lock(hashtext(userId)) — all ledger writes for one user
// are serialized, so balanceAfter can never interleave and seq order is the
// balance history. The lock releases automatically at transaction end.

type Tx = Prisma.TransactionClient;

export class InsufficientCredits extends HttpError {
  // 422 per phases/PHASE-6-booking-engine.md (was 409 before Phase 6)
  constructor() {
    super(422, 'You have no credits to spend.');
    this.name = 'InsufficientCredits';
  }
}

/** Serialize all ledger writes for this user; call first in the transaction. */
export async function lockLedger(tx: Tx, userId: string): Promise<void> {
  // ::text because the function returns void, which Prisma can't deserialize
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))::text`;
}

async function headBalance(tx: Tx, userId: string): Promise<number> {
  const head = await tx.creditLedger.findFirst({
    where: { userId },
    orderBy: { seq: 'desc' },
    select: { balanceAfter: true },
  });
  return head?.balanceAfter ?? 0;
}

/** Latest balanceAfter (0 with no rows). Read-only — no lock, no tx needed. */
export async function getBalance(userId: string, client: Tx = db): Promise<number> {
  return headBalance(client, userId);
}

export type ExpirySummary = { count: number; expiresAt: Date };

/**
 * The portal's expiry line: how many credits lapse on the *next* expiry date
 * (all grants sharing that UTC instant's Melbourne day). Read-only.
 */
export async function nextExpiry(userId: string): Promise<ExpirySummary | null> {
  const grants = await db.creditGrant.findMany({
    where: { userId, remaining: { gt: 0 }, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: 'asc' },
    select: { remaining: true, expiresAt: true },
  });
  const first = grants[0]?.expiresAt;
  if (!first) return null;
  const day = melbourneDayKey(first);
  const count = grants
    .filter((g) => g.expiresAt && melbourneDayKey(g.expiresAt) === day)
    .reduce((sum, g) => sum + g.remaining, 0);
  return { count, expiresAt: first };
}

const REASON_FOR_SOURCE: Record<GrantSource, LedgerReason> = {
  [GrantSource.weekly]: LedgerReason.weekly_grant,
  [GrantSource.pack_5]: LedgerReason.pack_purchase,
  [GrantSource.pack_10]: LedgerReason.pack_purchase,
  [GrantSource.casual]: LedgerReason.casual_purchase,
  [GrantSource.intro]: LedgerReason.intro_purchase,
  [GrantSource.refund]: LedgerReason.cancel_refund,
  [GrantSource.admin]: LedgerReason.admin_adjust,
};

export type GrantResult = {
  grant: { id: string; amount: number; expiresAt: Date | null };
  ledgerId: string;
};

/**
 * Grant credits: a CreditGrant (with `remaining`) plus a +amount ledger row.
 * `note` carries the external idempotency handle (Stripe invoice / payment
 * intent id) — webhook handlers check it before granting again.
 */
export async function grantCredits(
  tx: Tx,
  userId: string,
  amount: number,
  source: GrantSource,
  expiresAt: Date | null,
  note?: string,
): Promise<GrantResult> {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error(`grantCredits: amount must be a positive integer, got ${amount}`);
  }
  await lockLedger(tx, userId);

  const grant = await tx.creditGrant.create({
    data: { userId, amount, remaining: amount, source, expiresAt },
  });
  const balanceAfter = (await headBalance(tx, userId)) + amount;
  const ledger = await tx.creditLedger.create({
    data: {
      userId,
      delta: amount,
      reason: REASON_FOR_SOURCE[source],
      balanceAfter,
      grantId: grant.id,
      ...(note ? { note } : {}),
    },
  });
  return { grant: { id: grant.id, amount, expiresAt }, ledgerId: ledger.id };
}

/**
 * Spend one credit from the grant with the earliest expiry (never-expiring
 * grants last). Throws InsufficientCredits at zero. Returns the −1 ledger row
 * id — bookings store it as spendLedgerId.
 */
export async function spendCredit(
  tx: Tx,
  userId: string,
  reason: LedgerReason,
  bookingId?: string,
): Promise<{ ledgerId: string; grantId: string }> {
  await lockLedger(tx, userId);

  const now = new Date();
  const grant = await tx.creditGrant.findFirst({
    where: {
      userId,
      remaining: { gt: 0 },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { grantedAt: 'asc' }],
  });
  if (!grant) throw new InsufficientCredits();

  await tx.creditGrant.update({
    where: { id: grant.id },
    data: { remaining: { decrement: 1 } },
  });
  const balanceAfter = (await headBalance(tx, userId)) - 1;
  if (balanceAfter < 0) {
    // the grants said yes but the ledger says no — data corruption, refuse
    throw new Error(`spendCredit: ledger would go negative for user ${userId}`);
  }
  const ledger = await tx.creditLedger.create({
    data: {
      userId,
      delta: -1,
      reason,
      balanceAfter,
      grantId: grant.id,
      ...(bookingId ? { bookingId } : {}),
    },
  });
  return { ledgerId: ledger.id, grantId: grant.id };
}

/**
 * Return the credit a booking spent: +1 back onto the original grant if it
 * hasn't expired, otherwise a fresh `refund` grant expiring in 14 days.
 * No-op (null) if the booking never spent a credit (unlimited plan).
 */
export async function refundCredit(
  tx: Tx,
  userId: string,
  bookingId: string,
): Promise<{ ledgerId: string } | null> {
  await lockLedger(tx, userId);

  const spend = await tx.creditLedger.findFirst({
    where: {
      userId,
      bookingId,
      reason: { in: [LedgerReason.booking_spend, LedgerReason.waitlist_promote_spend] },
    },
    orderBy: { seq: 'desc' },
    include: { grant: true },
  });
  if (!spend) return null;

  const now = new Date();
  let grantId: string;
  if (spend.grant && (spend.grant.expiresAt === null || spend.grant.expiresAt > now)) {
    await tx.creditGrant.update({
      where: { id: spend.grant.id },
      data: { remaining: { increment: 1 } },
    });
    grantId = spend.grant.id;
  } else {
    const fresh = await tx.creditGrant.create({
      data: {
        userId,
        amount: 1,
        remaining: 1,
        source: GrantSource.refund,
        expiresAt: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
      },
    });
    grantId = fresh.id;
  }

  const balanceAfter = (await headBalance(tx, userId)) + 1;
  const ledger = await tx.creditLedger.create({
    data: {
      userId,
      delta: 1,
      reason: LedgerReason.cancel_refund,
      balanceAfter,
      grantId,
      bookingId,
    },
  });
  return { ledgerId: ledger.id };
}

/**
 * Zero out every grant past its expiry that still has credits, one −remaining
 * ledger row per grant. Scoped to one user or (no userId) everyone with
 * expired credit — each affected user is advisory-locked before their rows
 * are touched. Returns the number of credits expired.
 */
export async function expireCredits(tx: Tx, userId?: string): Promise<number> {
  const now = new Date();
  const stale = await tx.creditGrant.findMany({
    where: {
      ...(userId ? { userId } : {}),
      expiresAt: { lte: now },
      remaining: { gt: 0 },
    },
    select: { userId: true },
    distinct: ['userId'],
  });

  let expired = 0;
  for (const { userId: uid } of stale) {
    await lockLedger(tx, uid);
    // re-read under the lock — a concurrent spend may have drained a grant
    const grants = await tx.creditGrant.findMany({
      where: { userId: uid, expiresAt: { lte: now }, remaining: { gt: 0 } },
      orderBy: { grantedAt: 'asc' },
    });
    for (const grant of grants) {
      await tx.creditGrant.update({ where: { id: grant.id }, data: { remaining: 0 } });
      const balanceAfter = (await headBalance(tx, uid)) - grant.remaining;
      await tx.creditLedger.create({
        data: {
          userId: uid,
          delta: -grant.remaining,
          reason: LedgerReason.expiry,
          balanceAfter,
          grantId: grant.id,
        },
      });
      expired += grant.remaining;
    }
  }
  return expired;
}
