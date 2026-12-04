import { existsSync } from 'node:fs';
import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { MEL, formatClassTime, melbourneDayKey } from '@/server/lib/time';

// Integration test — runs only when Neon credentials are available (vitest
// does not load .env.local by itself). Skipped otherwise, so `pnpm test`
// stays green on machines without database access.
const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('seed (integration — requires DATABASE_URL)', () => {
  it(
    'is idempotent: a second run leaves row counts unchanged',
    async () => {
      // Dynamic import so the Prisma client is only constructed when a
      // database is actually configured.
      const { seed } = await import('../prisma/seed');
      const first = await seed();
      const second = await seed();

      expect(second).toEqual(first);
      expect(first.classTypes).toBe(3);
      expect(first.instructors).toBe(3);
      expect(first.plans).toBe(3);
      expect(first.sessions).toBeGreaterThanOrEqual(408);
    },
    180_000,
  );

  it(
    'holds the opening week in the database: 34 sessions with correct local times',
    async () => {
      const { db } = await import('../src/server/lib/db');

      const weekStart = DateTime.fromISO('2026-10-05', { zone: MEL }).startOf('day');
      const sessions = await db.classSession.findMany({
        where: {
          startsAt: {
            gte: weekStart.toUTC().toJSDate(),
            lt: weekStart.plus({ days: 7 }).toUTC().toJSDate(),
          },
        },
        orderBy: { startsAt: 'asc' },
        include: { classType: true, instructor: true },
      });

      expect(sessions).toHaveLength(34);

      // Opening class: Mon 5 Oct 06:00 AEDT — the exact UTC instant.
      expect(sessions[0]!.startsAt.toISOString()).toBe('2026-10-04T19:00:00.000Z');
      expect(formatClassTime(sessions[0]!.startsAt)).toBe('6:00');
      expect(sessions[0]!.classType.name).toBe('Reformer');
      expect(sessions[0]!.instructor.name).toBe('Claire Duval');

      // Mon–Fri carry 6 classes, Sat–Sun 2 (insertion order follows sort).
      const perDay = new Map<string, number>();
      for (const s of sessions) {
        const key = melbourneDayKey(s.startsAt);
        perDay.set(key, (perDay.get(key) ?? 0) + 1);
      }
      expect([...perDay.values()]).toEqual([6, 6, 6, 6, 6, 2, 2]);
    },
    180_000,
  );
});
