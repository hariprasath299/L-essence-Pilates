'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

// Client half of the portal placeholder: welcome-state polling while the
// webhook lands, freeze/resume/cancel, and one-off purchases. All state
// changes happen server-side (webhooks / API routes); these components only
// ask and refresh.

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '');

const appearance = {
  variables: {
    colorPrimary: '#b68235',
    colorText: '#201f1d',
    colorBackground: '#f3f2f2',
    borderRadius: '4px',
  },
};

async function postJson(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    clientSecret?: string;
    amountCents?: number;
    name?: string;
  };
  return { ok: res.ok, data };
}

/** After checkout: refresh until the webhook has made the membership real. */
export function WelcomeWatch({ waiting }: { waiting: boolean }) {
  const router = useRouter();
  const tries = useRef(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      tries.current += 1;
      if (tries.current > 24) {
        setSlow(true);
        clearInterval(timer);
        return;
      }
      router.refresh();
    }, 2500);
    return () => clearInterval(timer);
  }, [waiting, router]);

  return (
    <p role="status">
      {slow
        ? 'Payment received — the membership is taking longer than usual to confirm. It will appear here shortly; no need to pay again.'
        : 'Welcome. Confirming your membership with Stripe — this usually takes a few seconds.'}
    </p>
  );
}

export function MembershipActions({
  status,
  cancelAt,
}: {
  status: string;
  cancelAt: string | null;
}) {
  const router = useRouter();
  const [weeks, setWeeks] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(url: string, body?: unknown) {
    setBusy(true);
    setError(null);
    const res = await postJson(url, body);
    if (!res.ok) setError(res.data.error ?? 'Something went wrong. Try again.');
    router.refresh();
    setBusy(false);
  }

  return (
    <div>
      {status === 'active' && !cancelAt && (
        <div className="row">
          <label htmlFor="freeze-weeks" style={{ fontSize: 13 }}>
            Freeze for
          </label>
          <select
            id="freeze-weeks"
            className="input"
            value={weeks}
            onChange={(e) => setWeeks(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} week{n > 1 ? 's' : ''}
              </option>
            ))}
          </select>
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => act('/api/membership/freeze', { weeks })}
          >
            Freeze
          </button>
        </div>
      )}
      {status === 'frozen' && (
        <div className="row">
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => act('/api/membership/resume')}
          >
            Resume now
          </button>
        </div>
      )}
      {status !== 'cancelled' && !cancelAt && (
        <div className="row">
          <button
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Cancel your membership? It runs to the end of the paid week; credits and history stay.')) {
                void act('/api/membership/cancel');
              }
            }}
          >
            Cancel membership
          </button>
        </div>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const PRODUCTS = [
  { key: 'casual', label: 'Casual class — $38' },
  { key: 'pack_5', label: '5-class pack — $175' },
  { key: 'pack_10', label: '10-class pack — $330' },
  { key: 'intro', label: 'Intro — 3 classes, $45' },
] as const;

export function BuyCredits() {
  const router = useRouter();
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [label, setLabel] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);

  // after payment, nudge the server-rendered ledger until the webhook lands
  useEffect(() => {
    if (!paid) return;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      if (ticks > 12) return clearInterval(timer);
      router.refresh();
    }, 2500);
    return () => clearInterval(timer);
  }, [paid, router]);

  async function start(product: string, productLabel: string) {
    setBusy(true);
    setError(null);
    setPaid(false);
    const res = await postJson('/api/purchases', { product });
    if (!res.ok || !res.data.clientSecret) {
      setError(res.data.error ?? 'Something went wrong. Try again.');
    } else {
      setClientSecret(res.data.clientSecret);
      setLabel(productLabel);
    }
    setBusy(false);
  }

  if (paid) {
    return (
      <p role="status">
        Paid. Your credits appear in the ledger below as soon as Stripe confirms — a few seconds,
        usually.
      </p>
    );
  }

  if (clientSecret) {
    return (
      <Elements stripe={stripePromise} options={{ clientSecret, appearance }}>
        <p className="note">{label}</p>
        <PurchaseBox
          onDone={() => {
            setClientSecret(null);
            setPaid(true);
          }}
          onBack={() => setClientSecret(null)}
        />
      </Elements>
    );
  }

  return (
    <div>
      <div className="row">
        {PRODUCTS.map((p) => (
          <button
            key={p.key}
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => start(p.key, p.label)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function PurchaseBox({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}/portal` },
      redirect: 'if_required',
    });
    if (result.error) {
      setError(result.error.message ?? 'Your payment could not be processed. Try again.');
      setBusy(false);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} aria-label="Card details">
      <PaymentElement />
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={busy || !stripe || !elements}>
          {busy ? 'Processing…' : 'Pay'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onBack} disabled={busy}>
          Back
        </button>
      </div>
    </form>
  );
}

export function SignOutLink() {
  const router = useRouter();
  return (
    <a
      href="#"
      onClick={async (e) => {
        e.preventDefault();
        await postJson('/api/auth/logout');
        router.push('/');
        router.refresh();
      }}
    >
      Sign out
    </a>
  );
}
