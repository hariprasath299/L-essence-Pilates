import type { Metadata } from 'next';
import Link from 'next/link';
import styles from '../auth.module.css';
import { ForgotForm } from './forgot-form';

export const metadata: Metadata = {
  title: "Forgot your password — L'Essence Pilates",
  description: 'Request a password reset link for your account.',
};

export default function ForgotPasswordPage() {
  return (
    <>
      <span className="kicker">Password reset</span>
      <h1 className={styles.title}>Forgot your password?</h1>
      <p className={styles.lede}>
        {"Enter the email you signed up with and we'll send a reset link. It works for an hour."}
      </p>
      <ForgotForm />
      <hr className={styles.rule} />
      <p className={styles.small}>
        {'Remembered it after all? '}
        <Link href="/login">Sign in</Link>.
      </p>
    </>
  );
}
