import { NextResponse } from 'next/server';
import { extendTimetable } from '@/server/services/booking';

// Weekly cron (vercel.json): keep 12 weeks of future sessions generated.
// Idempotent — the [instructorId, startsAt] unique turns reruns into no-ops.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const created = await extendTimetable();
    return NextResponse.json({ ok: true, created });
  } catch (error) {
    console.error('timetable extend cron failed', error);
    return NextResponse.json({ error: 'Cron run failed.' }, { status: 500 });
  }
}
