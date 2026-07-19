'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { useEffect, useState } from 'react';
import styles from '../../auth.module.css';

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '');

export function CardUpdateForm({ token }: { token: string }) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/account/card/start', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const data = (await res.json()) as { error?: string; clientSecret?: string };
        if (cancelled) return;
        if (!res.ok || !data.clientSecret) {
          setError(data.error ?? 'Something went wrong. Try again.');
          return;
        }
        setClientSecret(data.clientSecret);
      } catch {
        if (!cancelled) setError('Network trouble. Check your connection and try again.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (done) {
    return (
      <p className={`${styles.lede} ${styles.tail}`} role="status">
        Card saved. The missed payment retries on its own — nothing else to do.
      </p>
    );
  }

  if (!clientSecret) {
    return error ? (
      <p className={styles.error} role="alert">
        {error}
      </p>
    ) : (
      <p className={styles.hint}>Preparing secure card entry…</p>
    );
  }

  return (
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
      <CardBox onDone={() => setDone(true)} />
    </Elements>
  );
}

function CardBox({ onDone }: { onDone: () => void }) {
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
      confirmParams: { return_url: `${window.location.origin}/account/card?done=1` },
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
    <form onSubmit={submit} aria-label="Card details" noValidate>
      <div className={styles.stack}>
        <PaymentElement />
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={busy || !stripe || !elements}
        >
          {busy ? 'Saving your card…' : 'Save new card'}
        </button>
      </div>
    </form>
  );
}
