import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';
import './(marketing)/marketing.css';

// PHASE-8 task 4. On-system 404 — the nav stays, so a wrong URL leaves you
// somewhere you can navigate out of rather than on a dead page. New copy,
// on-voice: plain, no apology theatre.

export const metadata: Metadata = {
  title: "Page not found — L'Essence Pilates",
  description: 'That page is not here. The timetable and the pricing are one link away.',
};

export default function NotFound() {
  return (
    <div className="pg-faq">
      <SiteNav />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">404</span>
          <h1>This page isn&rsquo;t here</h1>
          <p className="sub">
            It may have moved, or it may never have existed. Either way, the timetable and the
            pricing are one link away.
          </p>
        </header>
        <hr className="rule" />
        <p style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
          <Link className="btn btn-primary" href="/">
            Back to the start
          </Link>
          <Link className="btn btn-secondary" href="/timetable">
            See the timetable
          </Link>
        </p>
      </div>
    </div>
  );
}
