import Link from 'next/link';
import { SignOutButton } from './sign-out-button';
import styles from './auth.module.css';

// Shown on /login and /signup when a session already exists — gives the
// manual flow a place to sign out without a portal (that arrives later).
export function SignedIn({ name, note }: { name: string; note: string }) {
  return (
    <>
      <p className={styles.lede}>{`You're signed in as ${name}. ${note}`}</p>
      <div className={styles.stack}>
        <SignOutButton />
        <Link className="btn btn-secondary btn-block" href="/">
          Back to the home page
        </Link>
      </div>
    </>
  );
}
