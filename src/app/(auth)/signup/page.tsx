import type { Metadata } from 'next';
import Link from 'next/link';
import { safeNextPath } from '@/lib/safe-next';
import { getCurrentUser } from '@/server/lib/session';
import { SignedIn } from '../signed-in';
import styles from '../auth.module.css';
import { SignupForm } from './signup-form';

export const metadata: Metadata = {
  title: "Create an account — L'Essence Pilates",
  description:
    "Create your L'Essence Pilates account to book classes and manage your membership.",
};

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === 'string' ? params.next : null);
  const user = await getCurrentUser();
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : '/login';

  return (
    <>
      <span className="kicker">New account</span>
      <h1 className={styles.title}>Create your account.</h1>
      {user ? (
        <SignedIn name={user.name} note="Sign out first to create a different account." />
      ) : (
        <>
          <p className={styles.lede}>
            {
              'One minute, four fields. Your account books classes, holds your credits and manages your membership — no phone calls.'
            }
          </p>
          <SignupForm nextPath={next} />
          <p className={`${styles.hint} ${styles.tail}`}>
            {'By creating an account you agree to the '}
            <Link href="/legal">terms &amp; privacy policy</Link>.
          </p>
          <hr className={styles.rule} />
          <p className={styles.small}>
            {'Already a member? '}
            <Link href={loginHref}>Sign in</Link>.
          </p>
        </>
      )}
    </>
  );
}
