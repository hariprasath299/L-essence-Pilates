'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { PresaleStatusView } from './live-counter';

// The real claim flow behind the prototype's static checkout box:
// account (inline create, or already signed in) → POST /api/presale/claim →
// Stripe Payment Element on the SetupIntent → webhook settles the sequence,
// which the success state polls for. Nothing is charged anywhere here.

type ClaimView = { status: string; sequence: number | null };

type Props = {
  initialStatus: PresaleStatusView;
  user: { name: string; email: string } | null;
  initialClaim: ClaimView | null;
};

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '');

const CLAIM_POLL_MS = 2_000;
const CLAIM_POLL_LIMIT = 45; // ~90s of webhook patience before falling back to email

async function postJson(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; clientSecret?: string };
  return { ok: res.ok, data };
}

export function PresaleFlow({ initialStatus, user, initialClaim }: Props) {
  // A redirect-based payment method returns to /presale?redirect_status=… —
  // land straight in the webhook wait instead of the empty form.
  const searchParams = useSearchParams();
  const [step, setStep] = useState<'details' | 'payment' | 'pending' | 'done' | 'missed'>(() => {
    if (initialClaim?.status === 'confirmed') return 'done';
    if (initialClaim?.status === 'missed_out') return 'missed';
    if (initialClaim && searchParams.get('redirect_status') === 'succeeded') return 'pending';
    return 'details';
  });
  const [sequence, setSequence] = useState<number | null>(initialClaim?.sequence ?? null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingSlow, setPendingSlow] = useState(false);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  const pollCount = useRef(0);

  // While pending, poll our claim until the webhook lands the number.
  useEffect(() => {
    if (step !== 'pending') return;
    const timer = setInterval(async () => {
      pollCount.current += 1;
      if (pollCount.current > CLAIM_POLL_LIMIT) {
        setPendingSlow(true);
        clearInterval(timer);
        return;
      }
      try {
        const res = await fetch('/api/presale/claim');
        if (!res.ok) return;
        const { claim } = (await res.json()) as { claim: ClaimView | null };
        if (claim?.status === 'confirmed') {
          setSequence(claim.sequence);
          setStep('done');
        } else if (claim?.status === 'missed_out') {
          setStep('missed');
        }
      } catch {
        // next tick retries
      }
    }, CLAIM_POLL_MS);
    return () => clearInterval(timer);
  }, [step]);

  async function begin(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!user) {
      const ok = name.trim() && /.+@.+\..+/.test(email.trim()) && password.length >= 8;
      if (!ok) {
        setError(
          'Please fill in your name, a valid email, and a password of at least 8 characters.',
        );
        return;
      }
    }

    setBusy(true);
    try {
      if (!user) {
        const signup = await postJson('/api/auth/signup', {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          password,
        });
        if (!signup.ok) {
          setError(signup.data.error ?? 'Something went wrong. Try again.');
          setBusy(false);
          return;
        }
      }
      const claim = await postJson('/api/presale/claim');
      if (!claim.ok || !claim.data.clientSecret) {
        setError(claim.data.error ?? 'Something went wrong. Try again.');
        setBusy(false);
        return;
      }
      setClientSecret(claim.data.clientSecret);
      setStep('payment');
    } catch {
      setError('Network trouble. Check your connection and try again.');
    }
    setBusy(false);
  }

  if (step === 'done') {
    return (
      <>
        <h2>You&rsquo;re in</h2>
        <p>
          {sequence != null
            ? `Founding member #${sequence} of 100 — that's you.`
            : 'Your founding membership is confirmed.'}{' '}
          Nothing has been charged: your card is saved and the first $42 debit runs on opening
          day, Monday 5 October. A confirmation email with the details is on its way.
        </p>
      </>
    );
  }

  if (step === 'missed') {
    return (
      <>
        <h2>The hundredth membership sold first</h2>
        <p>
          We&rsquo;re sorry — by the time your card save went through, all 100 founding
          memberships were taken. Your card has not been charged and will not be. Standard
          memberships open with the studio on Monday 5 October.
        </p>
      </>
    );
  }

  if (initialStatus.soldOut && step === 'details') {
    return (
      <>
        <h2>All one hundred are taken</h2>
        <p>
          The founding list filled. Standard memberships open with the studio on Monday 5 October
          — Two-a-week at $56, no lock-in, cancel any time effective end of the paid week.
        </p>
      </>
    );
  }

  if (step === 'pending') {
    return (
      <>
        <h2>Claim a founding membership</h2>
        <div className="checkout" aria-label="Checkout">
          <p>
            Card saved. We&rsquo;re confirming your founding number with Stripe — this usually
            takes a few seconds.
          </p>
          {pendingSlow && (
            <p className="fine">
              Taking longer than it should. Your card save went through and your number is safe —
              the confirmation email will reach you shortly, no need to try again.
            </p>
          )}
        </div>
      </>
    );
  }

  if (step === 'payment' && clientSecret) {
    return (
      <>
        <h2>Claim a founding membership</h2>
        <p>
          Checkout is handled by Stripe. You&rsquo;ll be charged nothing today — the card is saved
          and the first $42 debit runs on opening day, 5 October.
        </p>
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
          <PaymentBox
            onDone={() => {
              pollCount.current = 0;
              setStep('pending');
            }}
          />
        </Elements>
      </>
    );
  }

  return (
    <>
      <h2>Claim a founding membership</h2>
      <p>
        Checkout is handled by Stripe. You&rsquo;ll be charged nothing today — the card is saved
        and the first $42 debit runs on opening day, 5 October.
      </p>
      <form className="checkout" aria-label="Checkout" onSubmit={begin} noValidate>
        {user ? (
          <p className="signin-note">
            Signed in as {user.name} ({user.email}).
          </p>
        ) : (
          <>
            <div className="field">
              <label htmlFor="c-name">Name</label>
              <input
                className="input"
                id="c-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid2">
              <div className="field">
                <label htmlFor="c-email">Email</label>
                <input
                  className="input"
                  id="c-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="c-phone">Mobile</label>
                <input
                  className="input"
                  id="c-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="c-password">Password</label>
              <input
                className="input"
                id="c-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <p className="signin-note">
              Already have an account? <Link href="/login?next=/presale">Sign in instead</Link>
            </p>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Opening Stripe Checkout…' : 'Continue to Stripe — $0 today'}
          </button>
        </div>
        <p className="fine">
          Founding membership #{Math.min(initialStatus.confirmed + 1, 100)} of 100. Billing starts
          5 October · $42/week · cancel any time from your account, effective end of the paid week
          · full refund if we don&rsquo;t open by 1 November.
        </p>
      </form>
    </>
  );
}

function PaymentBox({ onDone }: { onDone: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const result = await stripe.confirmSetup({
      elements,
      confirmParams: { return_url: `${window.location.origin}/presale` },
      redirect: 'if_required',
    });
    if (result.error) {
      setError(result.error.message ?? 'Your card could not be saved. Try again.');
      setBusy(false);
      return;
    }
    onDone();
  }

  return (
    <form className="checkout" aria-label="Card details" onSubmit={submit}>
      <PaymentElement />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={busy || !stripe || !elements}>
          {busy ? 'Saving your card…' : 'Save card — $0 today'}
        </button>
      </div>
      <p className="fine">
        No charge today. First debit Monday 5 October · $42/week · full refund if we don&rsquo;t
        open by 1 November.
      </p>
    </form>
  );
}
