'use client';

import { DateTime } from 'luxon';
import { useState } from 'react';
import type { RosterSession } from '@/server/services/staff';

// Client half of the front desk: pick a class on the left, take check-ins on
// the right. Check-in is optimistic — the row flips on tap and only reverts if
// the server refuses, because the desk is busiest exactly when the queue is.

const MEL = 'Australia/Melbourne';
const hhmm = (iso: string) => DateTime.fromISO(iso).setZone(MEL).toFormat('H:mm');

export function DeskView({ sessions, today }: { sessions: RosterSession[]; today: string }) {
  const [currentId, setCurrentId] = useState(sessions[0]?.id ?? '');
  // userId → in, held per session so switching classes keeps what was tapped
  const [checked, setChecked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      sessions.flatMap((s) =>
        s.roster.map((m) => [`${s.id}:${m.userId}`, m.status === 'attended']),
      ),
    ),
  );
  const [error, setError] = useState<string | null>(null);

  const current = sessions.find((s) => s.id === currentId) ?? sessions[0];

  async function checkIn(sessionId: string, userId: string) {
    const key = `${sessionId}:${userId}`;
    setChecked((c) => ({ ...c, [key]: true }));
    setError(null);
    const res = await fetch(`/api/sessions/${sessionId}/attendance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId, status: 'attended' }),
    });
    if (!res.ok) {
      setChecked((c) => ({ ...c, [key]: false }));
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? 'That check-in did not save. Try again.');
    }
  }

  const done = current ? current.roster.filter((m) => checked[`${current.id}:${m.userId}`]).length : 0;

  return (
    <div className="app">
      <aside className="side">
        <p className="brand">L&rsquo;Essence · Desk</p>
        <span className="kicker">Today · {today}</span>
        <div>
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              className="sess"
              aria-current={s.id === current?.id ? 'true' : undefined}
              onClick={() => setCurrentId(s.id)}
            >
              {hhmm(s.startsAt)} {s.classType}
              <span className="who">
                {s.instructor} · {s.roster.length} booked
              </span>
            </button>
          ))}
        </div>
        {sessions.length === 0 && <p className="sync">No classes today.</p>}
      </aside>

      <main className="main">
        {current ? (
          <>
            <span className="kicker">Current session</span>
            <h1>
              {hhmm(current.startsAt)} {current.classType} — {current.instructor}
            </h1>
            <p className="meta">{current.roster.length} booked</p>
            <div className="counts">
              <span>{done} checked in</span>
              <span>{current.roster.length - done} expected</span>
            </div>
            {error && (
              <p className="meta" role="alert">
                {error}
              </p>
            )}
            <div className="roster">
              {current.roster.map((m) => {
                const isIn = checked[`${current.id}:${m.userId}`];
                return (
                  <div className="row" key={m.userId}>
                    <span className="name">{m.name}</span>
                    <button
                      type="button"
                      className={isIn ? 'btn checkin done' : 'btn btn-primary checkin'}
                      disabled={isIn}
                      onClick={() => checkIn(current.id, m.userId)}
                    >
                      {isIn ? 'Checked in ✓' : 'Check in'}
                    </button>
                  </div>
                );
              })}
            </div>
            {current.roster.length === 0 && <p className="meta">Nobody booked in yet.</p>}
          </>
        ) : (
          <>
            <span className="kicker">Current session</span>
            <h1>Nothing on today</h1>
            <p className="meta">The timetable picks up again tomorrow.</p>
          </>
        )}
      </main>
    </div>
  );
}
