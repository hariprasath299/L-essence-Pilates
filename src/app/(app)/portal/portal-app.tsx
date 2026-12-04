'use client';

import { DateTime } from 'luxon';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { LedgerReason, MembershipStatus } from '@/generated/prisma/enums';
import type { CardView } from '@/server/services/billing';
import type { MyBookingView, SessionView } from '@/server/services/booking';
import { BuyCredits, CardUpdate, WelcomeWatch } from './portal-actions';

// Client half of the member portal (prototype/portal.html, MASTER-PROMPT
// §3.14). The prototype ships one <div class="screen"> per view and toggles
// .on; here the screen is state and the tab bar is rendered once as the
// column's last child. Copy is the prototype's, verbatim — the new strings are
// only the ones it never had (errors, health-note editing, empty states past
// the two it does show).

const MEL = 'Australia/Melbourne';

type Screen =
  | 'dash'
  | 'book'
  | 'bookings'
  | 'account'
  | 'ledger'
  | 'membership'
  | 'payment'
  | 'profile';

export type PortalData = {
  /** The instant the payload was built — every time comparison renders against
   *  this, never against a fresh Date.now() during render. */
  now: string;
  user: { name: string; email: string; phone: string | null };
  balance: number;
  expiry: { count: number; expiresAt: string } | null;
  grantedToday: number;
  fresh: boolean;
  membership: {
    planName: string;
    spendless: boolean;
    weeklyPriceCents: number;
    status: MembershipStatus;
    currentPeriodEnd: string | null;
    cancelAt: string | null;
    frozenUntil: string | null;
    startedAt: string | null;
  } | null;
  today: SessionView[];
  upcoming: MyBookingView[];
  past: MyBookingView[];
  ledger: {
    seq: number;
    delta: number;
    reason: LedgerReason;
    balanceAfter: number;
    createdAt: string;
    session: { classType: string; startsAt: string } | null;
  }[];
  card: CardView | null;
  note: { text: string; consentVersion: number; consentedAt: string } | null;
  welcome: boolean;
  initialScreen: 'dash' | 'book';
};

type Membership = NonNullable<PortalData['membership']>;

// —— formatting (every instant is rendered in Melbourne, never parsed by hand) ——

const mel = (iso: string) => DateTime.fromISO(iso).setZone(MEL);
const hhmm = (iso: string) => mel(iso).toFormat('H:mm'); // 12:15
const dayHhmm = (iso: string) => mel(iso).toFormat('ccc H:mm'); // Thu 6:00
const dayDate = (iso: string) => mel(iso).toFormat('ccc d LLL'); // Sun 26 Jul
const fullDate = (iso: string) => mel(iso).toFormat('d LLL yyyy'); // 14 Jun 2026
const weekday = (iso: string) => mel(iso).toFormat('ccc'); // Mon
const money = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;

const spots = (n: number) => `${n} ${n === 1 ? 'spot' : 'spots'}`;
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const REASON_LABEL: Record<LedgerReason, string> = {
  weekly_grant: 'weekly grant',
  pack_purchase: 'pack purchase',
  casual_purchase: 'casual purchase',
  intro_purchase: 'intro purchase',
  booking_spend: 'class booked',
  waitlist_promote_spend: 'waitlist place taken',
  cancel_refund: 'class cancelled',
  expiry: 'credit expired',
  admin_adjust: 'studio adjustment',
};

async function postJson(url: string, body?: unknown, method = 'POST') {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: res.ok, error: data.error };
}

/** "renews Mon $56" — the member's own renewal day, never a hardcoded Monday. */
function renewalClause(m: Membership | null): string | null {
  if (!m || m.status === 'cancelled' || m.cancelAt || !m.currentPeriodEnd) return null;
  return `renews ${weekday(m.currentPeriodEnd)} ${money(m.weeklyPriceCents)}`;
}

// —— shell ——

export function PortalApp({ data }: { data: PortalData }) {
  const [screen, setScreen] = useState<Screen>(data.initialScreen);
  const [pending, setPending] = useState(0);

  // The server payload is the truth. The optimistic delta only bridges the gap
  // between a tap and the refresh that follows it, so it clears as soon as a
  // new balance or ledger head arrives.
  const serverKey = `${data.balance}:${data.ledger[0]?.seq ?? 0}`;
  const seen = useRef(serverKey);
  useEffect(() => {
    if (seen.current !== serverKey) {
      seen.current = serverKey;
      setPending(0);
    }
  }, [serverKey]);

  const balance = Math.max(0, data.balance + pending);
  // An active unlimited membership books without touching the ledger, so there
  // is nothing to decrement optimistically. (Frozen unlimited pays in credits.)
  const spendsCredit = !(
    data.membership &&
    data.membership.spendless &&
    data.membership.status === 'active'
  );

  return (
    <div className="pg-portal app-view">
      <div className="phone">
        {screen === 'dash' && (
          <DashScreen data={data} balance={balance} onGo={setScreen} />
        )}
        {screen === 'book' && (
          <BookScreen
            data={data}
            spendsCredit={spendsCredit}
            onOptimistic={(d) => setPending((p) => p + d)}
          />
        )}
        {screen === 'bookings' && <BookingsScreen data={data} />}
        {screen === 'account' && <AccountScreen data={data} onGo={setScreen} />}
        {screen === 'ledger' && <LedgerScreen data={data} balance={balance} onGo={setScreen} />}
        {screen === 'membership' && <MembershipScreen data={data} onGo={setScreen} />}
        {screen === 'payment' && <PaymentScreen data={data} onGo={setScreen} />}
        {screen === 'profile' && <ProfileScreen data={data} onGo={setScreen} />}
        <TabBar screen={screen} onGo={setScreen} />
      </div>
    </div>
  );
}

const TABS = [
  { key: 'dash', label: 'Home' },
  { key: 'book', label: 'Book' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'account', label: 'Account' },
] as const;

// The four Account sub-screens keep the Account tab lit, as in the prototype.
const TAB_FOR: Record<Screen, (typeof TABS)[number]['key']> = {
  dash: 'dash',
  book: 'book',
  bookings: 'bookings',
  account: 'account',
  ledger: 'account',
  membership: 'account',
  payment: 'account',
  profile: 'account',
};

function TabBar({ screen, onGo }: { screen: Screen; onGo: (s: Screen) => void }) {
  const active = TAB_FOR[screen];
  return (
    <nav className="tabbar" aria-label="Portal">
      {TABS.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-current={active === t.key ? 'true' : undefined}
          onClick={() => onGo(t.key)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}

function BackLink({ onGo }: { onGo: (s: Screen) => void }) {
  return (
    <span className="kicker">
      <a
        href="#account"
        style={{ textDecoration: 'none' }}
        onClick={(e) => {
          e.preventDefault();
          onGo('account');
        }}
      >
        ← Account
      </a>
    </span>
  );
}

// —— Home ——

function DashScreen({
  data,
  balance,
  onGo,
}: {
  data: PortalData;
  balance: number;
  onGo: (s: Screen) => void;
}) {
  const first = data.user.name.split(' ')[0];
  const hour = mel(data.now).hour;
  const partOfDay = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const greeting =
    data.welcome && data.membership
      ? `Welcome, ${first} — membership active`
      : `${partOfDay}, ${first}`;

  const renews = renewalClause(data.membership);
  let expiryLine: string | null = null;
  if (data.fresh) {
    expiryLine = `${data.grantedToday} credits granted today${renews ? ` · ${renews}` : ''}`;
  } else if (data.expiry) {
    const { count, expiresAt } = data.expiry;
    expiryLine = `${count} expire${count === 1 ? 's' : ''} ${dayDate(expiresAt)}${
      renews ? ` · membership ${renews}` : ''
    }`;
  } else if (renews) {
    expiryLine = `Membership ${renews}`;
  }

  const [next, ...rest] = data.upcoming;

  return (
    <div className="screen">
      <span className="kicker">{greeting}</span>
      <div className="balance">
        <span className="num">{balance}</span>
        <span className="lbl">credits</span>
      </div>
      {expiryLine && <p className="expiry">{expiryLine}</p>}
      {data.welcome && !data.membership && <WelcomeWatch waiting />}
      <hr className="rule" />
      <span className="kicker">Next class</span>
      {next ? (
        <>
          <div className="item">
            <div>
              <p className="c">
                {next.classType} · {dayHhmm(next.startsAt)}
              </p>
              <p className="who">{next.instructor}</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => onGo('bookings')}>
              Details
            </button>
          </div>
          {rest.length > 0 && (
            <>
              <span className="kicker" style={{ marginTop: 'var(--leading)' }}>
                Upcoming
              </span>
              {rest.map((b) => (
                <div className="item" key={b.sessionId}>
                  <div>
                    <p className="c">
                      {b.classType} · {dayHhmm(b.startsAt)}
                    </p>
                    <p className="who">{b.instructor}</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onGo('bookings')}
                  >
                    Details
                  </button>
                </div>
              ))}
            </>
          )}
        </>
      ) : (
        <p>
          {balance > 0 ? (
            'Nothing booked yet — your credits are ready.'
          ) : (
            <>
              Nothing booked yet, and no credits to book with. The intro offer, packs and
              memberships are on the <a href="/pricing">pricing page</a>.
            </>
          )}
        </p>
      )}
      <div className="stack">
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={() => onGo('book')}
        >
          Book a class
        </button>
      </div>
    </div>
  );
}

// —— Book ——

function BookScreen({
  data,
  spendsCredit,
  onOptimistic,
}: {
  data: PortalData;
  spendsCredit: boolean;
  onOptimistic: (delta: number) => void;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const now = Date.parse(data.now);
  const today = mel(data.now);
  const rows = data.today.filter((s) => Date.parse(s.startsAt) > now);

  async function act(session: SessionView, kind: 'book' | 'join' | 'leave') {
    setBusyId(session.id);
    setError(null);
    // Optimistic spend: the numeral drops the moment the tap lands, and comes
    // straight back if the server says no.
    const optimistic = kind === 'book' && spendsCredit;
    if (optimistic) onOptimistic(-1);

    const res =
      kind === 'book'
        ? await postJson('/api/bookings', { sessionId: session.id })
        : kind === 'join'
          ? await postJson('/api/waitlist/join', { sessionId: session.id })
          : await postJson('/api/waitlist/leave', { sessionId: session.id });

    if (!res.ok) {
      if (optimistic) onOptimistic(1);
      setError(res.error ?? 'That did not go through. Try again.');
      setBusyId(null);
      return;
    }
    setBusyId(null);
    router.refresh();
  }

  return (
    <div className="screen">
      <span className="kicker">{today.toFormat('cccc d LLLL')}</span>
      <h1>Book a class</h1>
      <div className="stack" style={{ gap: 0, marginTop: 'var(--half)' }}>
        {rows.map((s) => {
          const booked = s.mine?.bookingStatus === 'booked';
          const waiting = s.mine?.waitlistPosition != null;
          const busy = busyId === s.id;
          return (
            <div className="item" key={s.id}>
              <div>
                <p className="c">
                  {s.classType} · {hhmm(s.startsAt)}
                </p>
                <p className="who">
                  {s.instructor} ·{' '}
                  {waiting
                    ? `waitlist #${s.mine?.waitlistPosition}`
                    : s.spotsLeft === 0
                      ? 'waitlist'
                      : spots(s.spotsLeft)}
                </p>
              </div>
              {booked ? (
                <button type="button" className="btn btn-secondary" disabled>
                  Booked
                </button>
              ) : waiting ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => act(s, 'leave')}
                >
                  {busy ? 'Leaving…' : 'Leave waitlist'}
                </button>
              ) : s.spotsLeft === 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => act(s, 'join')}
                >
                  {busy ? 'Joining…' : 'Waitlist'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => act(s, 'book')}
                >
                  {busy ? 'Booking…' : 'Book'}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p>
        {rows.length === 0 ? 'Nothing left today. ' : 'These are today\u2019s. '}
        The whole week is on the <Link href="/timetable">timetable</Link>.
      </p>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <p className="expiry" style={{ marginTop: 'var(--half)' }}>
        Booking spends 1 credit. Cancel up to 12 h before and it comes back.
      </p>
    </div>
  );
}

// —— Bookings ——

function BookingsScreen({ data }: { data: PortalData }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function cancelBooking(b: MyBookingView) {
    setBusyId(b.sessionId);
    setError(null);
    const res = await postJson(`/api/bookings/${b.sessionId}/cancel`);
    if (!res.ok) {
      setError(res.error ?? 'That cancellation did not go through. Try again.');
      setBusyId(null);
      return;
    }
    setBusyId(null);
    router.refresh();
  }

  return (
    <div className="screen">
      <span className="kicker">My bookings</span>
      <h1>Upcoming</h1>
      <div className="stack" style={{ gap: 0, marginTop: 'var(--half)' }}>
        {data.upcoming.map((b) => {
          const keepsCredit = Date.parse(data.now) < Date.parse(b.cancelBy);
          return (
            <div className="item" key={b.sessionId}>
              <div>
                <p className="c">
                  {b.classType} · {dayHhmm(b.startsAt)}
                </p>
                <p className="who">
                  {b.status === 'waitlisted'
                    ? 'On the waitlist — you keep the credit until a place opens'
                    : !b.spentCredit
                      ? 'Included in your membership'
                      : keepsCredit
                        ? `Cancel by ${dayHhmm(b.cancelBy)} to keep the credit`
                        : 'Past the 12 h line — cancelling forfeits the credit'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyId === b.sessionId}
                onClick={() => cancelBooking(b)}
              >
                {busyId === b.sessionId ? 'Cancelling…' : 'Cancel'}
              </button>
            </div>
          );
        })}
      </div>
      {data.upcoming.length === 0 && <p>No bookings yet. Your first class is one tap away.</p>}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {data.past.length > 0 && (
        <>
          <span className="kicker" style={{ marginTop: 'var(--leading)' }}>
            Past
          </span>
          {data.past.map((b) => (
            <div className="item" key={b.sessionId}>
              <div>
                <p className="c">
                  {b.classType} · {dayHhmm(b.startsAt)}
                </p>
                <p className="who">
                  {b.status === 'attended'
                    ? 'Attended'
                    : b.status === 'no_show'
                      ? 'Missed'
                      : 'Booked'}
                </p>
              </div>
              {b.spentCredit && <span className="t">−1 credit</span>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// —— Account ——

function AccountScreen({ data, onGo }: { data: PortalData; onGo: (s: Screen) => void }) {
  const router = useRouter();
  const m = data.membership;
  const renews = renewalClause(m);

  async function signOut() {
    await postJson('/api/auth/logout');
    router.push('/');
    router.refresh();
  }

  const rows: { title: string; who: string; screen: Screen }[] = [
    {
      title: 'Credits ledger',
      who: 'Every grant, spend, refund and expiry',
      screen: 'ledger',
    },
    {
      title: 'Membership',
      who: m
        ? `${m.planName}${renews ? ` · ${renews.replace(/ \$.*$/, '')}` : ''} · freeze or cancel`
        : 'No membership · the plans are on the site',
      screen: 'membership',
    },
    {
      title: 'Payment method',
      who: data.card
        ? `${titleCase(data.card.brand)} ···· ${data.card.last4} · update via Stripe`
        : 'No card on file · add one via Stripe',
      screen: 'payment',
    },
    {
      title: 'Profile & health notes',
      who: data.note
        ? `Consent v${data.note.consentVersion}, given ${fullDate(
            data.note.consentedAt,
          )} · shown only to instructors`
        : 'No notes on file · shown only to instructors',
      screen: 'profile',
    },
  ];

  return (
    <div className="screen">
      <span className="kicker">Account</span>
      <h1>{data.user.name}</h1>
      <div className="stack" style={{ gap: 0, marginTop: 'var(--half)' }}>
        {rows.map((r) => (
          <div className="item" key={r.title}>
            <div>
              <p className="c">{r.title}</p>
              <p className="who">{r.who}</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => onGo(r.screen)}>
              Open
            </button>
          </div>
        ))}
      </div>
      <div className="stack">
        <button type="button" className="btn btn-ghost btn-block" onClick={signOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}

// —— Credits ledger ——

function LedgerScreen({
  data,
  balance,
  onGo,
}: {
  data: PortalData;
  balance: number;
  onGo: (s: Screen) => void;
}) {
  return (
    <div className="screen">
      <BackLink onGo={onGo} />
      <h1>Credits ledger</h1>
      <p>
        {data.fresh
          ? 'Every grant, spend, refund and expiry. Newest first.'
          : `Why it says ${balance}, in full. Newest first.`}
      </p>
      <div className="stack" style={{ gap: 0, marginTop: 'var(--half)' }}>
        {data.ledger.map((r) => (
          <div className="item" key={r.seq}>
            <div>
              <p className="c">
                {r.delta > 0 ? '+' : '−'}
                {Math.abs(r.delta)} · {REASON_LABEL[r.reason]}
              </p>
              <p className="who">
                {dayDate(r.createdAt)}
                {r.session
                  ? ` · ${r.session.classType}, ${dayHhmm(r.session.startsAt)}`
                  : r.reason === 'weekly_grant' && data.membership
                    ? ` · ${data.membership.planName} membership`
                    : ''}
              </p>
            </div>
            <span className="t">bal {r.balanceAfter}</span>
          </div>
        ))}
      </div>
      {data.ledger.length === 0 && <p>Nothing has moved yet.</p>}
      <hr className="rule" />
      <span className="kicker">Buy credits</span>
      <BuyCredits />
    </div>
  );
}

// —— Membership ——

function MembershipScreen({ data, onGo }: { data: PortalData; onGo: (s: Screen) => void }) {
  const router = useRouter();
  const m = data.membership;
  const [weeks, setWeeks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(url: string, body?: unknown) {
    setBusy(true);
    setError(null);
    const res = await postJson(url, body);
    if (!res.ok) setError(res.error ?? 'That did not go through. Try again.');
    setBusy(false);
    router.refresh();
  }

  if (!m) {
    return (
      <div className="screen">
        <BackLink onGo={onGo} />
        <h1>Membership</h1>
        <p>
          No membership on this account — you are booking on credits. The plans are on the{' '}
          <Link href="/membership">membership page</Link>.
        </p>
      </div>
    );
  }

  const status =
    m.cancelAt != null
      ? `Cancelled. You’re paid to ${dayDate(m.cancelAt)} and can book until then. Your credits and history stay if you come back.`
      : m.status === 'frozen'
        ? `Frozen${m.frozenUntil ? ` to ${dayDate(m.frozenUntil)}` : ''}. No billing while frozen; unfreeze any time from here.`
        : m.status === 'past_due'
          ? 'Last charge did not go through. We retry once after 3 days — you keep booking as normal, and you can update the card from Payment method.'
          : null;

  return (
    <div className="screen">
      <BackLink onGo={onGo} />
      <h1>{m.planName}</h1>
      <p>
        {money(m.weeklyPriceCents)} billed weekly
        {m.currentPeriodEnd && !m.cancelAt ? ` · next charge ${dayDate(m.currentPeriodEnd)}` : ''}
        {m.startedAt ? ` · member since ${fullDate(m.startedAt)}` : ''}.
      </p>
      <div className="note">
        Freezing is free, twice a year, up to 6 weeks total. Frozen weeks aren&rsquo;t billed.
        Cancelling takes effect at the end of the paid week — no notice period, no exit fee.
      </div>
      {m.status === 'active' && !m.cancelAt && (
        <>
          <div className="row" style={{ marginTop: 'var(--leading)' }}>
            <label htmlFor="freeze-weeks" style={{ margin: 0 }}>
              Freeze for
            </label>
            <select
              id="freeze-weeks"
              className="input"
              value={weeks}
              onChange={(e) => setWeeks(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} week{n > 1 ? 's' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="stack">
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={busy}
              onClick={() => act('/api/membership/freeze', { weeks })}
            >
              Freeze from next week
            </button>
          </div>
        </>
      )}
      {m.status === 'frozen' && (
        <div className="stack">
          <button
            type="button"
            className="btn btn-secondary btn-block"
            disabled={busy}
            onClick={() => act('/api/membership/resume')}
          >
            Resume now
          </button>
        </div>
      )}
      {!m.cancelAt && m.status !== 'cancelled' && (
        <div className="stack">
          <button
            type="button"
            className="btn btn-ghost btn-block"
            disabled={busy}
            onClick={() => act('/api/membership/cancel')}
          >
            Cancel membership
          </button>
        </div>
      )}
      {status && <p className="expiry">{status}</p>}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// —— Payment method ——

function PaymentScreen({ data, onGo }: { data: PortalData; onGo: (s: Screen) => void }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const m = data.membership;
  const card = data.card;

  return (
    <div className="screen">
      <BackLink onGo={onGo} />
      <h1>Payment method</h1>
      <div className="item">
        <div>
          <p className="c">
            {card ? `${titleCase(card.brand)} ···· ${card.last4}` : 'No card on file'}
          </p>
          <p className="who">
            {card
              ? `Expires ${String(card.expMonth).padStart(2, '0')}/${String(card.expYear).slice(-2)}`
              : 'Add a card to keep the membership running'}
            {m?.currentPeriodEnd && !m.cancelAt
              ? ` · next charge ${dayDate(m.currentPeriodEnd)} · ${money(m.weeklyPriceCents)}`
              : ''}
          </p>
        </div>
        <CardUpdate
          onDone={() => {
            setSaved(true);
            router.refresh();
          }}
        />
      </div>
      {saved && (
        <p className="expiry" role="status">
          Card saved. It shows here as soon as Stripe confirms — a few seconds, usually.
        </p>
      )}
      <div className="note">
        Card details are held by Stripe, never by the studio. If a charge fails you keep booking as
        normal — we retry once after 3 days and email you a one-tap update link that works without
        signing in.
      </div>
    </div>
  );
}

// —— Profile & health notes ——

function ProfileScreen({ data, onGo }: { data: PortalData; onGo: (s: Screen) => void }) {
  const router = useRouter();
  const note = data.note;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note?.text ?? '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await postJson('/api/account/health-note', { text, consent });
    if (!res.ok) {
      setError(res.error ?? 'The note was not saved. Try again.');
      setBusy(false);
      return;
    }
    setBusy(false);
    setEditing(false);
    setConsent(false);
    router.refresh();
  }

  async function withdraw() {
    setBusy(true);
    setError(null);
    const res = await postJson('/api/account/health-note', undefined, 'DELETE');
    if (!res.ok) {
      setError(res.error ?? 'The note was not deleted. Try again.');
      setBusy(false);
      return;
    }
    setBusy(false);
    setRevoked(true);
    setText('');
    router.refresh();
  }

  return (
    <div className="screen">
      <BackLink onGo={onGo} />
      <h1>Profile</h1>
      <p>
        {data.user.name} · {data.user.email}
        {data.user.phone ? ` · ${data.user.phone}` : ''}
      </p>
      <hr className="rule" />
      <span className="kicker">Health &amp; injury notes</span>

      {note && !editing && (
        <div className="item">
          <div>
            <p className="c">{note.text}</p>
            <p className="who">Added {fullDate(note.consentedAt)}, by you</p>
          </div>
        </div>
      )}
      {!note && !editing && !revoked && (
        <p>
          Nothing on file. If an injury or condition changes how you should train, tell your
          instructors here.
        </p>
      )}

      {editing ? (
        <>
          <div className="stack">
            <div>
              <label htmlFor="note-text">Your note</label>
              <textarea
                id="note-text"
                className="input"
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                placeholder="Left shoulder — no overhead load"
              />
            </div>
          </div>
          <label className="consent-row" htmlFor="note-consent">
            <input
              id="note-consent"
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              I agree this note is shown to the instructors taking my classes, and to no one else,
              for no other purpose. (Consent v{note?.consentVersion ?? 2})
            </span>
          </label>
          <div className="stack">
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy || !consent || text.trim() === ''}
              onClick={save}
            >
              {busy ? 'Saving…' : 'Save notes'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-block"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setText(note?.text ?? '');
                setConsent(false);
              }}
            >
              Back
            </button>
          </div>
        </>
      ) : (
        <>
          {note && (
            <div className="note">
              <strong>Your consent, on record.</strong> You agreed on {fullDate(note.consentedAt)}{' '}
              (consent v{note.consentVersion}) that this note is shown to your instructors before
              class — and to no one else, for no other purpose. This is sensitive health
              information; withdrawing consent deletes the note everywhere within 24 hours and your
              instructors simply stop seeing it.
            </div>
          )}
          <div className="stack">
            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => {
                setRevoked(false);
                setEditing(true);
              }}
            >
              {note ? 'Edit notes — re-asks consent' : 'Add notes — asks consent'}
            </button>
            {note && (
              <button
                type="button"
                className="btn btn-ghost btn-block"
                disabled={busy}
                onClick={withdraw}
              >
                Withdraw consent &amp; delete notes
              </button>
            )}
          </div>
        </>
      )}

      {revoked && (
        <p className="expiry" role="status">
          Notes deleted. Your instructors no longer see them — tell them in person about anything
          that matters for your safety.
        </p>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
