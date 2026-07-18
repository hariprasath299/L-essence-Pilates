'use client';

import Link from 'next/link';
import { useState } from 'react';
import styles from '../auth.module.css';

export function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError(null);
    setPending(true);
    try {
      const res = await fetch('/api/auth/reset', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong. Try again.');
        setPending(false);
        return;
      }
      setDone(true);
    } catch {
      setError('Network trouble. Check your connection and try again.');
      setPending(false);
    }
  }

  if (done) {
    return (
      <div role="status">
        <p className={`${styles.lede} ${styles.tail}`}>
          Your password is set. Sign in with the new one.
        </p>
        <div className={styles.stack}>
          <Link className="btn btn-primary btn-block" href="/login">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className={styles.stack}>
        <div className={styles.field}>
          <label htmlFor="pw">New password</label>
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
          <p className={styles.hint}>At least 8 characters.</p>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
          Set new password
        </button>
      </div>
    </form>
  );
}
