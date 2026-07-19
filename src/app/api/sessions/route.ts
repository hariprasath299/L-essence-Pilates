import { DateTime } from 'luxon';
import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { HttpError } from '@/server/lib/errors';
import { getCurrentUser } from '@/server/lib/session';
import { MEL } from '@/server/lib/time';
import { HORIZON_DAYS, listSessions } from '@/server/services/booking';

// GET /api/sessions?from&to — sessions with spots remaining and, when signed
// in, the caller's booking/waitlist state. Powers /timetable and the portal
// (Phase 7). `from`/`to` accept an ISO date (read as a whole Melbourne day)
// or datetime; the range is capped at the 12-week generation horizon.

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parseBound(value: string | null, name: string, end: boolean): Date {
  if (!value) throw new HttpError(400, `Give ${name} as an ISO date.`);
  let dt = DateTime.fromISO(value, { zone: MEL });
  if (!dt.isValid) throw new HttpError(400, `${name} is not a date we can read.`);
  if (DATE_ONLY.test(value)) dt = end ? dt.endOf('day') : dt.startOf('day');
  return dt.toUTC().toJSDate();
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const from = parseBound(url.searchParams.get('from'), 'from', false);
    const to = parseBound(url.searchParams.get('to'), 'to', true);
    if (to < from) throw new HttpError(400, 'The range runs backwards.');
    if (to.getTime() - from.getTime() > HORIZON_DAYS * 24 * 60 * 60 * 1000) {
      throw new HttpError(400, 'That range is longer than the timetable goes.');
    }

    const user = await getCurrentUser();
    const sessions = await listSessions(from, to, user?.id);
    return NextResponse.json({ sessions });
  } catch (error) {
    return jsonError(error);
  }
}
