import type { Metadata } from 'next';
import Link from 'next/link';
import { getCurrentUser } from '@/server/lib/session';
import { CheckoutFlow, PLANS, type PlanKey } from './checkout-flow';

// Ported verbatim from prototype/checkout.html. The prototype's mock card
// fields become the Stripe Payment Element (MASTER-PROMPT §3.13 "Stripe
// Elements"); every string around it is the prototype's. The prototype nav on
// this page is just brand + "Back to membership" — kept as-is.

export const metadata: Metadata = {
  title: "Checkout — L'Essence Pilates",
  description: 'Start your membership: account, payment, done.',
};

export const dynamic = 'force-dynamic';

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const params = await searchParams;
  const key = (params.plan ?? 'two').toLowerCase();
  const plan: PlanKey = key in PLANS ? (key as PlanKey) : 'two';
  const user = await getCurrentUser();

  return (
    <div className="pg-checkout">
      <nav className="nav">
        <Link className="nav-brand" href="/" style={{ textDecoration: 'none' }}>
          L&rsquo;Essence Pilates
        </Link>
        <Link href="/membership">Back to membership</Link>
      </nav>
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">Checkout · secure · AUD, GST inclusive</span>
          <h1>Start your membership.</h1>
        </header>
        <hr className="rule" />
        <CheckoutFlow
          plan={plan}
          user={user ? { name: user.name, email: user.email } : null}
        />
      </div>
    </div>
  );
}
