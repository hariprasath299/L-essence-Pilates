'use client';

import { useEffect, useState } from 'react';

export type PresaleStatusView = { confirmed: number; remaining: number; soldOut: boolean };

const POLL_MS = 15_000;

// The live counter + progress meter from the prototype masthead, fed by
// GET /api/presale/status every ~15s.
export function LiveCounter({ initial }: { initial: PresaleStatusView }) {
  const [status, setStatus] = useState(initial);

  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch('/api/presale/status');
        if (res.ok) setStatus((await res.json()) as PresaleStatusView);
      } catch {
        // transient network failure — the next tick tries again
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <div className="count-line">
        <span className="count-num">{status.remaining}</span>
        <span className="of">of 100 remaining</span>
      </div>
      <div
        className="meter"
        role="img"
        aria-label={`${status.confirmed} of 100 founding memberships sold`}
      >
        <i style={{ width: `${status.confirmed}%` }} />
      </div>
    </>
  );
}
