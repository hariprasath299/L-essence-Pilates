import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { MEL, formatClassTime, melbourneDayKey, toMelbourne } from '@/server/lib/time';

// Melbourne springs forward Sun 4 Oct 2026: 02:00 AEST (+10:00) → 03:00 AEDT
// (+11:00). Opening day is Mon 5 Oct — the day after the change.
const utc = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' });

describe('toMelbourne', () => {
  it('converts into the studio timezone', () => {
    const dt = toMelbourne(utc('2026-07-18T02:00:00Z'));
    expect(dt.zoneName).toBe(MEL);
    expect(dt.toISO()).toBe('2026-07-18T12:00:00.000+10:00');
  });

  it('accepts JS Dates without losing the instant', () => {
    const dt = toMelbourne(new Date('2026-10-03T16:00:00Z'));
    expect(dt.toISO()).toBe('2026-10-04T03:00:00.000+11:00');
  });

  it('uses +10:00 before the 4 Oct 2026 changeover and +11:00 after', () => {
    expect(toMelbourne(utc('2026-10-03T15:59:59Z')).offset).toBe(600);
    expect(toMelbourne(utc('2026-10-03T16:00:00Z')).offset).toBe(660);
  });

  it('maps the skipped hour forward (02:30 local does not exist on 4 Oct)', () => {
    const dt = DateTime.fromISO('2026-10-04T02:30:00', { zone: MEL });
    expect(dt.isValid).toBe(true);
    expect(dt.hour).toBe(3);
  });
});

describe('melbourneDayKey', () => {
  it('starts 4 Oct at midnight AEST (+10:00)', () => {
    expect(melbourneDayKey(utc('2026-10-03T13:59:59Z'))).toBe('2026-10-03');
    expect(melbourneDayKey(utc('2026-10-03T14:00:00Z'))).toBe('2026-10-04');
  });

  it('keeps the same day key on both sides of the skipped hour', () => {
    expect(melbourneDayKey(utc('2026-10-03T15:59:59Z'))).toBe('2026-10-04');
    expect(melbourneDayKey(utc('2026-10-03T16:00:00Z'))).toBe('2026-10-04');
  });

  it('starts opening day (Mon 5 Oct) at midnight AEDT (+11:00)', () => {
    expect(melbourneDayKey(utc('2026-10-04T12:59:59Z'))).toBe('2026-10-04');
    expect(melbourneDayKey(utc('2026-10-04T13:00:00Z'))).toBe('2026-10-05');
  });

  it('accepts JS Dates', () => {
    expect(melbourneDayKey(new Date('2026-10-03T16:00:00Z'))).toBe('2026-10-04');
  });
});

describe('formatClassTime', () => {
  it('prints the opening 6:00 class from its UTC instant', () => {
    // Mon 5 Oct 2026 06:00 AEDT = Sun 4 Oct 19:00 UTC
    expect(formatClassTime(utc('2026-10-04T19:00:00Z'))).toBe('6:00');
  });

  it('prints afternoon times in 24-hour form, as the timetable does', () => {
    // Mon 5 Oct 2026 17:30 AEDT = 06:30 UTC
    expect(formatClassTime(utc('2026-10-05T06:30:00Z'))).toBe('17:30');
    expect(formatClassTime(utc('2026-10-05T01:15:00Z'))).toBe('12:15');
  });
});
