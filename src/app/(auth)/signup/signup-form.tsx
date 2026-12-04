'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import styles from '../auth.module.css';

// Field copy and the validation message are the prototype's, verbatim.
export function SignupForm({ nextPath }: { nextPath: string | null }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    // mirror of the prototype's client-side check (same regex, same message)
    const ok = name.trim() && /.+@.+\..+/.test(email.trim()) && password.length >= 8;
    if (!ok) {
      setError(
        'Please fill in your name, a valid email, and a password of at least 8 characters.',
      );
      return;
    }
    setError(null);
    setPending(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          password,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong. Try again.');
        setPending(false);
        return;
      }
      router.push(nextPath ?? '/portal');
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
          <label htmlFor="ph">Mobile</label>
          <input
            className="input"
            id="ph"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <p className={styles.hint}>Only for class changes — never marketing.</p>
        </div>
        <div className={styles.field}>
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
          <p className={styles.hint}>At least 8 characters.</p>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
          Create account
        </button>
      </div>
    </form>
  );
}
