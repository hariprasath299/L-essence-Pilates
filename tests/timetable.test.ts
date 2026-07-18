import { describe, expect, it } from 'vitest';
import { formatClassTime, melbourneDayKey } from '@/server/lib/time';
import { generateSessions } from '@/server/services/timetable';

// Opening week: Mon 5 Oct 2026 (the day after Melbourne's DST changeover).
const openingWeek = () => generateSessions('2026-10-05', 7);

const label = (s: { startsAt: Date; classType: string; instructor: string }) =>
  `${formatClassTime(s.startsAt)} ${s.classType} ${s.instructor}`;

describe('generateSessions', () => {
  it('emits exactly 34 sessions in the opening week', () => {
    expect(openingWeek()).toHaveLength(34);
  });

  it('puts 6 classes on each weekday and 2 on each weekend day', () => {
    const perDay = new Map<string, number>();
    for (const s of openingWeek()) {
      const key = melbourneDayKey(s.startsAt);
      perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
    expect(perDay.get('2026-10-05')).toBe(6); // Mon
    expect(perDay.get('2026-10-06')).toBe(6);
    expect(perDay.get('2026-10-07')).toBe(6);
    expect(perDay.get('2026-10-08')).toBe(6);
    expect(perDay.get('2026-10-09')).toBe(6); // Fri
    expect(perDay.get('2026-10-10')).toBe(2); // Sat
    expect(perDay.get('2026-10-11')).toBe(2); // Sun
  });

  it('matches the MASTER-PROMPT weekday slots, in order', () => {
    const monday = openingWeek().filter((s) => melbourneDayKey(s.startsAt) === '2026-10-05');
    expect(monday.map(label)).toEqual([
      '6:00 Reformer Claire Duval',
      '7:00 Reformer Claire Duval',
      '9:30 Foundation Claire Duval',
      '12:15 Reformer Mia Okafor',
      '17:30 Strength Mia Okafor',
      '18:30 Reformer Tom Reyes',
    ]);
  });

  it('matches the weekend slots', () => {
    const saturday = openingWeek().filter((s) => melbourneDayKey(s.startsAt) === '2026-10-10');
    expect(saturday.map(label)).toEqual([
      '7:00 Reformer Tom Reyes',
      '8:00 Foundation Claire Duval',
    ]);
  });

  it('converts 06:00 Melbourne to the correct UTC instant on both sides of DST', () => {
    // Fri 2 Oct 2026 06:00 AEST (+10:00)
    const friday = generateSessions('2026-10-02', 1);
    expect(friday[0]!.startsAt.toISOString()).toBe('2026-10-01T20:00:00.000Z');
    expect(formatClassTime(friday[0]!.startsAt)).toBe('6:00');

    // Mon 5 Oct 2026 06:00 AEDT (+11:00) — the day after the changeover
    const monday = generateSessions('2026-10-05', 1);
    expect(monday[0]!.startsAt.toISOString()).toBe('2026-10-04T19:00:00.000Z');
    expect(formatClassTime(monday[0]!.startsAt)).toBe('6:00');
  });

  it('emits 408 sessions over the seeded 12 weeks, all capacity 12 and 50 min', () => {
    const sessions = generateSessions('2026-10-05', 12 * 7);
    expect(sessions).toHaveLength(408); // 5×6 + 2×2 = 34 per week × 12
    expect(sessions.every((s) => s.capacity === 12 && s.durationMin === 50)).toBe(true);
  });

  it('is deterministic', () => {
    expect(generateSessions('2026-10-05', 14)).toEqual(generateSessions('2026-10-05', 14));
  });

  it('rejects invalid input', () => {
    expect(() => generateSessions('not-a-day', 7)).toThrow('Invalid Melbourne day key');
    expect(() => generateSessions('2026-10-05', 0)).toThrow('positive integer');
  });
});
