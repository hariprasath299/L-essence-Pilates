import Link from 'next/link';
import { SiteNav, type NavKey } from './site-nav';

// Phase 4 placeholder for pages the phase file defers to Phase 7 — labelled
// "opening 5 October" per the phase spec; the strings are new (no prototype
// port yet), kept on-voice.
export function StubPage({ title, current }: { title: string; current?: NavKey }) {
  return (
    <div className="pg-stub">
      <SiteNav current={current} />
      <div className="wrap">
        <main>
          <header className="page-head">
            <span className="kicker">Opening 5 October</span>
            <h1>{title}</h1>
            <p className="sub">
              This page arrives with the studio. Until then, the founding membership is the one
              thing worth your attention — 100 places at $42 a week, locked for 12 months.
            </p>
            <p className="sub" style={{ marginTop: 'var(--half)' }}>
              <Link href="/presale">See the founding offer</Link>
            </p>
          </header>
        </main>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · <Link href="/">Home</Link> ·{' '}
          <Link href="/contact">Contact</Link> · <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
