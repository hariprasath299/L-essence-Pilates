import { runCron } from '@/server/lib/cron';
import { extendTimetable } from '@/server/services/booking';

// Weekly cron (vercel.json): keep 12 weeks of future sessions generated.
// Idempotent — the [instructorId, startsAt] unique turns reruns into no-ops.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return runCron('timetable-extend', req, async () => ({ created: await extendTimetable() }));
}
