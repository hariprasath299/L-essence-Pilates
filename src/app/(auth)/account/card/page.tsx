import type { Metadata } from 'next';
import styles from '../../auth.module.css';
import { CardUpdateForm } from './card-form';

// The one-tap card update from the dunning email (PHASE-5 task 7). No login:
// the signed single-use token in the link is the authentication. The token is
// only burned once the webhook confirms the new card, so a declined attempt
// doesn't kill the link. No prototype source — strings are new, on-voice.

export const metadata: Metadata = {
  title: "Update your card — L'Essence Pilates",
  description: 'Save a new card for your membership. No sign-in needed.',
};

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function CardUpdatePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : null;
  const done = params.done === '1' || params.redirect_status === 'succeeded';

  return (
    <>
      <span className="kicker">Payment method</span>
      <h1 className={styles.title}>Update your card.</h1>
      {done ? (
        <p className={styles.lede} role="status">
          Card saved. The missed payment retries on its own — nothing else to do.
        </p>
      ) : token ? (
        <>
          <p className={styles.lede}>
            Save a new card and the missed payment retries on its own. Card details are held by
            Stripe, never by the studio.
          </p>
          <CardUpdateForm token={token} />
        </>
      ) : (
        <p className={styles.lede}>
          This card-update link is incomplete. Use the link from your email, or wait for the next
          one.
        </p>
      )}
    </>
  );
}
