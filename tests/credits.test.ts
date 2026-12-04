import { existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Phase 5 ledger tests. Everything here needs Postgres (the advisory-lock
// discipline is the thing under test), so the whole suite is DB-gated like
// the other integration suites. No Stripe anywhere.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.TOKEN_PEPPER ??= 'vitest-pepper';
process.env.RESEND_API_KEY = '';

const hasDb = Boolean(process.env.DATABASE_URL);

const EMAIL_SUFFIX = '@phase5-credits.lessence.test';
const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}${EMAIL_SUFFIX}`;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

describe.skipIf(!hasDb)('credits ledger (integration — requires DATABASE_URL)', () => {
  const FIXTURE_CLASS = 'P5 Credits Fixture';
  let sessionIds: string[] = [];
  let sessionCursor = 0;
  const nextSessionId = () => {
    const id = sessionIds[sessionCursor++];
    if (!id) throw new Error('test fixture ran out of class sessions');
    return id;
  };

  const cleanup = async () => {
    const { db } = await import('../src/server/lib/db');
    const users = await db.user.findMany({
      where: { email: { endsWith: EMAIL_SUFFIX } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await db.creditLedger.deleteMany({ where: { userId: { in: ids } } });
    await db.booking.deleteMany({ where: { userId: { in: ids } } });
    await db.creditGrant.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    const classType = await db.classType.findUnique({ where: { name: FIXTURE_CLASS } });
    if (classType) {
      await db.classSession.deleteMany({ where: { classTypeId: classType.id } });
      await db.classType.delete({ where: { id: classType.id } });
    }
    await db.instructor.deleteMany({ where: { name: 'P5 Credits Instructor' } });
  };

  beforeAll(async () => {
    await cleanup();
    // self-contained sessions for bookings (unique [userId, sessionId] means
    // every spend needs its own session; don't lean on seed data)
    const { db } = await import('../src/server/lib/db');
    const classType = await db.classType.create({ data: { name: FIXTURE_CLASS } });
    const instructor = await db.instructor.create({ data: { name: 'P5 Credits Instructor' } });
    const base = Date.now() + 365 * DAY_MS;
    await db.classSession.createMany({
      data: Array.from({ length: 160 }, (_, i) => ({
        classTypeId: classType.id,
        instructorId: instructor.id,
        startsAt: new Date(base + i * HOUR_MS),
      })),
    });
    sessionIds = (
      await db.classSession.findMany({
        where: { classTypeId: classType.id },
        select: { id: true },
      })
    ).map((s) => s.id);
  }, 120_000);

  afterAll(async () => {
    await cleanup();
    const { db } = await import('../src/server/lib/db');
    await db.$disconnect();
  }, 120_000);

  const makeUser = async (tag: string) => {
    const { db } = await import('../src/server/lib/db');
    return db.user.create({
      data: { name: `P5 ${tag}`, email: uniqueEmail(tag), passwordHash: 'x' },
    });
  };

  const makeBooking = async (userId: string) => {
    const { db } = await import('../src/server/lib/db');
    return db.booking.create({
      data: { userId, sessionId: nextSessionId(), status: 'booked' },
    });
  };

  it(
    'spend draws from the grant with the earliest expiry, nulls last (FIFO by expiry)',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { grantCredits, spendCredit, getBalance } = await import(
        '../src/server/services/credits'
      );
      const user = await makeUser('fifo');
      const now = Date.now();

      const grants: Record<string, string> = {};
      await db.$transaction(async (tx) => {
        grants.never = (
          await grantCredits(tx, user.id, 1, 'admin', null)
        ).grant.id;
        grants.late = (
          await grantCredits(tx, user.id, 1, 'pack_5', new Date(now + 5 * DAY_MS))
        ).grant.id;
        grants.soon = (
          await grantCredits(tx, user.id, 1, 'weekly', new Date(now + 2 * DAY_MS))
        ).grant.id;
      });
      expect(await getBalance(user.id)).toBe(3);

      const order: string[] = [];
      for (let i = 0; i < 3; i++) {
        const booking = await makeBooking(user.id);
        const spend = await db.$transaction((tx) =>
          spendCredit(tx, user.id, 'booking_spend', booking.id),
        );
        order.push(spend.grantId);
      }
      expect(order).toEqual([grants.soon, grants.late, grants.never]);
      expect(await getBalance(user.id)).toBe(0);
    },
    120_000,
  );

  it(
    'spending at zero throws InsufficientCredits and writes nothing',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { spendCredit, InsufficientCredits, getBalance } = await import(
        '../src/server/services/credits'
      );
      const user = await makeUser('zero');
      const result = await db
        .$transaction((tx) => spendCredit(tx, user.id, 'booking_spend'))
        .catch((e: unknown) => e);
      expect(result).toBeInstanceOf(InsufficientCredits);
      expect(await getBalance(user.id)).toBe(0);
      expect(await db.creditLedger.count({ where: { userId: user.id } })).toBe(0);
    },
    120_000,
  );

  it(
    'an expired grant cannot be spent even before the expiry job sweeps it',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { grantCredits, spendCredit, InsufficientCredits } = await import(
        '../src/server/services/credits'
      );
      const user = await makeUser('expired-spend');
      await db.$transaction(async (tx) => {
        await grantCredits(tx, user.id, 2, 'weekly', new Date(Date.now() + 5));
      });
      await new Promise((r) => setTimeout(r, 30));
      const result = await db
        .$transaction((tx) => spendCredit(tx, user.id, 'booking_spend'))
        .catch((e: unknown) => e);
      expect(result).toBeInstanceOf(InsufficientCredits);
    },
    120_000,
  );

  it(
    'refund goes back onto an unexpired original grant; an expired original spawns a 14-day refund grant',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { grantCredits, spendCredit, refundCredit, getBalance } = await import(
        '../src/server/services/credits'
      );
      const user = await makeUser('refund');

      // case 1: original grant still valid → +1 back onto it
      const grantId = await db.$transaction(async (tx) => {
        return (await grantCredits(tx, user.id, 1, 'weekly', new Date(Date.now() + 3 * DAY_MS)))
          .grant.id;
      });
      const b1 = await makeBooking(user.id);
      await db.$transaction((tx) => spendCredit(tx, user.id, 'booking_spend', b1.id));
      await db.$transaction((tx) => refundCredit(tx, user.id, b1.id));
      const original = await db.creditGrant.findUniqueOrThrow({ where: { id: grantId } });
      expect(original.remaining).toBe(1);
      expect(await getBalance(user.id)).toBe(1);

      // case 2: original expires between spend and refund → fresh refund grant.
      // The lapse is written, not waited for: a sub-second lifetime has to
      // outlast the spend's round trips, and on a slow link it doesn't. One
      // day sorts ahead of case 1's three, so FIFO spends from this grant.
      const shortId = await db.$transaction(async (tx) => {
        return (await grantCredits(tx, user.id, 1, 'casual', new Date(Date.now() + DAY_MS)))
          .grant.id;
      });
      const b2 = await makeBooking(user.id);
      await db.$transaction((tx) => spendCredit(tx, user.id, 'booking_spend', b2.id));
      await db.creditGrant.update({
        where: { id: shortId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await db.$transaction((tx) => refundCredit(tx, user.id, b2.id));
      const short = await db.creditGrant.findUniqueOrThrow({ where: { id: shortId } });
      expect(short.remaining).toBe(0); // untouched — it had expired
      const refundGrant = await db.creditGrant.findFirst({
        where: { userId: user.id, source: 'refund' },
      });
      expect(refundGrant).not.toBeNull();
      expect(refundGrant?.remaining).toBe(1);
      const ttlDays = (refundGrant!.expiresAt!.getTime() - Date.now()) / DAY_MS;
      expect(ttlDays).toBeGreaterThan(13.9);
      expect(ttlDays).toBeLessThanOrEqual(14);
      expect(await getBalance(user.id)).toBe(2);

      // refunding a booking that never spent (unlimited plan) is a null no-op
      const b3 = await makeBooking(user.id);
      const noop = await db.$transaction((tx) => refundCredit(tx, user.id, b3.id));
      expect(noop).toBeNull();
      expect(await getBalance(user.id)).toBe(2);
    },
    120_000,
  );

  it(
    'expireCredits zeroes every lapsed grant with a −remaining ledger row each',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { grantCredits, spendCredit, expireCredits, getBalance } = await import(
        '../src/server/services/credits'
      );
      const user = await makeUser('expiry');
      const introId = await db.$transaction(async (tx) => {
        const intro = await grantCredits(tx, user.id, 3, 'intro', new Date(Date.now() + DAY_MS));
        await grantCredits(tx, user.id, 5, 'pack_5', new Date(Date.now() + 90 * DAY_MS));
        return intro.grant.id;
      });
      const booking = await makeBooking(user.id);
      // spends 1 from the intro grant (earliest expiry) → 2 left to expire
      await db.$transaction((tx) => spendCredit(tx, user.id, 'booking_spend', booking.id));
      // lapse it by hand rather than by sleeping (see the refund test)
      await db.creditGrant.update({
        where: { id: introId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const expired = await db.$transaction((tx) => expireCredits(tx, user.id));
      expect(expired).toBe(2);
      expect(await getBalance(user.id)).toBe(5);

      const expiryRows = await db.creditLedger.findMany({
        where: { userId: user.id, reason: 'expiry' },
      });
      expect(expiryRows).toHaveLength(1);
      expect(expiryRows[0].delta).toBe(-2);

      // idempotent — nothing left to expire
      expect(await db.$transaction((tx) => expireCredits(tx, user.id))).toBe(0);
    },
    120_000,
  );

  it(
    'property: random concurrent grant/spend/refund/expire keeps the ledger consistent and never negative',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const { grantCredits, spendCredit, refundCredit, expireCredits, getBalance, InsufficientCredits } =
        await import('../src/server/services/credits');
      const user = await makeUser('prop');

      const WORKERS = 4;
      const OPS = 12;
      // four workers queue on one user's ledger lock; Prisma's 2s/5s defaults
      // count that queueing as failure before the ledger has been tested
      const ROOMY = { maxWait: 20_000, timeout: 60_000 };
      const rand = (n: number) => Math.floor(Math.random() * n);

      const worker = async (): Promise<void> => {
        const spentBookings: string[] = [];
        for (let i = 0; i < OPS; i++) {
          const dice = rand(10);
          try {
            if (dice < 4) {
              // grant 1–3, expiring never / in an hour / almost immediately
              const ttl = [null, HOUR_MS, 60][rand(3)];
              await db.$transaction((tx) =>
                grantCredits(
                  tx,
                  user.id,
                  1 + rand(3),
                  'admin',
                  ttl === null ? null : new Date(Date.now() + ttl),
                ),
                ROOMY,
              );
            } else if (dice < 7) {
              const booking = await makeBooking(user.id);
              await db.$transaction(
                (tx) => spendCredit(tx, user.id, 'booking_spend', booking.id),
                ROOMY,
              );
              spentBookings.push(booking.id);
            } else if (dice < 9) {
              const target = spentBookings.splice(rand(spentBookings.length), 1)[0];
              if (target) {
                await db.$transaction((tx) => refundCredit(tx, user.id, target), ROOMY);
              }
            } else {
              await db.$transaction((tx) => expireCredits(tx, user.id), ROOMY);
            }
          } catch (error) {
            if (!(error instanceof InsufficientCredits)) throw error;
          }
        }
      };

      // let every worker finish before judging: a rejected Promise.all leaves
      // the others writing ledger rows underneath the suite's cleanup, which
      // then fails on the foreign key and strands its fixtures in the database
      const settled = await Promise.allSettled(Array.from({ length: WORKERS }, () => worker()));
      for (const s of settled) if (s.status === 'rejected') throw s.reason;

      // replay: every balanceAfter must equal the previous plus its delta,
      // starting at 0, never dipping negative
      const rows = await db.creditLedger.findMany({
        where: { userId: user.id },
        orderBy: { seq: 'asc' },
      });
      let running = 0;
      for (const row of rows) {
        running += row.delta;
        expect(row.balanceAfter).toBe(running);
        expect(row.balanceAfter).toBeGreaterThanOrEqual(0);
      }

      // head balance equals the delta sum
      expect(await getBalance(user.id)).toBe(running);

      // after a final sweep, the ledger agrees with the grants table
      await db.$transaction((tx) => expireCredits(tx, user.id));
      const grants = await db.creditGrant.findMany({ where: { userId: user.id } });
      for (const g of grants) {
        expect(g.remaining).toBeGreaterThanOrEqual(0);
        expect(g.remaining).toBeLessThanOrEqual(g.amount);
      }
      const remainingSum = grants.reduce((sum, g) => sum + g.remaining, 0);
      expect(await getBalance(user.id)).toBe(remainingSum);
    },
    300_000,
  );
});
