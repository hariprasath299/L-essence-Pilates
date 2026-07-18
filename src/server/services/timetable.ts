import { DateTime } from 'luxon';
import { MEL } from '../lib/time';

// The recurring weekly timetable, MASTER-PROMPT §3: 34 classes/week.
// Slots are defined in Melbourne local wall-clock time and converted to UTC
// instants per calendar day, so DST transitions (Sun 4 Oct 2026) are handled
// by Luxon, never by date-string math.

export type SlotClassType = 'Reformer' | 'Foundation' | 'Strength';
export type SlotInstructor = 'Claire Duval' | 'Mia Okafor' | 'Tom Reyes';

export type TimetableSlot = {
  hour: number;
  minute: number;
  classType: SlotClassType;
  instructor: SlotInstructor;
};

export type GeneratedSession = {
  classType: SlotClassType;
  instructor: SlotInstructor;
  startsAt: Date; // UTC instant
  durationMin: number;
  capacity: number;
};

export const CLASS_CAPACITY = 12;
export const CLASS_DURATION_MIN = 50; // assumption — PROJECT-STATE open question 2

export const WEEKDAY_SLOTS: readonly TimetableSlot[] = [
  { hour: 6, minute: 0, classType: 'Reformer', instructor: 'Claire Duval' },
  { hour: 7, minute: 0, classType: 'Reformer', instructor: 'Claire Duval' },
  { hour: 9, minute: 30, classType: 'Foundation', instructor: 'Claire Duval' },
  { hour: 12, minute: 15, classType: 'Reformer', instructor: 'Mia Okafor' },
  { hour: 17, minute: 30, classType: 'Strength', instructor: 'Mia Okafor' },
  { hour: 18, minute: 30, classType: 'Reformer', instructor: 'Tom Reyes' },
];

export const WEEKEND_SLOTS: readonly TimetableSlot[] = [
  { hour: 7, minute: 0, classType: 'Reformer', instructor: 'Tom Reyes' },
  { hour: 8, minute: 0, classType: 'Foundation', instructor: 'Claire Duval' },
];

/**
 * Emit every ClassSession for `days` consecutive Melbourne calendar days
 * starting at `fromDayKey` (e.g. '2026-10-05'). Deterministic: same input,
 * same output.
 */
export function generateSessions(fromDayKey: string, days: number): GeneratedSession[] {
  const first = DateTime.fromISO(fromDayKey, { zone: MEL }).startOf('day');
  if (!first.isValid) {
    throw new Error(`Invalid Melbourne day key: ${fromDayKey}`);
  }
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(`days must be a positive integer, got ${days}`);
  }

  const sessions: GeneratedSession[] = [];
  for (let i = 0; i < days; i++) {
    const day = first.plus({ days: i });
    const slots = day.weekday <= 5 ? WEEKDAY_SLOTS : WEEKEND_SLOTS;
    for (const slot of slots) {
      const local = day.set({ hour: slot.hour, minute: slot.minute });
      sessions.push({
        classType: slot.classType,
        instructor: slot.instructor,
        startsAt: local.toUTC().toJSDate(),
        durationMin: CLASS_DURATION_MIN,
        capacity: CLASS_CAPACITY,
      });
    }
  }
  return sessions;
}
