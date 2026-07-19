import { DateTime } from 'luxon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { LedgerReason } from '@/generated/prisma/enums';
import { getCurrentUser } from '@/server/lib/session';
import { MEL } from '@/server/lib/time';
import { getLedger, getMembership } from '@/server/services/billing';
import { getBalance } from '@/server/services/credits';
import { BuyCredits, MembershipActions, SignOutLink, WelcomeWatch } from './portal-actions';
import './portal.css';

// Minimal /portal placeholder (PHASE-5 scope guard): balance, ledger,
// membership, and the self-service billing controls — just enough to verify
// the phase end-to-end. Phase 7 replaces this with the verbatim
// prototype/portal.html port.

export const metadata: Metadata = { title: "Your account — L'Essence Pilates" };

export const dynamic = 'force-dynamic';

const REASON_LABEL: Record<LedgerReason, string> = {
  weekly_grant: 'Weekly credits',
  pack_purchase: 'Pack purchase',
  casual_purchase: 'Casual class',
  intro_purchase: 'Intro offer',
  booking_spend: 'Class booked',
  waitlist_promote_spend: 'Waitlist spot',
  cancel_refund: 'Credit returned',
  expiry: 'Credits expired',
  admin_adjust: 'Adjustment',
};

const melDate = (d: Date) => DateTime.fromJSDate(d).setZone(MEL).toFormat('ccc d LLL');
const melDateTime = (d: Date) => DateTime.fromJSDate(d).setZone(MEL).toFormat('d LLL, h:mma');

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function PortalPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/portal');
  const params = await searchParams;
  const welcome = params.welcome === '1' || params.redirect_status === 'succeeded';

  const [membership, balance, ledger] = await Promise.all([
    getMembership(user.id),
    getBalance(user.id),
    getLedger(user.id),
  ]);

  const firstName = user.name.split(' ')[0];

  return (
    <main className="pg-portal app-view">
      <span className="kicker">Member portal · placeholder until opening</span>
      <h1>Hello, {firstName}.</h1>
      {welcome && !membership && <WelcomeWatch waiting />}
      {welcome && membership && (
        <p role="status">Welcome. Your membership is live — the details are below.</p>
      )}

      <section aria-label="Credits">
        <h2>Credits</h2>
        <p className="balance">
          {balance} <small>credit{balance === 1 ? '' : 's'}</small>
        </p>
        <p className="note">
          Booking spends 1 credit. Cancel up to 12 h before and it comes back.
        </p>
      </section>

      <section aria-label="Membership">
        <h2>Membership</h2>
        {membership ? (
          <>
            <p>
              {membership.plan.name} · ${(membership.plan.weeklyPriceCents / 100).toFixed(0)}/wk ·{' '}
              {membership.status.replace('_', ' ')}
            </p>
            {membership.status === 'pending_presale' && (
              <p className="note">Founding membership — first debit Monday 5 October.</p>
            )}
            {membership.status === 'active' && membership.currentPeriodEnd && (
              <p className="note">
                Renews {melDate(membership.currentPeriodEnd)}
                {membership.cancelAt ? ` · ends ${melDate(membership.cancelAt)}` : ''}
              </p>
            )}
            {membership.status === 'frozen' && membership.frozenUntil && (
              <p className="note">Frozen until {melDate(membership.frozenUntil)}. Billing and weekly credits are paused.</p>
            )}
            {membership.status === 'past_due' && (
              <p className="note">
                Your last payment didn&rsquo;t go through. Booking still works; we&rsquo;ve emailed
                a one-tap card-update link.
              </p>
            )}
            {membership.status === 'cancelled' && (
              <p className="note">
                Cancelled. Your credits and history stay — rejoin any time from{' '}
                <Link href="/membership">membership</Link>.
              </p>
            )}
            <MembershipActions status={membership.status} cancelAt={membership.cancelAt?.toISOString() ?? null} />
          </>
        ) : (
          <p>
            No membership yet. <Link href="/checkout?plan=two">Start one</Link> — or buy credits
            below.
          </p>
        )}
      </section>

      <section aria-label="Buy credits">
        <h2>Casual &amp; packs</h2>
        <BuyCredits />
      </section>

      <section aria-label="Credits ledger">
        <h2>Ledger</h2>
        {ledger.length === 0 ? (
          <p className="note">Nothing yet. Credits and bookings will appear here.</p>
        ) : (
          <table className="ledger">
            <tbody>
              {ledger.map((row) => (
                <tr key={row.seq}>
                  <td className="when">{melDateTime(row.createdAt)}</td>
                  <td>{REASON_LABEL[row.reason]}</td>
                  <td className="num">{row.delta > 0 ? `+${row.delta}` : row.delta}</td>
                  <td className="num">{row.balanceAfter}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <p className="signout">
        <SignOutLink />
      </p>
    </main>
  );
}
