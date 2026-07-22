import { db } from './db';
import { HttpError } from './errors';

// Durable rate limiting (PHASE-8 task 2), replacing Phase 3's per-instance
// Map — that one reset on every cold start and was never shared between
// serverless instances, so in production it blunted almost nothing. This is a
// token bucket in Postgres: one row per key, refilled continuously up to
// `burst`, one token per attempt. No new infrastructure; the database we
// already have is the shared state.
//
// Every guarded endpoint is limited per-IP *and* per-account. An IP limit
// alone lets a botnet spread a credential-stuffing run across addresses; an
// account limit alone lets one address walk the whole user table.

export type Limit = { burst: number; perMinute: number };

export const LIMITS = {
  // unchanged from Phase 3's 10/min, now actually enforced across instances
  login: { burst: 10, perMinute: 10 },
  // reset mails cost money and land in someone else's inbox — tighter
  passwordReset: { burst: 5, perMinute: 3 },
  // money paths: room for a fumbled checkout, not for minting PaymentIntents
  // in bulk
  purchase: { burst: 10, perMinute: 10 },
  presale: { burst: 10, perMinute: 10 },
} satisfies Record<string, Limit>;

/**
 * Refill, then spend one token, in a single atomic upsert. The bucket floors
 * at -1 so a client that keeps hammering pays for its rejected attempts but
 * can never dig itself into an unbounded lockout.
 */
async function consume(key: string, limit: Limit): Promise<boolean> {
  const perSecond = limit.perMinute / 60;
  // `now() at time zone 'UTC'` rather than bare `now()`: Prisma maps DateTime
  // to `timestamp` *without* time zone and writes UTC into it, so the column
  // is naive-UTC. Bare now() would be coerced using whatever the session's
  // TimeZone happens to be — correct today (GMT), silently wrong the day that
  // default changes, and wrong in a way that reads as "the limit stopped
  // working". Pinning it makes both writers agree by construction.
  const rows = await db.$queryRaw<{ allowed: boolean }[]>`
    INSERT INTO "RateLimit" ("key", tokens, "updatedAt")
    VALUES (${key}, ${limit.burst - 1}::double precision, now() at time zone 'UTC')
    ON CONFLICT ("key") DO UPDATE SET
      tokens = GREATEST(
        LEAST(
          ${limit.burst}::double precision,
          "RateLimit".tokens
            + EXTRACT(
                EPOCH FROM ((now() at time zone 'UTC') - "RateLimit"."updatedAt")
              ) * ${perSecond}::double precision
        ) - 1,
        -1
      ),
      "updatedAt" = now() at time zone 'UTC'
    RETURNING tokens >= 0 AS allowed
  `;
  return rows[0]?.allowed ?? true;
}

/**
 * Spend one token against every key. All keys are charged even when one is
 * already empty, so a caller cannot probe which limb of the limit bit.
 */
export async function rateLimit(keys: string[], limit: Limit): Promise<void> {
  const results = await Promise.all(keys.map((key) => consume(key, limit)));
  if (results.some((allowed) => !allowed)) {
    throw new HttpError(429, 'Too many attempts. Wait a minute and try again.');
  }
}

/**
 * Drop buckets left untouched long enough to have refilled to full — an absent
 * row and a full bucket mean the same thing. Called by the daily cron; the
 * window is far longer than any bucket's refill time.
 */
export async function sweepRateLimits(): Promise<number> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const { count } = await db.rateLimit.deleteMany({ where: { updatedAt: { lt: cutoff } } });
  return count;
}

