import { existsSync } from 'node:fs';
import { DateTime } from 'luxon';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// Phase 6 booking engine tests. Everything here exercises the Serializable
// transaction + row lock + ledger discipline, so the whole suite is DB-gated
// like the other integration suites. No Stripe anywhere. Sessions, class type,
// and instructor are self-contained fixtures; plans come from the seed.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.TOKEN_PEPPER ??= 'vitest-pepper';
process.env.RESEND_API_KEY = '';

const hasDb = Boolean(process.env.DATABASE_URL);

const EMAIL_SUFFIX = '@phase6-booking.lessence.test';
const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}${EMAIL_SUFFIX}`;

const HOUR_MS = 60 * 60 * 1000;
const MEL = 'Australia/Melbourne';

const FIXTURE_CLASS = 'P6 Booking Fixture';
const FIXTURE_INSTRUCTOR = 'P6 Booking Instructor';

describe.skipIf(!hasDb)('booking engine (integration — requires DATABASE_URL)', () => {
  let classTypeId: string;
  let instructorId: string;

  const cleanup = async () => {
    const { db } = await import('../src/server/lib/db');
    const users = await db.user.findMany({
      where: { email: { endsWith: EMAIL_SUFFIX } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await db.creditLedger.deleteMany({ where: { userId: { in: ids } } });
    await db.waitlistEntry.deleteMany({ where: { userId: { in: ids } } });
    await db.booking.deleteMany({ where: { userId: { in: ids } } });
    await db.creditGrant.deleteMany({ where: { userId: { in: ids } } });
    await db.membership.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    const classType = await db.classType.findUnique({ where: { name: FIXTURE_CLASS } });
    if (classType) {
      await db.classSession.deleteMany({ where: { classTypeId: classType.id } });
      await db.classType.delete({ where: { id: classType.id } });
    }
    await db.instructor.deleteMany({ where: { name: FIXTURE_INSTRUCTOR } });
  };

  beforeAll(async () => {
    await cleanup();
    const { db } = await import('../src/server/lib/db');
    classTypeId = (await db.classType.create({ data: { name: FIXTURE_CLASS } })).id;
    instructorId = (await db.instructor.create({ data: { name: FIXTURE_INSTRUCTOR } })).id;
  }, 120_000);

  afterAll(async () => {
    await cleanup();
    const { db } = await import('../src/server/lib/db');
    await db.$disconnect();
  }, 120_000);

  afterEach(() => {
    vi.useRealTimers();
  });

  // startsAt must be unique per instructor — hand each session its own instant
  let sessionMinute = 0;
  const makeSession = async (startsAt: Date, capacity = 12) => {
    const { db } = await import('../src/server/lib/db');
    return db.classSession.create({
      data: {
        classTypeId,
        instructorId,
        startsAt: new Date(startsAt.getTime() + sessionMinute++ * 1000),
        capacity,
      },
    });
  };

  const makeUser = async (
    tag: string,
    opts: { credits?: number; plan?: 'two' | 'unlimited'; status?: 'active' | 'frozen' } = {},
  ) => {
    const { db } = await import('../src/server/lib/db');
    const { grantCredits } = await import('../src/server/services/credits');
    const user = await db.user.create({
      data: { name: `P6 ${tag}`, email: uniqueEmail(tag), passwordHash: 'x' },
    });
    if (opts.plan) {
      await db.membership.create({
        data: { userId: user.id, planCode: opts.plan, status: opts.status ?? 'active' },
      });
    }
    if (opts.credits) {
      await db.$transaction((tx) => grantCredits(tx, user.id, opts.credits!, 'admin', null));
    }
    return user;
  };

  /** A session `days` Melbourne calendar days ahead, at 12:00 local. */
  const sessionAtDay = async (days: number, capacity = 12) => {
    const noon = DateTime.now().setZone(MEL).startOf('day').plus({ days }).set({ hour: 12 });
    return makeSession(noon.toUTC().toJSDate(), capacity);
  };

  it(
    'capacity race: 20 parallel books on a 12-capacity session yield exactly 12 seats and 12 spends',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { book, SessionFull } = await import('../src/server/services/booking');
      const { getBalance } = await import('../src/server/services/credits');

      const session = await sessionAtDay(2);
      // fixtures one at a time: the race under test is book(), and twenty
      // parallel setups only race each other for database connections
      const users: Awaited<ReturnType<typeof makeUser>>[] = [];
      for (let i = 0; i < 20; i++) users.push(await makeUser(`race-${i}`, { credits: 1 }));

      const results = await Promise.allSettled(users.map((u) => book(u.id, session.id)));
      const won = results.filter((r) => r.status === 'fulfilled');
      const lost = results.filter((r) => r.status === 'rejected');
      expect(won).toHaveLength(12);
      expect(lost).toHaveLength(8);
      for (const r of lost) {
        expect((r as PromiseRejectedResult).reason).toBeInstanceOf(SessionFull);
      }

      const booked = await db.booking.count({
        where: { sessionId: session.id, status: 'booked' },
      });
      expect(booked).toBe(12);
      const spends = await db.creditLedger.count({
        where: {
          reason: 'booking_spend',
          booking: { sessionId: session.id },
        },
      });
      expect(spends).toBe(12);
      // the eight refused kept their credit
      const balances = await Promise.all(users.map((u) => getBalance(u.id)));
      expect(balances.filter((b) => b === 1)).toHaveLength(8);
      expect(balances.filter((b) => b === 0)).toHaveLength(12);
    },
    180_000,
  );

  it(
    'cancel at 12h01m refunds; at 11h59m forfeits — ledger exact in both',
    async () => {
      const { book, cancel } = await import('../src/server/services/booking');
      const { getBalance } = await import('../src/server/services/credits');
      const { db } = await import('../src/server/lib/db');

      const user = await makeUser('cutoff', { credits: 2 });
      const refundable = await makeSession(new Date(Date.now() + 12 * HOUR_MS + 60_000));
      const forfeited = await makeSession(new Date(Date.now() + 12 * HOUR_MS - 60_000));

      await book(user.id, refundable.id);
      expect(await getBalance(user.id)).toBe(1);
      expect(await cancel(user.id, refundable.id)).toEqual({ refunded: true });
      expect(await getBalance(user.id)).toBe(2);

      await book(user.id, forfeited.id);
      expect(await getBalance(user.id)).toBe(1);
      expect(await cancel(user.id, forfeited.id)).toEqual({ refunded: false });
      expect(await getBalance(user.id)).toBe(1);

      const rows = await db.creditLedger.findMany({
        where: { userId: user.id },
        orderBy: { seq: 'asc' },
        select: { delta: true, reason: true, balanceAfter: true },
      });
      expect(rows).toEqual([
        { delta: 2, reason: 'admin_adjust', balanceAfter: 2 },
        { delta: -1, reason: 'booking_spend', balanceAfter: 1 },
        { delta: 1, reason: 'cancel_refund', balanceAfter: 2 },
        { delta: -1, reason: 'booking_spend', balanceAfter: 1 },
      ]);
    },
    60_000,
  );

  it(
    'unlimited: one class per Melbourne day, day boundary across the 4 Oct DST change',
    async () => {
      // Melbourne leaves +10:00 for +11:00 at 2am Sun 4 Oct 2026
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-10-01T00:00:00Z'));

      const { book, cancel, OneClassPerDay } = await import('../src/server/services/booking');
      const { db } = await import('../src/server/lib/db');

      const user = await makeUser('unlimited', { plan: 'unlimited' });
      const sat = await makeSession(new Date('2026-10-03T08:00:00Z')); // Sat 3 Oct 18:00 +10
      const sunEarly = await makeSession(new Date('2026-10-03T15:00:00Z')); // Sun 4 Oct 01:00 +10
      const sunLate = await makeSession(new Date('2026-10-04T12:00:00Z')); // Sun 4 Oct 23:00 +11
      const monday = await makeSession(new Date('2026-10-04T19:00:00Z')); // Mon 5 Oct 06:00 +11

      const first = await book(user.id, sunEarly.id);
      expect(first.spentCredit).toBe(false);
      const row = await db.booking.findUniqueOrThrow({ where: { id: first.bookingId } });
      expect(row.spendLedgerId).toBeNull();

      // same Melbourne day (4 Oct), even though the UTC dates differ
      await expect(book(user.id, sunLate.id)).rejects.toBeInstanceOf(OneClassPerDay);
      // neighbouring days are fine
      await expect(book(user.id, sat.id)).resolves.toMatchObject({ spentCredit: false });
      await expect(book(user.id, monday.id)).resolves.toMatchObject({ spentCredit: false });

      // cancelling a spendless booking refunds nothing and frees the day
      expect(await cancel(user.id, sunEarly.id)).toEqual({ refunded: false });
      await expect(book(user.id, sunLate.id)).resolves.toMatchObject({ spentCredit: false });
      expect(await db.creditLedger.count({ where: { userId: user.id } })).toBe(0);
    },
    60_000,
  );

  it(
    'booking windows: member day 14 ok / day 15 rejected; casual day 7 ok / day 8 rejected',
    async () => {
      const { book } = await import('../src/server/services/booking');

      const member = await makeUser('window-member', { plan: 'two', credits: 2 });
      const casual = await makeUser('window-casual', { credits: 2 });

      const day14 = await sessionAtDay(14);
      const day15 = await sessionAtDay(15);
      const day7 = await sessionAtDay(7);
      const day8 = await sessionAtDay(8);

      await expect(book(member.id, day14.id)).resolves.toMatchObject({ spentCredit: true });
      await expect(book(member.id, day15.id)).rejects.toThrowError(
        'Members can book up to 14 days ahead.',
      );
      await expect(book(casual.id, day7.id)).resolves.toMatchObject({ spentCredit: true });
      await expect(book(casual.id, day8.id)).rejects.toThrowError(
        'Bookings open 7 days ahead — check back a little closer to the day.',
      );
    },
    60_000,
  );

  it(
    'waitlist: zero-credit entrant is skipped, the next is promoted on their credit, positions stay dense',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { book, cancel, joinWaitlist, leaveWaitlist } = await import(
        '../src/server/services/booking'
      );
      const { getBalance } = await import('../src/server/services/credits');

      const session = await sessionAtDay(3, 2);
      const seatA = await makeUser('seat-a', { credits: 1 });
      const seatB = await makeUser('seat-b', { credits: 1 });
      await book(seatA.id, session.id);
      await book(seatB.id, session.id);

      // full house — booking now offers the waitlist
      const broke = await makeUser('wl-broke'); // no credits
      const flush = await makeUser('wl-flush', { credits: 1 });
      const last = await makeUser('wl-last', { credits: 1 });
      await expect(joinWaitlist(broke.id, session.id)).resolves.toEqual({ position: 1 });
      await expect(joinWaitlist(flush.id, session.id)).resolves.toEqual({ position: 2 });
      await expect(joinWaitlist(last.id, session.id)).resolves.toEqual({ position: 3 });

      // a not-full session refuses the waitlist
      const open = await sessionAtDay(3);
      await expect(joinWaitlist(flush.id, open.id)).rejects.toThrowError(
        'There are still places in that class — you can book it.',
      );

      // seat frees → broke is skipped (no credit), flush is promoted and pays
      await cancel(seatA.id, session.id);

      expect(
        await db.waitlistEntry.findUnique({
          where: { sessionId_userId: { sessionId: session.id, userId: broke.id } },
        }),
      ).toBeNull();
      const promoted = await db.booking.findUniqueOrThrow({
        where: { userId_sessionId: { userId: flush.id, sessionId: session.id } },
      });
      expect(promoted.status).toBe('booked');
      const spend = await db.creditLedger.findFirst({
        where: { userId: flush.id, bookingId: promoted.id },
      });
      expect(spend?.reason).toBe('waitlist_promote_spend');
      expect(await getBalance(flush.id)).toBe(0);

      // the remaining entry compacted to position 1; leaving empties the list
      const remaining = await db.waitlistEntry.findMany({ where: { sessionId: session.id } });
      expect(remaining.map((e) => [e.userId, e.position])).toEqual([[last.id, 1]]);
      await leaveWaitlist(last.id, session.id);
      expect(await db.waitlistEntry.count({ where: { sessionId: session.id } })).toBe(0);
    },
    120_000,
  );

  it(
    'rebooking a cancelled session spends again: two spend rows, one refund row',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { book, cancel } = await import('../src/server/services/booking');
      const { getBalance } = await import('../src/server/services/credits');

      const user = await makeUser('rebook', { credits: 2 });
      const session = await sessionAtDay(4);

      const first = await book(user.id, session.id);
      await cancel(user.id, session.id);
      const second = await book(user.id, session.id);
      expect(second.bookingId).toBe(first.bookingId); // same row, flipped back

      const rows = await db.creditLedger.findMany({
        where: { userId: user.id, bookingId: first.bookingId },
        orderBy: { seq: 'asc' },
        select: { delta: true, reason: true },
      });
      expect(rows).toEqual([
        { delta: -1, reason: 'booking_spend' },
        { delta: 1, reason: 'cancel_refund' },
        { delta: -1, reason: 'booking_spend' },
      ]);
      expect(await getBalance(user.id)).toBe(1);

      const row = await db.booking.findUniqueOrThrow({ where: { id: first.bookingId } });
      expect(row.status).toBe('booked');
      expect(row.spendLedgerId).not.toBeNull();
    },
    60_000,
  );

  it(
    'timetable horizon: extension before opening day creates nothing new while the seed covers it',
    async () => {
      const { extendTimetable } = await import('../src/server/services/booking');
      const { db } = await import('../src/server/lib/db');

      // horizon entirely before opening day → no rows, no writes
      expect(await extendTimetable(new Date('2026-01-01T00:00:00Z'))).toBe(0);

      // opening day's horizon is exactly the seeded 12 weeks → pure no-op.
      // Pinned rather than `new Date()`: on the real clock this stopped being
      // true once opening day passed, and the call then wrote real sessions
      // into whichever database the suite was pointed at.
      const openingDay = new Date('2026-10-05T02:00:00Z'); // 13:00 Melbourne
      const before = await db.classSession.count();
      expect(await extendTimetable(openingDay)).toBe(0);
      expect(await db.classSession.count()).toBe(before);
    },
    60_000,
  );
});
