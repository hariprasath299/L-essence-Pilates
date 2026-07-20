'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

// The portal's Stripe-Elements corner: welcome-state polling while the webhook
// lands, one-off credit purchases, and the signed-in card update. All state
// changes happen server-side (webhooks / API routes); these components only
// ask and refresh. The screens themselves live in portal-app.tsx.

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

/**
 * Signed-in card update (Account → Payment method). Same SetupIntent path as
 * the emailed dunning link, so the card only really changes when
 * setup_intent.succeeded lands on the webhook.
 */
export function CardUpdate({ onDone }: { onDone: () => void }) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await postJson('/api/account/card');
    if (!res.ok || !res.data.clientSecret) {
      setError(res.data.error ?? 'The card form could not be opened. Try again.');
    } else {
      setClientSecret(res.data.clientSecret);
    }
    setBusy(false);
  }

  if (clientSecret) {
    return (
      <Elements stripe={stripePromise} options={{ clientSecret, appearance }}>
        <SetupBox onDone={onDone} onBack={() => setClientSecret(null)} />
      </Elements>
    );
  }

  return (
    <>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={start}>
        {busy ? 'Opening…' : 'Update'}
      </button>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function SetupBox({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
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
      confirmParams: { return_url: `${window.location.origin}/portal` },
      redirect: 'if_required',
    });
    if (result.error) {
      setError(result.error.message ?? 'That card could not be saved. Try again.');
      setBusy(false);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} aria-label="New card details">
      <PaymentElement />
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <div className="row" style={{ marginTop: 'var(--half)' }}>
        <button type="submit" className="btn btn-primary" disabled={busy || !stripe || !elements}>
          {busy ? 'Saving…' : 'Save card'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onBack} disabled={busy}>
          Back
        </button>
      </div>
    </form>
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

