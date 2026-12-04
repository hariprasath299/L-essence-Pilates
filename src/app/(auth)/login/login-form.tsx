'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { roleHome } from '@/lib/role-home';
import styles from '../auth.module.css';

export function LoginForm({ nextPath }: { nextPath: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json()) as { error?: string; user?: { role: string } };
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong. Try again.');
        setPending(false);
        return;
      }
      // no destination asked for: each role lands on its own working screen
      router.push(nextPath ?? roleHome(data.user?.role ?? 'member'));
      router.refresh();
    } catch {
      setError('Network trouble. Check your connection and try again.');
      setPending(false);
    }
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
        <div className={styles.field}>
          <label htmlFor="pw">Password</label>
          <input
            className="input"
            id="pw"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
          Sign in
        </button>
      </div>
    </form>
  );
}
