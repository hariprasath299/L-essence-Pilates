import '../prisma/load-env';
import { db } from '../src/server/lib/db';
import { getBalance, grantCredits } from '../src/server/services/credits';
import {
  book,
  cancel,
  joinWaitlist,
  promoteWaitlist,
} from '../src/server/services/booking';

// `pnpm tsx scripts/booking-smoke.ts` — the Phase 6 acceptance walkthrough,
// in-process against the real database (same precedent as billing-smoke):
// book → balance −1 → cancel outside 12h → balance restored → fill a session
// → waitlist → cancel one → auto-promotion fires (email prints in console
// mode). Self-contained fixtures, full cleanup, nothing left behind.

const HOUR_MS = 60 * 60 * 1000;
const CLASS_NAME = 'Smoke Booking Fixture';
const INSTRUCTOR_NAME = 'Smoke Booking Instructor';
const EMAIL_SUFFIX = '@booking-smoke.lessence.test';

function fail(message: string): never {
  throw new Error(`SMOKE FAIL: ${message}`);
}

async function assertBalance(userId: string, expected: number, label: string): Promise<void> {
  const balance = await getBalance(userId);
  if (balance !== expected) fail(`${label}: balance ${balance}, expected ${expected}`);
  console.log(`${label}: balance ${balance} ✓`);
}

async function cleanup(): Promise<void> {
  const users = await db.user.findMany({
    where: { email: { endsWith: EMAIL_SUFFIX } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  await db.creditLedger.deleteMany({ where: { userId: { in: ids } } });
  await db.waitlistEntry.deleteMany({ where: { userId: { in: ids } } });
  await db.booking.deleteMany({ where: { userId: { in: ids } } });
  await db.creditGrant.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  const classType = await db.classType.findUnique({ where: { name: CLASS_NAME } });
  if (classType) {
    await db.classSession.deleteMany({ where: { classTypeId: classType.id } });
    await db.classType.delete({ where: { id: classType.id } });
  }
  await db.instructor.deleteMany({ where: { name: INSTRUCTOR_NAME } });
}

async function main(): Promise<void> {
  await cleanup();

  const classType = await db.classType.create({ data: { name: CLASS_NAME } });
  const instructor = await db.instructor.create({ data: { name: INSTRUCTOR_NAME } });
  const makeSession = (hoursAhead: number, capacity: number) =>
    db.classSession.create({
      data: {
        classTypeId: classType.id,
        instructorId: instructor.id,
        startsAt: new Date(Date.now() + hoursAhead * HOUR_MS),
        capacity,
      },
    });
  const makeUser = async (tag: string, credits: number) => {
    const user = await db.user.create({
      data: { name: `Smoke ${tag}`, email: `${tag}${EMAIL_SUFFIX}`, passwordHash: 'x' },
    });
    if (credits > 0) {
      await db.$transaction((tx) => grantCredits(tx, user.id, credits, 'admin', null, 'booking-smoke'));
    }
    return user;
  };

  try {
    // book → balance −1 → cancel outside 12h → balance restored
    const solo = await makeSession(48, 12);
    const alice = await makeUser('alice', 2);
    await assertBalance(alice.id, 2, 'granted');
    await book(alice.id, solo.id);
    await assertBalance(alice.id, 1, 'booked');
    const { refunded } = await cancel(alice.id, solo.id);
    if (!refunded) fail('cancel 48h out did not refund');
    await assertBalance(alice.id, 2, 'cancelled outside 12h');

    // fill a 2-seat session → waitlist → cancel one → promotion with email
    const tight = await makeSession(48, 2);
    const seat1 = await makeUser('seat1', 1);
    const seat2 = await makeUser('seat2', 1);
    await book(seat1.id, tight.id);
    await book(seat2.id, tight.id);
    const waiter = await makeUser('waiter', 1);
    const { position } = await joinWaitlist(waiter.id, tight.id);
    if (position !== 1) fail(`waitlist position ${position}, expected 1`);
    console.log('session full, waiter queued at position 1 ✓');

    console.log('cancelling a seat — promotion email should print below:');
    await cancel(seat1.id, tight.id); // cancel() runs promoteWaitlist itself
    await promoteWaitlist(tight.id); // idempotent second pass — proves it settles

    const promoted = await db.booking.findUnique({
      where: { userId_sessionId: { userId: waiter.id, sessionId: tight.id } },
    });
    if (promoted?.status !== 'booked') fail('waiter was not promoted');
    const spend = await db.creditLedger.findFirst({
      where: { userId: waiter.id, bookingId: promoted.id },
    });
    if (spend?.reason !== 'waitlist_promote_spend') fail('promotion did not spend the credit');
    await assertBalance(waiter.id, 0, 'promoted (credit spent)');
    const left = await db.waitlistEntry.count({ where: { sessionId: tight.id } });
    if (left !== 0) fail(`waitlist should be empty, has ${left}`);
    console.log('promotion booked the waiter, list empty ✓');

    console.log('SMOKE PASS');
  } finally {
    await cleanup();
    console.log('cleaned up');
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
