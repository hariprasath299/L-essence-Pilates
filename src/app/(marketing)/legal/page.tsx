import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';

// Ported verbatim from prototype/legal.html.

export const metadata: Metadata = {
  title: "Terms & privacy — L'Essence Pilates",
  description: 'Terms of service, privacy policy and direct debit agreement — readable on purpose.',
};

export default function LegalPage() {
  return (
    <div className="pg-legal">
      <SiteNav />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">Legal</span>
          <h1>The paperwork, readable</h1>
          <p className="sub">
            Three documents, written to be read once and understood. The pricing page repeats the
            parts that matter most; nothing here contradicts it.
          </p>
        </header>
        <hr className="rule" />
        <nav className="legal-nav" aria-label="Documents">
          <a href="#terms">Terms of service</a>
          <a href="#privacy">Privacy policy</a>
          <a href="#ddr">Direct debit agreement</a>
        </nav>
        <hr className="rule" />
        <div className="legal">
          <section id="terms">
            <h2>Terms of service</h2>
            <p className="updated">Last updated 1 July 2026</p>
            <h3>Bookings and credits</h3>
            <p>
              A booking spends one credit and holds one reformer. Cancel 12 or more hours before
              class and the credit returns automatically; cancel later, or miss the class, and
              it&rsquo;s spent. Credits are personal and can&rsquo;t be transferred or sold.
            </p>
            <h3>Memberships</h3>
            <p>
              Memberships bill weekly in advance and renew until you cancel. Cancellation is
              self-service from your account or by email, and takes effect at the end of the paid
              week — no notice period, no exit fee. Unused weekly credits roll over for 14 days.
              You may freeze free of charge twice per calendar year, up to 6 weeks total; frozen
              weeks aren&rsquo;t billed.
            </p>
            <h3>Packs</h3>
            <p>
              Packs expire 3 months (5 pack) or 6 months (10 pack) from purchase; the expiry date
              shows at checkout and in your account, and we email you 14 days before it. Expired
              credits lapse.
            </p>
            <h3>Your safety</h3>
            <p>
              Tell us about injuries, pregnancy or conditions when you book. Instructors may modify
              or decline an exercise for your safety; that judgement is theirs and it&rsquo;s final
              for that class. Grip socks are required on the equipment.
            </p>
            <h3>Refunds</h3>
            <p>
              We refund as Australian Consumer Law requires, and we don&rsquo;t need persuading
              when something is our fault — a cancelled class refunds or re-credits the same day.
            </p>
          </section>
          <section id="privacy">
            <h2>Privacy policy</h2>
            <p className="updated">Last updated 1 July 2026</p>
            <h3>What we collect</h3>
            <p>
              Your name, contact details, payment method, booking history — and, only if you
              provide them, health and injury notes. Health notes are sensitive information under
              the Privacy Act 1988; we collect them with your explicit consent, use them only to
              teach you safely, and show them only to your instructors.
            </p>
            <h3>What we don&rsquo;t do</h3>
            <p>
              We don&rsquo;t sell your data, share it with advertisers, or add you to lists you
              didn&rsquo;t ask for. Marketing email is opt-in and every message unsubscribes in one
              click.
            </p>
            <h3>Where it lives</h3>
            <p>
              Booking data is stored with our scheduling provider in Australian regions; payments
              are processed by Stripe and card numbers never touch our systems. You can request a
              copy or deletion of your data at{' '}
              <a href="mailto:hello@lessence.com.au">hello@lessence.com.au</a>; we action deletion
              within 30 days, keeping only what tax law requires.
            </p>
          </section>
          <section id="ddr">
            <h2>Direct debit request service agreement</h2>
            <p className="updated">Last updated 1 July 2026</p>
            <h3>The arrangement</h3>
            <p>
              By taking a membership you authorise L&rsquo;Essence Pilates Pty Ltd (ABN 12 345 678
              910) to debit your nominated card or account weekly, in advance, on your joining
              weekday. The amount is your plan price — currently $32, $56 or $89 — and we give 14
              days&rsquo; written notice before any change.
            </p>
            <h3>If a payment fails</h3>
            <p>
              We retry once after 3 days. Your access continues in the meantime — a bounced card is
              an errand, not an offence. After a second failure we pause the membership and email
              you; no dishonour fees from us, though your bank may charge its own.
            </p>
            <h3>Your rights</h3>
            <p>
              You may pause, cancel or change the debit arrangement by contacting us or your bank.
              Disputed debits are refunded first and investigated second. Direct debit through a
              bank account is governed by the Bulk Electronic Clearing System rules.
            </p>
          </section>
        </div>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote · <Link href="/">Home</Link>{' '}
          · <Link href="/contact">Contact</Link>
        </footer>
      </div>
    </div>
  );
}
