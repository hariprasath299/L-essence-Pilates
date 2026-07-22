import { runCron } from '@/server/lib/cron';
import { expireStaleClaims, runRefundGuard } from '@/server/services/presale';

// Daily cron (vercel.json: 0 21 UTC ≈ 08:00 Melbourne). Auth is the bearer
// CRON_SECRET — Vercel Cron sends it, nothing else knows it.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return runCron('presale-refund-guard', req, async () => {
    const expiredStaleClaims = await expireStaleClaims();
    return { expiredStaleClaims, ...(await runRefundGuard()) };
  });
}
