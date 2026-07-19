import { NextResponse } from 'next/server';
import { db } from '@/server/lib/db';
import { expireCredits } from '@/server/services/credits';

// Daily cron (vercel.json: 0 14 UTC ≈ midnight–1am Melbourne). Zeroes every
// grant past its expiry, one ledgered −remaining row per grant. Runs one
// transaction per affected user so a single bad row can't wedge the sweep.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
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
        console.error(`credit expiry: user ${userId} failed, next run retries`, error);
      }
    }
    return NextResponse.json({ ok: true, users: stale.length, expired, failed });
  } catch (error) {
    console.error('credit expiry cron failed', error);
    return NextResponse.json({ error: 'Cron run failed.' }, { status: 500 });
  }
}
