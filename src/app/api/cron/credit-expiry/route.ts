import { runCron } from '@/server/lib/cron';
import { db } from '@/server/lib/db';
import { logEvent } from '@/server/lib/log';
import { sweepRateLimits } from '@/server/lib/rate-limit';
import { expireCredits } from '@/server/services/credits';

// Daily cron (vercel.json: 0 14 UTC ≈ midnight–1am Melbourne). Zeroes every
// grant past its expiry, one ledgered −remaining row per grant. Runs one
// transaction per affected user so a single bad row can't wedge the sweep.
// Also collects spent rate-limit buckets (Phase 8) — a housekeeping errand
// small enough not to be worth its own cron entry.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return runCron('credit-expiry', req, async () => {
    const stale = await db.creditGrant.findMany({
      where: { expiresAt: { lte: new Date() }, remaining: { gt: 0 } },
      select: { userId: true },
      distinct: ['userId'],
    });

    let expired = 0;
    let failed = 0;
    for (const { userId } of stale) {
      try {
        expired += await db.$transaction((tx) => expireCredits(tx, userId));
      } catch (error) {
        failed++;
        // one user's bad row must not wedge the sweep; the next run retries
        logEvent('cron', { job: 'credit-expiry', outcome: 'user-failed', userId });
        console.error(`credit expiry: user ${userId} failed, next run retries`, error);
      }
    }

    return { users: stale.length, expired, failed, bucketsSwept: await sweepRateLimits() };
  });
}
