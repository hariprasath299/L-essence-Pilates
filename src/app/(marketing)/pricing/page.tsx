import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';

// Ported verbatim from prototype/pricing.html.

export const metadata: Metadata = {
  title: "Pricing — L'Essence Pilates",
  description:
    'Memberships and class packs, GST inclusive. Expiry, renewal and cancellation stated plainly.',
  openGraph: {
    title: "Pricing — L'Essence Pilates",
    description:
      "Weekly memberships from $32, packs from $33 a class. No hidden terms — they're all on the page.",
  },
};

export default function PricingPage() {
  return (
    <div className="pg-pricing">
      <SiteNav current="pricing" />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">Pricing · all prices AUD, GST inclusive</span>
          <h1>What it costs</h1>
          <p className="sub">
            Two ways to pay: a weekly membership if you come often, packs if you don&rsquo;t. The
            terms live on this page, in full-size type, because you shouldn&rsquo;t need a
            magnifying glass to find out how to cancel.
          </p>
        </header>
        <hr className="rule" />
        <section className="plans" aria-label="Memberships and class packs">
          <div>
            <h2>Memberships</h2>
            <p className="col-note">
              Billed weekly by direct debit. Auto-renews until you cancel — details below, stated
              plainly.
            </p>
            <div className="plan">
              <div>
                <p className="name">One a week</p>
                <p className="detail">1 class credit each week.</p>
              </div>
              <p className="price">
                $32<small> /wk</small>
              </p>
            </div>
            <div className="plan hi">
              <div>
                <p className="name">Two a week</p>
                <p className="detail">2 class credits each week. Most members land here.</p>
              </div>
              <p className="price">
                $56<small> /wk</small>
              </p>
            </div>
            <div className="plan">
              <div>
                <p className="name">Unlimited</p>
                <p className="detail">Every class on the timetable, one booking per day.</p>
              </div>
              <p className="price">
                $89<small> /wk</small>
              </p>
            </div>
          </div>
          <div>
            <h2>Class packs</h2>
            <p className="col-note">Pay once. No direct debit, no renewal, nothing to cancel.</p>
            <div className="plan">
              <div>
                <p className="name">Casual class</p>
                <p className="detail">One class, whenever suits.</p>
              </div>
              <p className="price">$38</p>
            </div>
            <div className="plan">
              <div>
                <p className="name">5 pack</p>
                <p className="detail">$35 a class. Valid 3 months from purchase.</p>
              </div>
              <p className="price">$175</p>
            </div>
            <div className="plan">
              <div>
                <p className="name">10 pack</p>
                <p className="detail">$33 a class. Valid 6 months from purchase.</p>
              </div>
              <p className="price">$330</p>
            </div>
          </div>
        </section>
        <hr className="rule" />
        <section className="honest" aria-label="The terms, plainly">
          <span className="kicker">The terms, in large print</span>
          <div className="grid">
            <div>
              <h3>Unused membership credits</h3>
              <p>
                Weekly credits roll over for 14 days, then lapse. If you&rsquo;re away longer,
                freeze the membership — free, twice a year, from your account. Frozen weeks
                aren&rsquo;t billed.
              </p>
            </div>
            <div>
              <h3>Auto-renewal</h3>
              <p>
                Memberships renew every week until you cancel. We email you before any price
                change, and existing members keep their rate for 60 days after one.
              </p>
            </div>
            <div>
              <h3>Cancelling</h3>
              <p>
                Self-service, from your account, in about four taps — or one email to{' '}
                <a href="mailto:hello@lessence.com.au">hello@lessence.com.au</a>. It takes effect
                at the end of the week you&rsquo;ve paid for. Nobody phones you to talk you out of
                it.
              </p>
            </div>
            <div>
              <h3>Pack expiry</h3>
              <p>
                Packs expire on the date shown at purchase — 3 or 6 months. We email you 14 days
                before expiry with your remaining count. Expired credits are gone; we say so here
                rather than in clause 14(b).
              </p>
            </div>
          </div>
        </section>
        <hr className="rule" />
        <section className="cta">
          <p>Not sure yet? Three classes, $45, valid 14 days.</p>
          <Link className="btn btn-primary" href="/#intro">
            Book your intro — $45
          </Link>
        </section>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote · <Link href="/">Home</Link>{' '}
          · <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
