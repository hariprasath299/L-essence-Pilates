import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';

// Ported verbatim from prototype/faq.html — native <details> accordion, the
// first question open by default, gold +/− marker drawn in CSS.

export const metadata: Metadata = {
  title: "FAQ — L'Essence Pilates",
  description:
    "What to wear, what to bring, what if you've never done it. The questions people actually ask.",
  openGraph: {
    title: "FAQ — L'Essence Pilates",
    description: 'Real answers: first class, grip socks, injuries, pregnancy, cancellation.',
  },
};

export default function FaqPage() {
  return (
    <div className="pg-faq">
      <SiteNav current="faq" />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">FAQ</span>
          <h1>Things people actually ask</h1>
          <p className="sub">
            If yours isn&rsquo;t here, email{' '}
            <a
              href="mailto:hello@lessence.com.au"
              style={{ color: 'inherit', textDecorationColor: 'var(--color-accent)' }}
            >
              hello@lessence.com.au
            </a>{' '}
            — a person answers, usually the same day.
          </p>
        </header>
        <hr className="rule" />
        <section className="faq">
          <details open>
            <summary>I&rsquo;ve never done Pilates. Can I just turn up?</summary>
            <p>
              Almost — book first, because classes cap at twelve. Start with Foundation: it
              assumes nothing, moves slower on purpose, and teaches you the machine before it asks
              anything of you. The <Link href="/#intro">intro offer</Link> (3 classes, $45) exists
              exactly for this.
            </p>
          </details>
          <details>
            <summary>What do I wear?</summary>
            <p>
              Leggings or shorts you can move in and a top that won&rsquo;t fall over your face
              when you&rsquo;re inverted. Nothing with zips or studs down the back — you&rsquo;ll
              be lying on it. No shoes on the studio floor.
            </p>
          </details>
          <details>
            <summary>Do I need grip socks?</summary>
            <p>
              Yes — it&rsquo;s a hygiene and safety rule, not an upsell. Bring any brand, or buy a
              pair at the desk for $4. Regular socks are too slippery on the carriage.
            </p>
          </details>
          <details>
            <summary>What do I bring?</summary>
            <p>
              Grip socks and a water bottle. Towels are on the shelf, lockers are free, and every
              prop belongs to the studio. Arrive ten minutes early for your first class so your
              instructor can set your springs and ask about your body.
            </p>
          </details>
          <details>
            <summary>I&rsquo;m pregnant. Can I do reformer?</summary>
            <p>
              Often, yes — with your doctor&rsquo;s or midwife&rsquo;s okay and our prenatal
              adaptations, which Mia runs. Tell us when you book, not when you arrive, so we can
              place you in a class where adaptation works. Post 28 weeks we&rsquo;ll ask for
              written clearance.
            </p>
          </details>
          <details>
            <summary>I have an injury. Should I say something?</summary>
            <p>
              Yes, when you book — there&rsquo;s a field for it, and it goes to your instructor,
              not a filing cabinet. Reformer work adapts well around most injuries, but only if we
              know. For acute injuries, see your physio first and bring their advice.
            </p>
          </details>
          <details>
            <summary>What&rsquo;s the cancellation policy?</summary>
            <p>
              Cancel a booking up to 12 hours before class and the credit returns to your account
              automatically. Inside 12 hours the credit is spent — that spot was held for you
              while someone on the waitlist wanted it. That&rsquo;s the entire policy.
            </p>
          </details>
          <details>
            <summary>Is it cardio? Will I sweat?</summary>
            <p>
              It&rsquo;s strength and control work, not cardio. Your heart rate rises, your
              muscles shake, and you&rsquo;ll feel it for two days — but you won&rsquo;t be
              dripping. If you want to be, Strength with jumpboard intervals comes closest.
            </p>
          </details>
          <details>
            <summary>Are men welcome?</summary>
            <p>
              Of course. Joseph Pilates was a boxer who built the apparatus for injured soldiers.
              About a quarter of our members are men, and the springs don&rsquo;t care either way.
            </p>
          </details>
        </section>
        <hr className="rule" />
        <section className="cta">
          <p>Easiest way to answer the rest: come once.</p>
          <Link className="btn btn-primary" href="/#intro">
            Book your intro — $45
          </Link>
        </section>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote ·{' '}
          <Link href="/instructors">Instructors</Link> · <Link href="/contact">Contact</Link> ·{' '}
          <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
