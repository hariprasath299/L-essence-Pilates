import type { Metadata } from 'next';
import Link from 'next/link';
import { safeNextPath } from '@/lib/safe-next';
import { getCurrentUser } from '@/server/lib/session';
import { SignedIn } from '../signed-in';
import styles from '../auth.module.css';
import { LoginForm } from './login-form';

export const metadata: Metadata = {
  title: "Sign in — L'Essence Pilates",
  description: 'Sign in to book classes, manage your membership and see your credits.',
};

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === 'string' ? params.next : null);
  const user = await getCurrentUser();
  const signupHref = next ? `/signup?next=${encodeURIComponent(next)}` : '/signup';

  return (
    <>
      <span className="kicker">Member sign in</span>
      <h1 className={styles.title}>Welcome back.</h1>
      {user ? (
        <SignedIn name={user.name} note="Sign out to use a different account." />
      ) : (
        <>
          <p className={styles.lede}>
            Sign in with your email and password to book, manage your membership and see your
            credits.
          </p>
          <LoginForm nextPath={next} />
          <p className={`${styles.small} ${styles.tail}`}>
            <Link href="/forgot-password">Forgot your password?</Link>
          </p>
          <hr className={styles.rule} />
          <span className="kicker">Not a member yet?</span>
          <p className={styles.lede}>Create an account in a minute — it comes with the intro offer.</p>
          <div className={styles.stack}>
            <Link className="btn btn-secondary btn-block" href={signupHref}>
              Create a new account
            </Link>
          </div>
        </>
      )}
    </>
  );
}
