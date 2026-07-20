import { DateTime } from 'luxon';
import type { Prisma } from '../../generated/prisma/client';
import { BookingStatus, MembershipStatus } from '../../generated/prisma/enums';
import { db } from '../lib/db';
import { MEL } from '../lib/time';

// Read models for the three staff views (phases/PHASE-7-frontend.md task 3,
// MASTER-PROMPT §3.15–17). Read-only by design: taking the roll goes through
// booking.markAttendance and note text through health-notes.revealHealthNote,
// so nothing here moves credits or writes state.

// Cancelled bookings leave the roster; waitlist entries were never on it.
const ON_ROSTER = [BookingStatus.booked, BookingStatus.attended, BookingStatus.no_show] as const;

export type RosterMember = {
  userId: string;
  name: string;
  status: BookingStatus;
  /** Instructor view only: a note exists. The text needs a second, audited tap. */
  hasNote?: boolean;
};

export type RosterSession = {
  id: string;
  startsAt: string; // ISO UTC
  classType: string;
  instructor: string;
  capacity: number;
  roster: RosterMember[];
};

const sessionInclude = {
  classType: { select: { name: true } },
  instructor: { select: { name: true } },
  bookings: {
    where: { status: { in: [...ON_ROSTER] } },
    select: { userId: true, status: true, user: { select: { name: true } } },
  },
} satisfies Prisma.ClassSessionInclude;

type SessionRow = Prisma.ClassSessionGetPayload<{ include: typeof sessionInclude }>;

function toRoster(s: SessionRow): RosterSession {
  return {
    id: s.id,
    startsAt: s.startsAt.toISOString(),
    classType: s.classType.name,
    instructor: s.instructor.name,
    capacity: s.capacity,
    roster: s.bookings
      .map((b) => ({ userId: b.userId, name: b.user.name, status: b.status }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Front desk: every class in the window, whoever is teaching it. */
export async function deskDay(from: Date, to: Date): Promise<RosterSession[]> {
  const sessions = await db.classSession.findMany({
    where: { startsAt: { gte: from, lte: to } },
    orderBy: { startsAt: 'asc' },
    include: sessionInclude,
  });
  return sessions.map(toRoster);
}

/**
 * Instructor: only the classes this instructor is taking, with a flag marking
 * who has a health note. The note text is deliberately absent — reading it is
 * a separate, audited call (MASTER-PROMPT §7).
 */
export async function instructorDay(
  instructorUserId: string,
  from: Date,
  to: Date,
): Promise<RosterSession[]> {
  const sessions = await db.classSession.findMany({
    where: { startsAt: { gte: from, lte: to }, instructor: { userId: instructorUserId } },
    orderBy: { startsAt: 'asc' },
    include: sessionInclude,
  });

  const userIds = [...new Set(sessions.flatMap((s) => s.bookings.map((b) => b.userId)))];
  const flagged = new Set(
    (
      await db.healthNote.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true },
      })
    ).map((n) => n.userId),
  );

  return sessions.map((s) => {
    const view = toRoster(s);
    return {
      ...view,
      roster: view.roster.map((m) => ({ ...m, hasNote: flagged.has(m.userId) })),
    };
  });
}

// —— owner dashboard ——

export type OwnerMetrics = {
  /** "Week of 13–19 Jul 2026" */
  weekLabel: string;
  mrrCents: number;
  activeMembers: number;
  /** 0–1, or null when no class has run yet this week. */
  fillRate: number | null;
  classesRun: number;
  noShows: number;
  outstandingCredits: number;
  foundingMembers: number;
};

/**
 * The five numbers the phase file asks for, over the current Melbourne week to
 * date. Before opening day nothing has run yet, so fill rate reports null
 * rather than a misleading 0%.
 */
export async function ownerMetrics(now: Date = new Date()): Promise<OwnerMetrics> {
  const local = DateTime.fromJSDate(now).setZone(MEL);
  const weekStart = local.startOf('week');
  const weekEnd = weekStart.plus({ days: 6 });
  const weekLabel =
    weekStart.month === weekEnd.month
      ? `Week of ${weekStart.toFormat('d')}–${weekEnd.toFormat('d LLL yyyy')}`
      : `Week of ${weekStart.toFormat('d LLL')}–${weekEnd.toFormat('d LLL yyyy')}`;

  const [memberships, ran, grants, foundingMembers] = await Promise.all([
    // MRR is the sum of what active memberships bill weekly. Frozen members
    // are not billed while paused, so they are not in it.
    db.membership.findMany({
      where: { status: MembershipStatus.active },
      select: { plan: { select: { weeklyPriceCents: true } } },
    }),
    db.classSession.findMany({
      where: { startsAt: { gte: weekStart.toUTC().toJSDate(), lte: now } },
      select: {
        capacity: true,
        bookings: { where: { status: { in: [...ON_ROSTER] } }, select: { status: true } },
      },
    }),
    db.creditGrant.aggregate({
      _sum: { remaining: true },
      where: {
        remaining: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
    db.membership.count({
      where: { founding: true, status: { not: MembershipStatus.cancelled } },
    }),
  ]);

  const seats = ran.reduce((sum, s) => sum + s.capacity, 0);
  const filled = ran.reduce((sum, s) => sum + s.bookings.length, 0);
  const noShows = ran.reduce(
    (sum, s) => sum + s.bookings.filter((b) => b.status === BookingStatus.no_show).length,
    0,
  );

  return {
    weekLabel,
    mrrCents: memberships.reduce((sum, m) => sum + m.plan.weeklyPriceCents, 0),
    activeMembers: memberships.length,
    fillRate: seats > 0 ? filled / seats : null,
    classesRun: ran.length,
    noShows,
    outstandingCredits: grants._sum.remaining ?? 0,
    foundingMembers,
  };
}
