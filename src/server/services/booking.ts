import { DateTime } from 'luxon';
import type { Prisma } from '../../generated/prisma/client';
import { BookingStatus, LedgerReason, MembershipStatus } from '../../generated/prisma/enums';
import { db } from '../lib/db';
import { sendEmail, waitlistPromotedEmail, waitlistSkippedEmail } from '../lib/email';
import { HttpError } from '../lib/errors';
import { toMelbourne } from '../lib/time';
import { withSerializableRetry } from '../lib/tx';
import { InsufficientCredits, refundCredit, spendCredit } from './credits';
import { generateSessions } from './timetable';
import { openingDayUtc } from './presale';

// The booking engine (phases/PHASE-6-booking-engine.md). Every mutation runs
// in one Serializable transaction that locks the ClassSession row (capacity
// discipline) before any per-user advisory lock (ledger discipline, taken
// inside the credits service) — always in that order, so the row lock and the
// advisory locks can never deadlock against each other.

type Tx = Prisma.TransactionClient;

const MEMBER_WINDOW_DAYS = 14;
const CASUAL_WINDOW_DAYS = 7;
const CANCEL_CUTOFF_MS = 12 * 60 * 60 * 1000;

/** Statuses whose membership keeps booking privileges (past_due per spec). */
const MEMBER_BOOKING_STATUSES: MembershipStatus[] = [
  MembershipStatus.active,
  MembershipStatus.frozen,
  MembershipStatus.past_due,
];

const SEAT_TAKEN_STATUSES: BookingStatus[] = [BookingStatus.booked, BookingStatus.attended];

export class SessionFull extends HttpError {
  constructor() {
    super(409, 'That class is full — the waitlist is open.');
    this.name = 'SessionFull';
  }
}

export class OneClassPerDay extends HttpError {
  constructor() {
    super(409, 'Unlimited covers one class a day — you already have one booked that day.');
    this.name = 'OneClassPerDay';
  }
}

export class AlreadyBooked extends HttpError {
  constructor() {
    super(409, "You're already booked into that class.");
    this.name = 'AlreadyBooked';
  }
}

/** Row-lock the session for the length of the transaction; 404 if unknown. */
async function lockSessionRow(tx: Tx, sessionId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "ClassSession" WHERE id = ${sessionId} FOR UPDATE`;
  if (rows.length === 0) throw new HttpError(404, "That class doesn't exist.");
}

/** Melbourne-local day math: how many calendar days ahead the session starts. */
function daysAhead(startsAt: Date, now: Date): number {
  return toMelbourne(startsAt)
    .startOf('day')
    .diff(toMelbourne(now).startOf('day'), 'days').days;
}

function assertWithinWindow(startsAt: Date, isMember: boolean, now: Date): void {
  const limit = isMember ? MEMBER_WINDOW_DAYS : CASUAL_WINDOW_DAYS;
  if (daysAhead(startsAt, now) > limit) {
    throw new HttpError(
      409,
      isMember
        ? 'Members can book up to 14 days ahead.'
        : 'Bookings open 7 days ahead — check back a little closer to the day.',
    );
  }
}

export type BookResult = { bookingId: string; spentCredit: boolean };

/** Book a class, spending a credit unless the caller's plan is unlimited. */
export async function book(userId: string, sessionId: string): Promise<BookResult> {
  return withSerializableRetry((tx) => bookTx(tx, userId, sessionId, false));
}

/**
 * The shared booking transaction. `promotion` marks a waitlist promotion:
 * the ledger reason changes and the booking window is not re-checked — the
 * person queued while the class was bookable and the seat is theirs by turn.
 */
async function bookTx(
  tx: Tx,
  userId: string,
  sessionId: string,
  promotion: boolean,
): Promise<BookResult> {
  await lockSessionRow(tx, sessionId);
  const session = await tx.classSession.findUniqueOrThrow({ where: { id: sessionId } });
  const now = new Date();
  if (session.startsAt <= now) throw new HttpError(409, 'That class has already started.');

  const membership = await tx.membership.findUnique({
    where: { userId },
    include: { plan: true },
  });
  const isMember = membership != null && MEMBER_BOOKING_STATUSES.includes(membership.status);
  if (!promotion) assertWithinWindow(session.startsAt, isMember, now);

  const existing = await tx.booking.findUnique({
    where: { userId_sessionId: { userId, sessionId } },
  });
  if (existing && existing.status !== BookingStatus.cancelled) throw new AlreadyBooked();

  const taken = await tx.booking.count({
    where: { sessionId, status: { in: SEAT_TAKEN_STATUSES } },
  });
  if (taken >= session.capacity) throw new SessionFull();

  // Unlimited books without spending — but only while the plan is actually
  // running (active/past_due). A frozen unlimited membership has paused its
  // billing, so it falls through to the credit path like anyone else, where
  // frozen members may spend credits they already hold (PROJECT-STATE
  // interpretation) — for unlimited that balance is normally zero.
  const spendless =
    isMember &&
    membership.status !== MembershipStatus.frozen &&
    membership.plan.weeklyCredits === null;

  if (spendless) {
    const dayStart = toMelbourne(session.startsAt).startOf('day');
    const sameDay = await tx.booking.findFirst({
      where: {
        userId,
        status: { in: SEAT_TAKEN_STATUSES },
        session: {
          startsAt: {
            gte: dayStart.toUTC().toJSDate(),
            lt: dayStart.plus({ days: 1 }).toUTC().toJSDate(),
          },
        },
      },
      select: { id: true },
    });
    if (sameDay) throw new OneClassPerDay();
  }

  const booking = existing
    ? await tx.booking.update({
        where: { id: existing.id },
        data: { status: BookingStatus.booked, cancelledAt: null, spendLedgerId: null },
      })
    : await tx.booking.create({ data: { userId, sessionId, status: BookingStatus.booked } });

  if (!spendless) {
    const { ledgerId } = await spendCredit(
      tx,
      userId,
      promotion ? LedgerReason.waitlist_promote_spend : LedgerReason.booking_spend,
      booking.id,
    );
    await tx.booking.update({ where: { id: booking.id }, data: { spendLedgerId: ledgerId } });
  }

  return { bookingId: booking.id, spentCredit: !spendless };
}

export type CancelResult = { refunded: boolean };

/**
 * Cancel a booking. ≥12h before start the spent credit comes back (a no-op
 * for spendless unlimited bookings — there is nothing to refund); inside 12h
 * it is forfeited. Either way the freed seat goes to the waitlist.
 */
export async function cancel(userId: string, sessionId: string): Promise<CancelResult> {
  const result = await withSerializableRetry(async (tx) => {
    await lockSessionRow(tx, sessionId);
    const session = await tx.classSession.findUniqueOrThrow({ where: { id: sessionId } });
    const booking = await tx.booking.findUnique({
      where: { userId_sessionId: { userId, sessionId } },
    });
    if (!booking || booking.status !== BookingStatus.booked) {
      throw new HttpError(409, "You're not booked into that class.");
    }
    const now = new Date();
    if (session.startsAt <= now) throw new HttpError(409, 'That class has already started.');

    await tx.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.cancelled, cancelledAt: now },
    });

    let refunded = false;
    if (session.startsAt.getTime() - now.getTime() >= CANCEL_CUTOFF_MS) {
      refunded = (await refundCredit(tx, userId, booking.id)) !== null;
    }
    return { refunded };
  });

  await promoteWaitlist(sessionId);
  return result;
}

export type JoinWaitlistResult = { position: number };

/** Join the waitlist — only when the class is genuinely full. */
export async function joinWaitlist(
  userId: string,
  sessionId: string,
): Promise<JoinWaitlistResult> {
  return withSerializableRetry(async (tx) => {
    await lockSessionRow(tx, sessionId);
    const session = await tx.classSession.findUniqueOrThrow({ where: { id: sessionId } });
    const now = new Date();
    if (session.startsAt <= now) throw new HttpError(409, 'That class has already started.');

    const membership = await tx.membership.findUnique({ where: { userId } });
    const isMember = membership != null && MEMBER_BOOKING_STATUSES.includes(membership.status);
    // same window as booking — a waitlist place is a deferred booking
    assertWithinWindow(session.startsAt, isMember, now);

    const booking = await tx.booking.findUnique({
      where: { userId_sessionId: { userId, sessionId } },
    });
    if (booking && booking.status !== BookingStatus.cancelled) throw new AlreadyBooked();

    const existing = await tx.waitlistEntry.findUnique({
      where: { sessionId_userId: { sessionId, userId } },
    });
    if (existing) return { position: existing.position }; // reload-safe resume

    const taken = await tx.booking.count({
      where: { sessionId, status: { in: SEAT_TAKEN_STATUSES } },
    });
    if (taken < session.capacity) {
      throw new HttpError(409, 'There are still places in that class — you can book it.');
    }

    const head = await tx.waitlistEntry.aggregate({
      where: { sessionId },
      _max: { position: true },
    });
    const entry = await tx.waitlistEntry.create({
      data: { sessionId, userId, position: (head._max.position ?? 0) + 1 },
    });
    return { position: entry.position };
  });
}

export async function leaveWaitlist(userId: string, sessionId: string): Promise<void> {
  await withSerializableRetry(async (tx) => {
    await lockSessionRow(tx, sessionId);
    const entry = await tx.waitlistEntry.findUnique({
      where: { sessionId_userId: { sessionId, userId } },
    });
    if (!entry) throw new HttpError(409, "You're not on the waitlist for that class.");
    await removeAndCompact(tx, entry);
  });
}

/** Delete the entry and close the gap so positions stay dense (1, 2, 3…). */
async function removeAndCompact(
  tx: Tx,
  entry: { id: string; sessionId: string; position: number },
): Promise<void> {
  await tx.waitlistEntry.delete({ where: { id: entry.id } });
  const later = await tx.waitlistEntry.findMany({
    where: { sessionId: entry.sessionId, position: { gt: entry.position } },
    orderBy: { position: 'asc' },
  });
  // one by one in ascending order — each slides into a position just vacated,
  // so the [sessionId, position] unique never sees a collision
  for (const e of later) {
    await tx.waitlistEntry.update({ where: { id: e.id }, data: { position: e.position - 1 } });
  }
}

/** Remove an entry by id under the session row lock (serializes compaction). */
async function removeEntry(entryId: string, sessionId: string): Promise<void> {
  await withSerializableRetry(async (tx) => {
    await lockSessionRow(tx, sessionId);
    const entry = await tx.waitlistEntry.findUnique({ where: { id: entryId } });
    if (entry) await removeAndCompact(tx, entry);
  });
}

/** '6:00 Reformer on Monday 5 October' — for the waitlist emails. */
function sessionLabel(session: { startsAt: Date }, classTypeName: string): string {
  const local = toMelbourne(session.startsAt);
  return `the ${local.toFormat('H:mm')} ${classTypeName} on ${local.toFormat('cccc d LLLL')}`;
}

/**
 * A seat was freed: walk the waitlist in position order. Each candidate gets
 * a real booking attempt under their own plan rules; whoever can't take the
 * seat (no credit, one-per-day) is emailed, removed, and skipped. Stops on
 * the first success, an empty list, or the seat being re-taken. Booking and
 * removal are separate transactions — if a crash splits them, the stale entry
 * resolves as AlreadyBooked on the next pass and is removed then.
 */
export async function promoteWaitlist(sessionId: string): Promise<void> {
  for (;;) {
    const entry = await db.waitlistEntry.findFirst({
      where: { sessionId },
      orderBy: { position: 'asc' },
      include: { user: true, session: { include: { classType: true } } },
    });
    if (!entry) return;

    const label = sessionLabel(entry.session, entry.session.classType.name);
    try {
      await withSerializableRetry((tx) => bookTx(tx, entry.userId, sessionId, true));
    } catch (error) {
      if (error instanceof SessionFull) return; // seat re-taken; everyone keeps their place
      if (error instanceof AlreadyBooked) {
        await removeEntry(entry.id, sessionId); // booked themselves meanwhile
        continue;
      }
      if (error instanceof InsufficientCredits || error instanceof OneClassPerDay) {
        await removeEntry(entry.id, sessionId);
        await sendEmail({
          to: entry.user.email,
          ...waitlistSkippedEmail(
            entry.user.name,
            label,
            error instanceof OneClassPerDay ? 'one_per_day' : 'no_credit',
          ),
        });
        continue;
      }
      if (error instanceof HttpError) return; // e.g. the class started — leave the list be
      throw error;
    }

    await removeEntry(entry.id, sessionId);
    await sendEmail({ to: entry.user.email, ...waitlistPromotedEmail(entry.user.name, label) });
    return;
  }
}

export type AttendanceOutcome = 'attended' | 'no_show';

/**
 * Instructor/staff/owner only (guarded in the route). A no-show forfeits —
 * the credit was spent at booking time and nothing here touches the ledger.
 */
export async function markAttendance(
  sessionId: string,
  memberUserId: string,
  outcome: AttendanceOutcome,
): Promise<void> {
  const booking = await db.booking.findUnique({
    where: { userId_sessionId: { userId: memberUserId, sessionId } },
  });
  if (!booking || booking.status === BookingStatus.cancelled) {
    throw new HttpError(409, "That person isn't booked into this class.");
  }
  await db.booking.update({
    where: { id: booking.id },
    data: {
      status: outcome === 'attended' ? BookingStatus.attended : BookingStatus.no_show,
    },
  });
}

// —— session listing (powers /timetable and the portal in Phase 7) ——

export type SessionView = {
  id: string;
  startsAt: string; // ISO UTC
  durationMin: number;
  capacity: number;
  spotsLeft: number;
  classType: string;
  instructor: string;
  mine?: { bookingStatus: BookingStatus | null; waitlistPosition: number | null };
};

export async function listSessions(
  from: Date,
  to: Date,
  userId?: string,
): Promise<SessionView[]> {
  const sessions = await db.classSession.findMany({
    where: { startsAt: { gte: from, lte: to } },
    orderBy: { startsAt: 'asc' },
    include: {
      classType: true,
      instructor: true,
      _count: {
        select: { bookings: { where: { status: { in: SEAT_TAKEN_STATUSES } } } },
      },
      ...(userId
        ? {
            bookings: { where: { userId }, select: { status: true } },
            waitlist: { where: { userId }, select: { position: true } },
          }
        : {}),
    },
  });

  return sessions.map((s) => ({
    id: s.id,
    startsAt: s.startsAt.toISOString(),
    durationMin: s.durationMin,
    capacity: s.capacity,
    spotsLeft: Math.max(0, s.capacity - s._count.bookings),
    classType: s.classType.name,
    instructor: s.instructor.name,
    ...(userId
      ? {
          mine: {
            bookingStatus: s.bookings[0]?.status ?? null,
            waitlistPosition: s.waitlist[0]?.position ?? null,
          },
        }
      : {}),
  }));
}

// —— the member's own bookings (portal Bookings tab, Phase 7) ——

export type MyBookingView = {
  sessionId: string;
  startsAt: string; // ISO UTC
  classType: string;
  instructor: string;
  status: BookingStatus;
  spentCredit: boolean;
  cancelBy: string; // ISO UTC — startsAt − 12h, the refund boundary
};

export async function listMyBookings(
  userId: string,
): Promise<{ upcoming: MyBookingView[]; past: MyBookingView[] }> {
  const rows = await db.booking.findMany({
    where: { userId, status: { not: BookingStatus.cancelled } },
    include: { session: { include: { classType: true, instructor: true } } },
  });
  const now = Date.now();
  const views = rows
    .map((b) => ({
      sessionId: b.sessionId,
      startsAt: b.session.startsAt.toISOString(),
      classType: b.session.classType.name,
      instructor: b.session.instructor.name,
      status: b.status,
      spentCredit: b.spendLedgerId != null,
      cancelBy: new Date(b.session.startsAt.getTime() - CANCEL_CUTOFF_MS).toISOString(),
    }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return {
    upcoming: views.filter((v) => Date.parse(v.startsAt) > now),
    past: views.filter((v) => Date.parse(v.startsAt) <= now).reverse().slice(0, 20),
  };
}

// —— timetable horizon (weekly cron) ——

export const HORIZON_DAYS = 12 * 7;

/**
 * Keep 12 weeks of future sessions generated, reusing the Phase 2 generator;
 * the [instructorId, startsAt] unique makes reruns no-ops. Generation never
 * reaches back before opening day (5 Oct 2026) — the seed owns that boundary.
 */
export async function extendTimetable(now: Date = new Date()): Promise<number> {
  const today = toMelbourne(now).startOf('day');
  const opening = toMelbourne(openingDayUtc()).startOf('day');
  const start = DateTime.max(today, opening);
  const horizon = today.plus({ days: HORIZON_DAYS }); // exclusive
  const days = Math.floor(horizon.diff(start, 'days').days);
  if (days <= 0) return 0;

  const [classTypes, instructors] = await Promise.all([
    db.classType.findMany(),
    db.instructor.findMany(),
  ]);
  const classTypeId = Object.fromEntries(classTypes.map((t) => [t.name, t.id]));
  const instructorId = Object.fromEntries(instructors.map((i) => [i.name, i.id]));

  const sessions = generateSessions(start.toFormat('yyyy-LL-dd'), days);
  const { count } = await db.classSession.createMany({
    data: sessions.map((s) => ({
      classTypeId: classTypeId[s.classType],
      instructorId: instructorId[s.instructor],
      startsAt: s.startsAt,
      durationMin: s.durationMin,
      capacity: s.capacity,
    })),
    skipDuplicates: true,
  });
  return count;
}
