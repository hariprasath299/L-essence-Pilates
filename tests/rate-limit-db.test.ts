import { existsSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { HttpError } from '@/server/lib/errors';

// PHASE-8 task 2. The Phase 3 limiter was a Map in one instance's memory, so
// its test could be a pure unit; this one is a token bucket in Postgres and
// only means anything against a real database. What has to hold: the burst is
// spent exactly once per attempt, refill really is time-based, keys are
// independent, and the lockout a hammering client earns stays bounded.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}

const hasDb = Boolean(process.env.DATABASE_URL);
const PREFIX = `vitest:${Date.now()}:${Math.random().toString(36).slice(2)}`;
const key = (tag: string) => `${PREFIX}:${tag}`;

describe.skipIf(!hasDb)('durable rate limit (integration)', () => {
  afterAll(async () => {
    const { db } = await import('@/server/lib/db');
    await db.rateLimit.deleteMany({ where: { key: { startsWith: PREFIX } } });
  });

  it('allows exactly the burst, then 429s, leaving other keys untouched', async () => {
    const { LIMITS, rateLimit } = await import('@/server/lib/rate-limit');
    const mine = key('burst');

    for (let i = 0; i < LIMITS.login.burst; i += 1) {
      await expect(rateLimit([mine], LIMITS.login)).resolves.toBeUndefined();
    }

    const thrown = await rateLimit([mine], LIMITS.login).catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(HttpError);
    expect((thrown as HttpError).status).toBe(429);
    expect((thrown as HttpError).message).toMatch(/Too many attempts/);

    await expect(rateLimit([key('untouched')], LIMITS.login)).resolves.toBeUndefined();
  });

  it('survives a cold start — the bucket is the row, not the process', async () => {
    const { db } = await import('@/server/lib/db');
    const { LIMITS, rateLimit } = await import('@/server/lib/rate-limit');
    const mine = key('durable');

    for (let i = 0; i < LIMITS.passwordReset.burst; i += 1) {
      await rateLimit([mine], LIMITS.passwordReset);
    }
    await expect(rateLimit([mine], LIMITS.passwordReset)).rejects.toThrow(/Too many attempts/);

    // the state a new serverless instance would find
    const row = await db.rateLimit.findUniqueOrThrow({ where: { key: mine } });
    expect(row.tokens).toBeLessThan(0);
  });

  it('refills over time at the configured rate', async () => {
    const { db } = await import('@/server/lib/db');
    const { rateLimit } = await import('@/server/lib/rate-limit');
    const limit = { burst: 2, perMinute: 60 }; // one token a second
    const mine = key('refill');

    await rateLimit([mine], limit);
    await rateLimit([mine], limit);
    await expect(rateLimit([mine], limit)).rejects.toThrow(/Too many attempts/);

    // rewind the clock on the row rather than sleep: same arithmetic, no wait
    await db.rateLimit.update({
      where: { key: mine },
      data: { updatedAt: new Date(Date.now() - 10_000) },
    });
    await expect(rateLimit([mine], limit)).resolves.toBeUndefined();
  });

  it('caps the debt a hammering client can earn', async () => {
    const { db } = await import('@/server/lib/db');
    const { rateLimit } = await import('@/server/lib/rate-limit');
    const limit = { burst: 1, perMinute: 60 };
    const mine = key('debt');

    await rateLimit([mine], limit);
    for (let i = 0; i < 25; i += 1) {
      await rateLimit([mine], limit).catch(() => undefined);
    }
    // floored at -1, so recovery is bounded no matter how hard it was hit
    const row = await db.rateLimit.findUniqueOrThrow({ where: { key: mine } });
    expect(row.tokens).toBeGreaterThanOrEqual(-1);
  });

  it('charges every key, so one empty limb still blocks the request', async () => {
    const { db } = await import('@/server/lib/db');
    const { rateLimit } = await import('@/server/lib/rate-limit');
    const limit = { burst: 1, perMinute: 1 };
    const ip = key('pair-ip');
    const account = key('pair-account');

    await rateLimit([ip], limit); // empty the IP limb on its own
    await expect(rateLimit([ip, account], limit)).rejects.toThrow(/Too many attempts/);

    // the account limb was charged too, not skipped once the IP limb failed
    const row = await db.rateLimit.findUniqueOrThrow({ where: { key: account } });
    expect(row.tokens).toBeLessThan(limit.burst);
  });

  it('writes updatedAt in the same UTC the rest of the app reads', async () => {
    const { db } = await import('@/server/lib/db');
    const { LIMITS, rateLimit } = await import('@/server/lib/rate-limit');
    const mine = key('clock');

    const before = Date.now();
    await rateLimit([mine], LIMITS.login);
    const row = await db.rateLimit.findUniqueOrThrow({ where: { key: mine } });

    // The row is written by raw SQL and read back through Prisma, which maps
    // DateTime to a naive `timestamp` holding UTC. If the SQL ever drifts to a
    // clock the session's TimeZone decides, this gap becomes hours — and both
    // the refill and the sweep quietly stop meaning anything.
    const skewMs = Math.abs(row.updatedAt.getTime() - before);
    expect(skewMs).toBeLessThan(60_000);
  });

  it('sweeps only buckets old enough to have refilled to full', async () => {
    const { db } = await import('@/server/lib/db');
    const { LIMITS, rateLimit, sweepRateLimits } = await import('@/server/lib/rate-limit');
    const fresh = key('sweep-fresh');
    const stale = key('sweep-stale');

    await rateLimit([fresh], LIMITS.login);
    await rateLimit([stale], LIMITS.login);
    await db.rateLimit.update({
      where: { key: stale },
      data: { updatedAt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
    });

    await sweepRateLimits();

    expect(await db.rateLimit.findUnique({ where: { key: stale } })).toBeNull();
    expect(await db.rateLimit.findUnique({ where: { key: fresh } })).not.toBeNull();
  });
});
