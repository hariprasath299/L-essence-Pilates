import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';
import { getCurrentUser } from '@/server/lib/session';
import { db } from '@/server/lib/db';
import { getStatus } from '@/server/services/presale';
import { LiveCounter } from './live-counter';
import { PresaleFlow } from './presale-flow';

// Ported verbatim from prototype/presale.html; the static checkout mock is
// replaced by the real flow (account → SetupIntent → Payment Element). The
// prototype page carries only a brand line, but MASTER-PROMPT §3 puts the nav
// on all marketing pages — §3 wins for structure (see deviation log).

export const metadata: Metadata = {
  title: "Founding membership — L'Essence Pilates, opening October",
  description:
    '100 founding memberships at $42/week, locked for 12 months. Studio opens 5 October, Northcote.',
  openGraph: {
    title: "Founding membership — L'Essence Pilates",
    description: 'The first 100 members train at $42/week, locked for 12 months. 37 remain.',
  },
};

export const dynamic = 'force-dynamic';

export default async function PresalePage() {
  const [status, user] = await Promise.all([getStatus(), getCurrentUser()]);
  const claim = user
    ? await db.presaleClaim.findUnique({ where: { userId: user.id } })
    : null;

  return (
    <div className="pg-presale">
      <SiteNav current="presale" />
      <div className="wrap">
        <header className="masthead">
          <p className="brand">L&rsquo;Essence Pilates · Northcote</p>
          <span className="kicker">Opens Monday 5 October · founding memberships</span>
          <h1>Train at the opening rate. For a year.</h1>
          <p className="sub">
            The first 100 members get Two-a-week at $42 instead of $56 — locked for 12 months from
            opening day — plus first pick of the opening timetable. When the hundredth sells, this
            page comes down.
          </p>
          <LiveCounter initial={status} />
        </header>
        <hr className="rule" />
        <section>
          <h2>What you get, plainly</h2>
          <div className="deal">
            <div>
              <h3>$42 / week</h3>
              <p>
                Two classes a week, billed weekly from 5 October — not from today. $14 under the
                standard rate, locked for 12 months.
              </p>
            </div>
            <div>
              <h3>First pick</h3>
              <p>
                Founding members book the opening timetable two weeks before anyone else. The 6:00
                and 17:30 slots will go to this list.
              </p>
            </div>
            <div>
              <h3>Founding rate for life*</h3>
              <p>
                *of your membership: stay continuously subscribed after the first year and renewals
                stay at the founding rate, not the current one.
              </p>
            </div>
          </div>
        </section>
        <hr className="rule" />
        <section>
          <h2>&ldquo;The studio doesn&rsquo;t exist yet. Why would I pay now?&rdquo;</h2>
          <p>
            Fair question — here&rsquo;s the honest answer. Your money funds the fit-out: the
            reformers are ordered (twelve, maple-framed, with towers — the invoice exists and
            we&rsquo;ll show it to anyone who asks), the lease on 214 High Street is signed, and
            the walls are being painted as you read this. Presales tell us the suburb wants this
            before we owe a landlord a year of rent.
          </p>
          <p>
            Your side of the deal is protected three ways: you&rsquo;re not billed until the doors
            open on 5 October; if we don&rsquo;t open by 1 November, every founding payment is
            refunded in full, automatically, without being asked; and after your first class you
            have 7 days to cancel for a full refund if the studio isn&rsquo;t what this page
            promised.
          </p>
        </section>
        <hr className="rule" />
        <section>
          <h2>Who&rsquo;s behind it</h2>
          <div className="trust">
            <div>
              <h3>Claire Duval</h3>
              <p>
                Founder. Polestar comprehensive (2014), 600 apparatus hours, ten years teaching in
                Melbourne studios.
              </p>
            </div>
            <div>
              <h3>Mia Okafor &amp; Tom Reyes</h3>
              <p>
                Both comprehensively certified (BASI 2019, Polestar 2021). Hired, contracted, and
                on the opening timetable.
              </p>
            </div>
            <div>
              <h3>214 High Street</h3>
              <p>
                Northcote VIC 3070 — lease signed March. Walk past: the black door, the brass
                plate, the paint smell.
              </p>
            </div>
          </div>
        </section>
        <hr className="rule" />
        <section id="claim">
          <PresaleFlow
            initialStatus={status}
            user={user ? { name: user.name, email: user.email } : null}
            initialClaim={claim ? { status: claim.status, sequence: claim.sequence } : null}
          />
        </section>
        <footer>
          © 2026 L&rsquo;Essence Pilates Pty Ltd · ABN 12 345 678 910 ·{' '}
          <a href="mailto:hello@lessence.com.au">hello@lessence.com.au</a> ·{' '}
          <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
