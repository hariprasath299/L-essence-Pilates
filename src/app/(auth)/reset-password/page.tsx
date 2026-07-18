import type { Metadata } from 'next';
import Link from 'next/link';
import styles from '../auth.module.css';
import { ResetForm } from './reset-form';

export const metadata: Metadata = {
  title: "Reset your password — L'Essence Pilates",
  description: 'Choose a new password for your account.',
};

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : null;

  return (
    <>
      <span className="kicker">Password reset</span>
      <h1 className={styles.title}>Choose a new password.</h1>
      {token ? (
        <>
          <p className={styles.lede}>
            {"Once it's set you're signed out everywhere else, and the old password stops working."}
          </p>
          <ResetForm token={token} />
        </>
      ) : (
        <p className={styles.lede}>
          {'That reset link is incomplete. '}
          <Link href="/forgot-password">Request a new one</Link>.
        </p>
      )}
      <hr className={styles.rule} />
      <p className={styles.small}>
        {'Link not working? '}
        <Link href="/forgot-password">Request a new one</Link>.
      </p>
    </>
  );
}
