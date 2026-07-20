'use client';

import { DateTime } from 'luxon';
import { useState } from 'react';
import type { RosterSession } from '@/server/services/staff';

// Client half of the instructor view. Two rules shape it:
//   · attendance is one tap and cycles present ⇄ no-show (the endpoint has no
//     "unmarked" state to return to, so the first tap commits);
//   · a health note shows as a flag only. The text arrives from the audited
//     endpoint, one member at a time, and is never in the page payload.

const MEL = 'Australia/Melbourne';
const hhmm = (iso: string) => DateTime.fromISO(iso).setZone(MEL).toFormat('H:mm');
const weekday = (iso: string) => DateTime.fromISO(iso).setZone(MEL).toFormat('ccc');

type Mark = 'attended' | 'no_show' | null;

export function InstructorView({
  today,
  week,
  heading,
}: {
  today: RosterSession[];
  week: RosterSession[];
  heading: string;
}) {
  const [currentId, setCurrentId] = useState(today[0]?.id ?? '');
  const [marks, setMarks] = useState<Record<string, Mark>>(() =>
    Object.fromEntries(
      today.flatMap((s) =>
        s.roster.map((m) => [
          `${s.id}:${m.userId}`,
          m.status === 'attended' ? 'attended' : m.status === 'no_show' ? 'no_show' : null,
        ]),
      ),
    ),
  );
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const current = today.find((s) => s.id === currentId) ?? today[0];

  async function cycle(sessionId: string, userId: string) {
    const key = `${sessionId}:${userId}`;
    const next: Mark = marks[key] === 'attended' ? 'no_show' : 'attended';
    const previous = marks[key];
    setMarks((m) => ({ ...m, [key]: next }));
    setError(null);
    const res = await fetch(`/api/sessions/${sessionId}/attendance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId, status: next }),
    });
    if (!res.ok) {
      setMarks((m) => ({ ...m, [key]: previous }));
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? 'That did not save. Try again.');
    }
  }

  async function reveal(sessionId: string, userId: string) {
    setError(null);
    const res = await fetch(`/api/sessions/${sessionId}/health-note`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
    if (!res.ok || !data.text) {
      setError(data.error ?? 'That note could not be opened.');
      return;
    }
    setNotes((n) => ({ ...n, [`${sessionId}:${userId}`]: data.text as string }));
  }

  const marksFor = (s: RosterSession, want: Mark) =>
    s.roster.filter((m) => marks[`${s.id}:${m.userId}`] === want).length;

  // "My week": one row per day, classes joined, total booked
  const byDay = week.reduce<Record<string, RosterSession[]>>((acc, s) => {
    const key = weekday(s.startsAt);
    (acc[key] ??= []).push(s);
    return acc;
  }, {});

  return (
    <div className="phone">
      <span className="kicker">{heading}</span>
      {current ? (
        <>
          <h1>
            {hhmm(current.startsAt)} {current.classType}
          </h1>
          <p className="meta">{current.roster.length} booked</p>

          {today.length > 1 && (
            <div className="sess-nav seg" role="radiogroup" aria-label="Your classes today">
              {today.map((s) => (
                <label key={s.id} className="seg-opt">
                  <input
                    type="radio"
                    name="session"
                    value={s.id}
                    checked={s.id === current.id}
                    onChange={() => setCurrentId(s.id)}
                  />
                  {hhmm(s.startsAt)}
                </label>
              ))}
            </div>
          )}

          <p className="counts">
            {marksFor(current, 'attended')} present · {marksFor(current, 'no_show')} no-show ·{' '}
            {current.roster.length - marksFor(current, 'attended') - marksFor(current, 'no_show')}{' '}
            unmarked
          </p>
          {error && (
            <p className="flag" role="alert">
              {error}
            </p>
          )}

          <div className="roster">
            {current.roster.map((m) => {
              const key = `${current.id}:${m.userId}`;
              const mark = marks[key];
              const note = notes[key];
              return (
                <div className="row" key={m.userId}>
                  <div className="who">
                    <p className="name">{m.name}</p>
                    {note ? (
                      <span className="flag">⚑ {note}</span>
                    ) : m.hasNote ? (
                      <button
                        type="button"
                        className="reveal"
                        onClick={() => reveal(current.id, m.userId)}
                      >
                        ⚑ Health note — show
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className={
                      mark === 'attended'
                        ? 'btn att present'
                        : mark === 'no_show'
                          ? 'btn att noshow'
                          : 'btn btn-secondary att'
                    }
                    onClick={() => cycle(current.id, m.userId)}
                  >
                    {mark === 'attended' ? 'Present ✓' : mark === 'no_show' ? 'No-show' : 'Mark'}
                  </button>
                </div>
              );
            })}
          </div>
          {current.roster.length === 0 && <p className="meta">Nobody booked in yet.</p>}
        </>
      ) : (
        <>
          <h1>Nothing on today</h1>
          <p className="meta">No classes on your list today.</p>
        </>
      )}

      {week.length > 0 && (
        <div className="week">
          <span className="kicker">My week</span>
          {Object.entries(byDay).map(([day, list]) => (
            <div className="wk-row" key={day}>
              <span className="d">{day}</span>
              <span>
                {list.map((s) => `${hhmm(s.startsAt)} ${s.classType}`).join(' · ')}
              </span>
              <span>{list.reduce((sum, s) => sum + s.roster.length, 0)} booked</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
