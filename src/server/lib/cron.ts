import { NextResponse } from 'next/server';
import { logEvent } from './log';

// One shape for every /api/cron/* handler (PHASE-8 task 4). The bearer check
// was copied into three routes; copies drift, and the one that drifts is the
// one that stops being checked. Each run returns a JSON summary and leaves a
// structured line behind saying what it did.
//
// Vercel Cron sends `Authorization: Bearer $CRON_SECRET` itself. An unset
// secret fails closed — a deploy that forgot the env var must not expose the
// jobs to the open internet.

export async function runCron(
  job: string,
  req: Request,
  work: () => Promise<Record<string, unknown>>,
): Promise<NextResponse> {
  const started = Date.now();
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    logEvent('cron', { job, outcome: 'unauthorized' });
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const summary = await work();
    logEvent('cron', { job, outcome: 'ok', ms: Date.now() - started, ...summary });
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    logEvent('cron', { job, outcome: 'failed', ms: Date.now() - started, error: String(error) });
    console.error(`cron ${job} failed`, error);
    return NextResponse.json({ error: 'Cron run failed.' }, { status: 500 });
  }
}
