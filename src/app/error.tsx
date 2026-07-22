'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { SiteNav } from '@/components/site-nav';
import './(marketing)/marketing.css';

// PHASE-8 task 4. On-system 500. Next requires this boundary to be a client
// component, hence no metadata export. The digest is the only thing worth
// showing a member: it is what lets us find their failure in the logs, and it
// carries none of the detail the error itself might.

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="pg-faq">
      <SiteNav />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">500</span>
          <h1>Something broke on our end</h1>
          <p className="sub">
            Not something you did. It has been logged. Try again in a moment — if it keeps
            happening, or if you were part-way through paying for something, email{' '}
            <a
              href="mailto:hello@lessence.com.au"
              style={{ color: 'inherit', textDecorationColor: 'var(--color-accent)' }}
            >
              hello@lessence.com.au
            </a>{' '}
            and a person will sort it out.
          </p>
        </header>
        <hr className="rule" />
        <p style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" type="button" onClick={reset}>
            Try again
          </button>
          <Link className="btn btn-secondary" href="/">
            Back to the start
          </Link>
        </p>
        {error.digest ? (
          <p className="sub" style={{ marginTop: 'var(--space-4)' }}>
            Reference: <span style={{ fontVariantNumeric: 'tabular-nums' }}>{error.digest}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
