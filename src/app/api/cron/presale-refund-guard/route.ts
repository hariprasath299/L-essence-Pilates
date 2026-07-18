import { NextResponse } from 'next/server';
import { expireStaleClaims, runRefundGuard } from '@/server/services/presale';

// Daily cron (vercel.json: 0 21 UTC ≈ 08:00 Melbourne). Auth is the bearer
// CRON_SECRET — Vercel Cron sends it, nothing else knows it.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const expired = await expireStaleClaims();
    const guard = await runRefundGuard();
    return NextResponse.json({ ok: true, expiredStaleClaims: expired, ...guard });
  } catch (error) {
    console.error('presale refund guard cron failed', error);
    return NextResponse.json({ error: 'Cron run failed.' }, { status: 500 });
  }
}
