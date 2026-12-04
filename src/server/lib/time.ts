import { DateTime } from 'luxon';

/** The studio's timezone. Store UTC everywhere; render and compute "local" here. */
export const MEL = 'Australia/Melbourne';

export type DateInput = Date | DateTime;

function toDateTime(dt: DateInput): DateTime {
  return dt instanceof DateTime ? dt : DateTime.fromJSDate(dt);
}

/** Opening day: Mon 5 Oct 2026, midnight Melbourne. */
export function openingDayUtc(): Date {
  return DateTime.fromISO('2026-10-05T00:00:00', { zone: MEL }).toUTC().toJSDate();
}

/** The same instant, expressed in Melbourne. */
export function toMelbourne(dt: DateInput): DateTime {
  return toDateTime(dt).setZone(MEL);
}

/**
 * Calendar-day key in Melbourne, e.g. '2026-10-05' — the unit for
 * one-booking-per-day and any other "which day is this" question.
 */
export function melbourneDayKey(dt: DateInput): string {
  return toMelbourne(dt).toFormat('yyyy-LL-dd');
}

/** Class start time as the timetable prints it — '6:00', '12:15', '17:30'. */
export function formatClassTime(dt: DateInput): string {
  return toMelbourne(dt).toFormat('H:mm');
}
