'use client';

import { DateTime } from 'luxon';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { SessionView } from '@/server/services/booking';

// Client half of /timetable: the prototype's day segmented control, class-type
// and instructor filters, and row rendering — over live sessions instead of
// its hardcoded week. Copy (empty state, availability, buttons) verbatim.

const MEL = 'Australia/Melbourne';
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const melDayKey = (iso: string) =>
  DateTime.fromISO(iso).setZone(MEL).toFormat('yyyy-LL-dd');
const melTime = (iso: string) => DateTime.fromISO(iso).setZone(MEL).toFormat('H:mm');

export function TimetableView({
  sessions,
  weekStart,
  defaultDay,
}: {
  sessions: SessionView[];
  weekStart: string; // Melbourne Monday, yyyy-LL-dd
  defaultDay: string;
}) {
  const [day, setDay] = useState(defaultDay);
  const [type, setType] = useState('');
  const [instructor, setInstructor] = useState('');

  const days = useMemo(() => {
    const monday = DateTime.fromISO(weekStart, { zone: MEL });
    return DAY_LABELS.map((label, i) => ({
      label,
      key: monday.plus({ days: i }).toFormat('yyyy-LL-dd'),
    }));
  }, [weekStart]);

  const types = useMemo(
    () => [...new Set(sessions.map((s) => s.classType))].sort(),
    [sessions],
  );
  const instructors = useMemo(
    () => [...new Set(sessions.map((s) => s.instructor))].sort(),
    [sessions],
  );

  const rows = sessions.filter(
    (s) =>
      melDayKey(s.startsAt) === day &&
      (!type || s.classType === type) &&
      (!instructor || s.instructor === instructor),
  );
  const dayLabel = days.find((d) => d.key === day)?.label ?? DAY_LABELS[0];

  return (
    <>
      <section className="filters" aria-label="Filter the timetable">
        <div className="seg" role="radiogroup" aria-label="Day">
          {days.map(({ label, key }) => (
            <label key={key} className="seg-opt">
              <input
                type="radio"
                name="day"
                value={key}
                checked={day === key}
                onChange={() => setDay(key)}
              />
              {label}
            </label>
          ))}
        </div>
        <select
          className="input"
          aria-label="Class type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All classes</option>
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          className="input"
          aria-label="Instructor"
          value={instructor}
          onChange={(e) => setInstructor(e.target.value)}
        >
          <option value="">All instructors</option>
          {instructors.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
        <span className="count">
          {rows.length} classes · {dayLabel}
        </span>
      </section>
      <hr className="rule" />
      <section className="sched" aria-live="polite">
        <table className="table">
          <thead>
            <tr>
              <th className="t-time" scope="col">
                Time
              </th>
              <th scope="col">Class</th>
              <th className="t-instr" scope="col">
                Instructor
              </th>
              <th className="t-avail" scope="col">
                Availability
              </th>
              {/* the action column has no visible heading; screen readers still
                  need one to announce the cell it sits in */}
              <th className="t-book" scope="col">
                <span className="visually-hidden">Book</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td className="t-time">{melTime(s.startsAt)}</td>
                <td className="t-class">{s.classType}</td>
                <td className="t-instr">{s.instructor}</td>
                <td className="t-avail">
                  {s.spotsLeft === 0 ? (
                    <span className="wait">Waitlist</span>
                  ) : (
                    <span className={s.spotsLeft <= 2 ? 'low' : undefined}>
                      {s.spotsLeft}
                      {s.spotsLeft === 1 ? ' spot' : ' spots'}
                    </span>
                  )}
                </td>
                <td className="t-book">
                  {s.spotsLeft === 0 ? (
                    <Link
                      className="btn btn-secondary"
                      href="/portal?go=book"
                      style={{ textDecoration: 'none' }}
                    >
                      Join waitlist
                    </Link>
                  ) : (
                    <Link
                      className="btn btn-primary"
                      href="/portal?go=book"
                      style={{ textDecoration: 'none' }}
                    >
                      Book
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="empty">
            Nothing matches those filters today. Try another day — Reformer runs every day of the
            week.
          </p>
        )}
      </section>
    </>
  );
}
