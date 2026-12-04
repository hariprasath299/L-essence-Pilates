import { DateTime } from 'luxon';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/lib/session';
import { MEL } from '@/server/lib/time';
import { getLedger, getMembership, getPaymentMethod } from '@/server/services/billing';
import { listMyBookings, listSessions } from '@/server/services/booking';
import { getBalance, nextExpiry } from '@/server/services/credits';
import { getHealthNote } from '@/server/services/health-notes';
import { PortalApp, type PortalData } from './portal-app';
import './portal.css';

// The member portal (prototype/portal.html, MASTER-PROMPT §3.14): this server
// half signs the visitor in (or bounces to /login, which carries the
// prototype's sign-in screen copy) and assembles every read model; the client
// half renders the phone column and its screens.

export const metadata: Metadata = { title: "Member portal — L'Essence Pilates" };

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function PortalPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await getCurrentUser();
  if (!user) {
    const back = params.go === 'book' ? '/portal?go=book' : '/portal';
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }

  // One instant for the whole payload: the client renders every "has it
  // started / is it past the 12h line" decision against this, so its view and
  // the server's upcoming/past split can never disagree mid-hydration.
  const now = DateTime.now().setZone(MEL);
  const todayStart = now.startOf('day');
  const todayEnd = todayStart.endOf('day');

  const [membership, balance, ledger, bookings, expiry, note, today] = await Promise.all([
    getMembership(user.id),
    getBalance(user.id),
    getLedger(user.id),
    listMyBookings(user.id),
    nextExpiry(user.id),
    getHealthNote(user.id),
    listSessions(todayStart.toUTC().toJSDate(), todayEnd.toUTC().toJSDate(), user.id),
  ]);

  // the card panel is decoration, not state — a Stripe hiccup must not take
  // the portal down with it
  const card = await getPaymentMethod(user.id).catch(() => null);

  const todayKey = todayStart.toFormat('yyyy-LL-dd');
  const grantedToday = ledger
    .filter(
      (r) =>
        r.delta > 0 &&
        // a refund hands back a credit that was already counted, it grants nothing
        r.reason !== 'cancel_refund' &&
        DateTime.fromJSDate(r.createdAt).setZone(MEL).toFormat('yyyy-LL-dd') === todayKey,
    )
    .reduce((sum, r) => sum + r.delta, 0);
  const fresh =
    bookings.upcoming.length === 0 && bookings.past.length === 0 && grantedToday > 0;

  const data: PortalData = {
    now: now.toJSDate().toISOString(),
    user: { name: user.name, email: user.email, phone: user.phone ?? null },
    balance,
    expiry: expiry ? { count: expiry.count, expiresAt: expiry.expiresAt.toISOString() } : null,
    grantedToday,
    fresh,
    membership: membership
      ? {
          planName: membership.plan.name,
          spendless: membership.plan.weeklyCredits === null,
          weeklyPriceCents: membership.plan.weeklyPriceCents,
          status: membership.status,
          currentPeriodEnd: membership.currentPeriodEnd?.toISOString() ?? null,
          cancelAt: membership.cancelAt?.toISOString() ?? null,
          frozenUntil: membership.frozenUntil?.toISOString() ?? null,
          startedAt: membership.startedAt?.toISOString() ?? null,
        }
      : null,
    today,
    upcoming: bookings.upcoming,
    past: bookings.past,
    ledger: ledger.map((r) => ({
      seq: r.seq,
      delta: r.delta,
      reason: r.reason,
      balanceAfter: r.balanceAfter,
      createdAt: r.createdAt.toISOString(),
      session: r.session
        ? { classType: r.session.classType, startsAt: r.session.startsAt.toISOString() }
        : null,
    })),
    card,
    note: note
      ? {
          text: note.text,
          consentVersion: note.consentVersion,
          consentedAt: note.consentedAt.toISOString(),
        }
      : null,
    welcome: params.welcome === '1' || params.redirect_status === 'succeeded',
    initialScreen: params.go === 'book' ? 'book' : 'dash',
  };

  return <PortalApp data={data} />;
}
