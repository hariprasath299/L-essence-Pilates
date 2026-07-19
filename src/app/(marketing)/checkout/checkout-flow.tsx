'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

// The prototype checkout's sessionStorage simulation replaced by the real
// flow: account (inline create, or signed in) → POST /api/checkout → Payment
// Element on the subscription's first invoice → webhook activates the
// membership; /portal?welcome=1 waits for it. Copy is prototype/checkout.html
// verbatim; the mock card inputs are the one thing the Element replaces.

export const PLANS = {
  one: { name: 'One a week', price: 32, detail: '1 class credit each week' },
  two: { name: 'Two a week', price: 56, detail: '2 class credits each week' },
  unlimited: { name: 'Unlimited', price: 89, detail: 'Every class, one booking per day' },
} as const;

export type PlanKey = keyof typeof PLANS;

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '');

async function postJson(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; clientSecret?: string };
  return { ok: res.ok, data };
}

type Props = { plan: PlanKey; user: { name: string; email: string } | null };

export function CheckoutFlow({ plan: planKey, user }: Props) {
  const router = useRouter();
  const plan = PLANS[planKey];
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // signed in: the account step is already done — open payment straight away
  useEffect(() => {
    if (!user || clientSecret) return;
    let cancelled = false;
    (async () => {
      const res = await postJson('/api/checkout', { plan: planKey });
      if (cancelled) return;
      if (res.ok && res.data.clientSecret) setClientSecret(res.data.clientSecret);
      else setError(res.data.error ?? 'Something went wrong. Try again.');
    })();
    return () => {
      cancelled = true;
    };
  }, [user, planKey, clientSecret]);

  async function createAccountAndContinue(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const ok = name.trim() && /.+@.+\..+/.test(email.trim()) && password.length >= 8;
    if (!ok) {
      setError('Please complete your account details and card fields to continue.');
      return;
    }
    setBusy(true);
    try {
      const signup = await postJson('/api/auth/signup', {
        name: name.trim(),
        email: email.trim(),
        password,
      });
      if (!signup.ok) {
        setError(signup.data.error ?? 'Something went wrong. Try again.');
        setBusy(false);
        return;
      }
      const checkout = await postJson('/api/checkout', { plan: planKey });
      if (!checkout.ok || !checkout.data.clientSecret) {
        setError(checkout.data.error ?? 'Something went wrong. Try again.');
        setBusy(false);
        return;
      }
      setClientSecret(checkout.data.clientSecret);
      router.refresh(); // pick up the signed-in state
    } catch {
      setError('Network trouble. Check your connection and try again.');
    }
    setBusy(false);
  }

  async function notYou(event: React.MouseEvent) {
    event.preventDefault();
    await postJson('/api/auth/logout');
    setClientSecret(null);
    router.refresh();
  }

  const signinHref = `/login?next=${encodeURIComponent(`/checkout?plan=${planKey}`)}`;

  return (
    <div className="grid">
      <div>
        <section id="acct">
          <h2>1 · Your account</h2>
          {user ? (
            <div className="signedin">
              <span>
                Signed in as{' '}
                <strong>
                  {user.name} ({user.email})
                </strong>
              </span>
              <a href="#" onClick={notYou}>
                Not you?
              </a>
            </div>
          ) : (
            <form className="stack" onSubmit={createAccountAndContinue} noValidate>
              <div>
                <label htmlFor="nm">Full name</label>
                <input
                  className="input"
                  id="nm"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="em">Email</label>
                <input
                  className="input"
                  id="em"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="pw">Password</label>
                <input
                  className="input"
                  id="pw"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <p className="hint">
                  At least 8 characters. Already a member?{' '}
                  <Link href={signinHref}>Sign in instead</Link>.
                </p>
              </div>
              {!clientSecret && error && (
                <p className="err" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {busy ? 'Creating your account…' : 'Continue to payment'}
              </button>
            </form>
          )}
        </section>
        <section>
          <h2>2 · Payment</h2>
          <p>
            Billed weekly by direct debit from this card. Card details are held by Stripe, never by
            the studio.
          </p>
          {clientSecret ? (
            <Elements
              stripe={stripePromise}
              options={{
                clientSecret,
                appearance: {
                  variables: {
                    colorPrimary: '#b68235',
                    colorText: '#201f1d',
                    colorBackground: '#f3f2f2',
                    borderRadius: '4px',
                  },
                },
              }}
            >
              <PayBox plan={plan} />
            </Elements>
          ) : (
            <div className="stack">
              {user && !error && <p className="hint">Preparing secure payment…</p>}
              {user && error && (
                <p className="err" role="alert">
                  {error}
                </p>
              )}
              {!user && <p className="hint">Complete your account details first.</p>}
            </div>
          )}
        </section>
      </div>
      <aside className="summary" aria-label="Order summary">
        <span className="kicker">Your order</span>
        <div className="line">
          <p className="plan-name">{plan.name}</p>
          <p className="price">
            ${plan.price}
            <small> /wk</small>
          </p>
        </div>
        <div className="line">
          <span>{plan.detail}</span>
        </div>
        <div className="line">
          <span>Due today</span>
          <strong>${plan.price}</strong>
        </div>
        <p className="fine">
          Weekly credits roll over 14 days. Freeze free, twice a year.{' '}
          <Link href="/membership">Change plan</Link>
        </p>
      </aside>
    </div>
  );
}

function PayBox({ plan }: { plan: { name: string; price: number } }) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}/portal?welcome=1` },
      redirect: 'if_required',
    });
    if (result.error) {
      setError(result.error.message ?? 'Your payment could not be processed. Try again.');
      setBusy(false);
      return;
    }
    router.push('/portal?welcome=1');
  }

  return (
    <form className="stack" onSubmit={submit} aria-label="Card details">
      <PaymentElement />
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="btn btn-primary btn-block"
        disabled={busy || !stripe || !elements}
      >
        {busy ? 'Processing…' : `Pay $${plan.price} — start membership`}
      </button>
      <p className="hint">
        First charge today, then weekly. Cancel from your account any time — effective at the end
        of the paid week, no exit fee.
      </p>
    </form>
  );
}
