import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';

// Ported verbatim from prototype/membership.html.

export const metadata: Metadata = {
  title: "Membership — L'Essence Pilates",
  description:
    "Weekly reformer memberships from $32. What's included, how billing works, and how to freeze or cancel — stated plainly.",
  openGraph: {
    title: "Membership — L'Essence Pilates",
    description:
      'Weekly memberships from $32. Priority booking, free freezes, cancel from your account.',
  },
};

export default function MembershipPage() {
  return (
    <div className="pg-membership">
      <SiteNav current="membership" />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">Membership · billed weekly, AUD, GST inclusive</span>
          <h1>Come often. Pay less.</h1>
          <p className="sub">
            A membership is for people who come every week: a lower per-class rate, priority
            booking, and an account that handles everything — booking, freezing, cancelling —
            without a phone call.
          </p>
        </header>
        <hr className="rule" />
        <section className="tiers" aria-label="Membership tiers">
          <article className="tier">
            <p className="name">One a week</p>
            <p className="price">
              $32<small> /wk</small>
            </p>
            <p className="detail">
              1 class credit each week. The steady habit — same class, same slot, most weeks.
            </p>
            <Link className="btn btn-secondary" href="/checkout?plan=one">
              Join
            </Link>
          </article>
          <article className="tier hi">
            <p className="most">Most members</p>
            <p className="name">Two a week</p>
            <p className="price">
              $56<small> /wk</small>
            </p>
            <p className="detail">
              2 class credits each week — $28 a class. Enough to feel the work compound.
            </p>
            <Link className="btn btn-primary" href="/checkout?plan=two">
              Join
            </Link>
          </article>
          <article className="tier">
            <p className="name">Unlimited</p>
            <p className="price">
              $89<small> /wk</small>
            </p>
            <p className="detail">
              Every class on the timetable, one booking per day. For the four-plus-a-week
              regulars.
            </p>
            <Link className="btn btn-secondary" href="/checkout?plan=unlimited">
              Join
            </Link>
          </article>
        </section>
        <hr className="rule" />
        <section className="included" aria-label="What membership includes">
          <span className="kicker">What every membership includes</span>
          <div className="grid">
            <div>
              <h3>Priority booking</h3>
              <p>
                Members book 14 days ahead; casual clients get 7. The 6am and 6pm classes fill
                from the member window — if you keep a slot, it&rsquo;s effectively yours.
              </p>
            </div>
            <div>
              <h3>Rollover, within reason</h3>
              <p>
                Unused weekly credits roll over for 14 days, then lapse. Miss a week, make it up
                the next — the membership bends before it breaks.
              </p>
            </div>
            <div>
              <h3>Free freezes</h3>
              <p>
                Away for a while? Freeze from your account — free, twice a year, minimum one week.
                Frozen weeks aren&rsquo;t billed and your slot preferences keep.
              </p>
            </div>
            <div>
              <h3>Cancel from your account</h3>
              <p>
                Self-service, about four taps, effective at the end of the week you&rsquo;ve paid
                for. Or one email to <a href="mailto:hello@lessence.com.au">hello@lessence.com.au</a>.
                Nobody phones to talk you out of it.
              </p>
            </div>
          </div>
        </section>
        <hr className="rule" />
        <section className="cta">
          <p>Already a member?</p>
          <div className="row">
            <Link className="btn btn-secondary" href="/portal">
              Sign in to your account
            </Link>
            <Link className="btn btn-primary" href="/pricing">
              Compare with class packs
            </Link>
          </div>
        </section>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote · <Link href="/">Home</Link>{' '}
          · <Link href="/pricing">Pricing</Link> · <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
