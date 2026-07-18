'use client';

import { useState } from 'react';
import styles from '../auth.module.css';

export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch('/api/auth/request-reset', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong. Try again.');
        setPending(false);
        return;
      }
      setSent(true);
    } catch {
      setError('Network trouble. Check your connection and try again.');
      setPending(false);
    }
  }

  if (sent) {
    return (
      <p className={styles.lede} role="status">
        If that email has an account, a reset link is on its way. Check your inbox.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className={styles.stack}>
        <div className={styles.field}>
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
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
          Email me a reset link
        </button>
      </div>
    </form>
  );
}
