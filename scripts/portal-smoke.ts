/**
 * Phase 7 acceptance: the member journey through the portal's own wiring.
 *
 * The phase file asks for "signup → checkout → credits → book → cancel →
 * ledger reflects", clickable on a phone-sized viewport. Checkout is Stripe's
 * and was walked in Phase 5 (scripts/billing-smoke.ts); what is new here is the
 * portal UI, so this drives exactly the requests its buttons issue — the same
 * cookie, the same endpoints — and reads the rendered portal back between each
 * step to prove the screens reflect the ledger.
 *
 * It cannot use the seeded timetable: the studio opens 5 Oct 2026 and the
 * booking window is 14 days (members) / 7 days (casual), so no real session is
 * bookable yet. It creates its own class inside the window and removes it,
 * the fixture pattern the Phase 6 tests already use.
 *
 * Usage:  pnpm dev   (in another terminal)
 *         pnpm smoke:portal [baseUrl]
 */

import { existsSync } from 'node:fs';
import { DateTime } from 'luxon';

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) process.loadEnvFile(envFile);

const MEL = 'Australia/Melbourne';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const EMAIL = 'portal-smoke@lessence.test';
const FIXTURE_CLASS = 'P7 Portal Smoke';
const FIXTURE_INSTRUCTOR = 'P7 Portal Smoke Instructor';

let failures = 0;

function check(label: string, ok: boolean, detail = '') {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

async function main() {
  const { db } = await import('../src/server/lib/db');
  const { hash } = await import('../src/server/lib/password');
  const { randomBytes } = await import('node:crypto');
  const { grantCredits, getBalance } = await import('../src/server/services/credits');

  const cleanup = async () => {
    const user = await db.user.findUnique({ where: { email: EMAIL } });
    if (user) {
      await db.creditLedger.deleteMany({ where: { userId: user.id } });
      await db.booking.deleteMany({ where: { userId: user.id } });
      await db.waitlistEntry.deleteMany({ where: { userId: user.id } });
      await db.creditGrant.deleteMany({ where: { userId: user.id } });
      await db.authSession.deleteMany({ where: { userId: user.id } });
      await db.user.delete({ where: { id: user.id } });
    }
    const classType = await db.classType.findUnique({ where: { name: FIXTURE_CLASS } });
    if (classType) {
      await db.classSession.deleteMany({ where: { classTypeId: classType.id } });
      await db.classType.delete({ where: { id: classType.id } });
    }
    await db.instructor.deleteMany({ where: { name: FIXTURE_INSTRUCTOR } });
  };

  await cleanup();

  try {
    console.log(`\nPortal smoke against ${BASE}\n`);

    // —— fixtures: a member holding credits, and a class inside the window ——
    const classType = await db.classType.create({ data: { name: FIXTURE_CLASS } });
    const instructor = await db.instructor.create({ data: { name: FIXTURE_INSTRUCTOR } });
    // Two classes, because the Book tab and the cancel window want different
    // things: the tab lists *today* (MASTER-PROMPT §3.14), while a refundable
    // cancel needs to be more than 12 h out.
    const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000); // inside the 7-day casual window
    const session = await db.classSession.create({
      data: { classTypeId: classType.id, instructorId: instructor.id, startsAt, capacity: 12 },
    });
    const soon = DateTime.now().setZone(MEL).plus({ hours: 2 });
    const soonIsToday = soon.hasSame(DateTime.now().setZone(MEL), 'day');
    await db.classSession.create({
      data: {
        classTypeId: classType.id,
        instructorId: instructor.id,
        startsAt: soon.toUTC().toJSDate(),
        capacity: 12,
      },
    });
    const password = randomBytes(24).toString('base64url'); // never printed
    const user = await db.user.create({
      data: { name: 'Smoke Member', email: EMAIL, passwordHash: await hash(password), phone: '0400 000 000' },
    });
    await db.$transaction(async (tx) => {
      await grantCredits(tx, user.id, 3, 'intro', new Date(Date.now() + 14 * 86_400_000));
    });
    // Sign in over HTTP rather than minting a session here: a deployed target
    // has its own TOKEN_PEPPER, so a locally minted token would be a stranger's.
    const signIn = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE },
      body: JSON.stringify({ email: EMAIL, password }),
    });
    const session_ = signIn.headers.getSetCookie().find((c) => c.startsWith('session='));
    if (!session_) throw new Error(`sign-in failed: ${signIn.status}`);
    const cookie = { Cookie: session_.split(';')[0] };
    const post = (path: string, body?: unknown) =>
      fetch(`${BASE}${path}`, {
        method: 'POST',
        headers: { ...cookie, 'content-type': 'application/json', origin: BASE },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const portal = async (path = '/portal') => (await fetch(`${BASE}${path}`, { headers: cookie })).text();

    console.log('1 · credits granted, portal shows them');
    check('balance is 3 in the ledger', (await getBalance(user.id)) === 3);
    const dash = await portal();
    check('dashboard renders the balance numeral', /class="num">3</.test(dash));
    check('dashboard names the member', dash.includes('Smoke Member') || dash.includes('Smoke'));

    console.log("\n2 · the Book screen offers today's classes");
    const bookScreen = await portal('/portal?go=book');
    check(
      'the credit note is present, verbatim',
      bookScreen.includes('Booking spends 1 credit. Cancel up to 12 h before and it comes back.'),
    );
    if (soonIsToday) {
      check("today's class appears on the Book screen", bookScreen.includes(FIXTURE_CLASS));
      check('spots left shown', /12 spots/.test(bookScreen));
    } else {
      console.log('  skip  today\'s-class checks — it is past 22:00 in Melbourne, so "now + 2 h" is tomorrow');
    }

    console.log('\n3 · book — the request the Book button issues');
    const booked = await post('/api/bookings', { sessionId: session.id });
    check('POST /api/bookings → 200', booked.status === 200, `got ${booked.status}`);
    check('one credit spent', (await getBalance(user.id)) === 2);
    const afterBook = await portal();
    check('dashboard numeral now 2', /class="num">2</.test(afterBook));
    check('the class is the next class', afterBook.includes(FIXTURE_CLASS));

    // The Bookings tab is client state, so only the initial screen is in the
    // HTML. The deadline it prints comes straight from this read model.
    console.log('\n4 · the cancel deadline behind the Bookings tab');
    const { listMyBookings } = await import('../src/server/services/booking');
    const mine = await listMyBookings(user.id);
    const upcoming = mine.upcoming.find((b) => b.sessionId === session.id);
    check('the booking is upcoming', upcoming !== undefined);
    check(
      'cancel-by is exactly 12 h before the class',
      upcoming !== undefined &&
        Date.parse(upcoming.cancelBy) === startsAt.getTime() - 12 * 60 * 60 * 1000,
    );
    check('it is marked as having spent a credit', upcoming?.spentCredit === true);

    console.log('\n5 · cancel ≥12 h out — the credit comes back');
    const cancelled = await post(`/api/bookings/${session.id}/cancel`);
    check('POST cancel → 200', cancelled.status === 200, `got ${cancelled.status}`);
    check('balance restored to 3', (await getBalance(user.id)) === 3);

    console.log('\n6 · the ledger tells the whole story');
    const { getLedger } = await import('../src/server/services/billing');
    const ledger = await getLedger(user.id);
    const reasons = ledger.map((r) => `${r.reason}:${r.delta}:${r.balanceAfter}`);
    check(
      'ledger reads refund(+1→3), spend(−1→2), grant(+3→3)',
      reasons[0] === 'cancel_refund:1:3' &&
        reasons[1] === 'booking_spend:-1:2' &&
        reasons[2] === 'intro_purchase:3:3',
      reasons.slice(0, 3).join(' | '),
    );
    const ledgerScreen = await portal();
    check('portal renders the restored balance', /class="num">3</.test(ledgerScreen));

    console.log('\n7 · the portal refuses a stranger');
    const anon = await fetch(`${BASE}/portal`, { redirect: 'manual' });
    check('anonymous /portal → 307 to login', anon.status === 307, `got ${anon.status}`);
    const noOrigin = await fetch(`${BASE}/api/bookings`, {
      method: 'POST',
      headers: { ...cookie, 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ sessionId: session.id }),
    });
    check('cross-origin booking → 403', noOrigin.status === 403, `got ${noOrigin.status}`);
  } finally {
    await cleanup();
  }

  console.log(
    failures === 0
      ? '\nSMOKE PASS — signup state → credits → book → cancel → ledger, through the portal’s own endpoints.\n'
      : `\nSMOKE FAILED — ${failures} check(s) above.\n`,
  );
  process.exitCode = failures === 0 ? 0 : 1;
}

void main();
