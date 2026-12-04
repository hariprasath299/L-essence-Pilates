'use client';

import { DateTime } from 'luxon';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { SessionView } from '@/server/services/booking';

// Client half of /timetable: the prototype's day segmented control, class-type
// and instructor filters, and row rendering — over live sessions instead of
// its hardcoded week. Copy (empty state, availability, buttons) verbatim.
//
// The row's button does what the page's own sentence promises ("Book from the
// row — one tap, one credit"): signed in, it calls the booking or waitlist
// endpoint and re-reads the page; signed out, it goes to sign-in and comes
// straight back here.

const MEL = 'Australia/Melbourne';

const melDayKey = (iso: string) =>
  DateTime.fromISO(iso).setZone(MEL).toFormat('yyyy-LL-dd');
const melTime = (iso: string) => DateTime.fromISO(iso).setZone(MEL).toFormat('H:mm');

export function TimetableView({
  sessions,
  firstDay,
  now,
  signedIn,
  later,
}: {
  sessions: SessionView[];
  firstDay: string; // first Melbourne day on display, yyyy-LL-dd
  now: string; // the server's instant, so "already started" never disagrees with it
  signedIn: boolean;
  later: boolean; // showing the second week of the booking window
}) {
  const router = useRouter();
  const [day, setDay] = useState(firstDay);
  const [type, setType] = useState('');
  const [instructor, setInstructor] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const days = useMemo(() => {
    const first = DateTime.fromISO(firstDay, { zone: MEL });
    return Array.from({ length: 7 }, (_, i) => {
      const d = first.plus({ days: i });
      return { label: d.toFormat('ccc'), key: d.toFormat('yyyy-LL-dd') };
    });
  }, [firstDay]);

  async function act(session: SessionView, kind: 'bookings' | 'waitlist/join') {
    setBusyId(session.id);
    setError(null);
    try {
      const res = await fetch(`/api/${kind}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.id }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'That did not go through. Try again.');
      } else {
        router.refresh();
      }
    } catch {
      setError('Network trouble. Check your connection and try again.');
    }
    setBusyId(null);
  }

  const types = useMemo(
    () => [...new Set(sessions.map((s) => s.classType))].sort(),
    [sessions],
  );
  const instructors = useMemo(
    () => [...new Set(sessions.map((s) => s.instructor))].sort(),
    [sessions],
  );

  const started = Date.parse(now);
  const rows = sessions.filter(
    (s) =>
      Date.parse(s.startsAt) > started &&
      melDayKey(s.startsAt) === day &&
      (!type || s.classType === type) &&
      (!instructor || s.instructor === instructor),
  );
  const dayLabel = days.find((d) => d.key === day)?.label ?? days[0].label;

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
        {error && (
          <p className="empty" role="alert">
            {error}{' '}
            {error.includes('no credits') && <Link href="/pricing">See what credits cost.</Link>}
          </p>
        )}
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
                  {s.mine?.bookingStatus === 'booked' ? (
                    <button type="button" className="btn btn-secondary" disabled>
                      Booked
                    </button>
                  ) : s.mine?.waitlistPosition != null ? (
                    <button type="button" className="btn btn-secondary" disabled>
                      Waitlist #{s.mine.waitlistPosition}
                    </button>
                  ) : !signedIn ? (
                    <Link
                      className={s.spotsLeft === 0 ? 'btn btn-secondary' : 'btn btn-primary'}
                      href={`/login?next=${encodeURIComponent(later ? '/timetable?week=2' : '/timetable')}`}
                      style={{ textDecoration: 'none' }}
                    >
                      {s.spotsLeft === 0 ? 'Join waitlist' : 'Book'}
                    </Link>
                  ) : s.spotsLeft === 0 ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busyId === s.id}
                      onClick={() => act(s, 'waitlist/join')}
                    >
                      {busyId === s.id ? 'Joining…' : 'Join waitlist'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === s.id}
                      onClick={() => act(s, 'bookings')}
                    >
                      {busyId === s.id ? 'Booking…' : 'Book'}
                    </button>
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
        <p className="empty">
          {later ? (
            <Link href="/timetable">Back to the next seven days</Link>
          ) : (
            <Link href="/timetable?week=2">The seven days after these</Link>
          )}
        </p>
      </section>
    </>
  );
}
