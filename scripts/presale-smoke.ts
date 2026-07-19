import '../prisma/load-env';
import { randomBytes } from 'node:crypto';
import { PresaleStatus } from '../src/generated/prisma/enums';
import { db } from '../src/server/lib/db';
import { stripe } from '../src/server/lib/stripe';

// `pnpm tsx scripts/presale-smoke.ts <base-url> [--keep]` — the Phase 4
// acceptance walkthrough against a deployed URL: signup → startClaim →
// server-side SetupIntent confirm with Stripe's test card → wait for Stripe to
// deliver setup_intent.succeeded to the deployment's webhook → assert the
// claim confirmed with a sequence, the counter moved, and the subscription
// schedule exists. Cleans up after itself (schedule, customer, DB rows) unless
// --keep is passed. Requires DATABASE_URL/STRIPE_SECRET_KEY for the same
// environment the deployment uses. Test mode only: refuses a live key.

const TIMEOUT_MS = 90_000;

function fail(message: string): never {
  throw new Error(`SMOKE FAIL: ${message}`);
}

async function main(): Promise<void> {
  const base = process.argv[2]?.replace(/\/$/, '');
  const keep = process.argv.includes('--keep');
  if (!base?.startsWith('http')) throw new Error('usage: presale-smoke.ts <base-url> [--keep]');
  if (!process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')) {
    throw new Error('refusing to run: STRIPE_SECRET_KEY is not a test-mode key');
  }

  const email = `presale-smoke-${Date.now()}@lessence.test`;
  const password = randomBytes(12).toString('hex');
  const origin = { Origin: base };

  const before = (await (await fetch(`${base}/api/presale/status`)).json()) as {
    confirmed: number;
  };
  console.log(`counter before: ${before.confirmed} confirmed`);

  // new visitor → account
  const signupRes = await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...origin },
    body: JSON.stringify({ name: 'Presale Smoke', email, password }),
  });
  if (signupRes.status !== 201) fail(`signup ${signupRes.status}: ${await signupRes.text()}`);
  const cookie = signupRes.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  if (!cookie.includes('session=')) fail('signup set no session cookie');
  console.log(`signed up ${email}`);

  // claim → SetupIntent
  const claimRes = await fetch(`${base}/api/presale/claim`, {
    method: 'POST',
    headers: { Cookie: cookie, ...origin },
  });
  if (claimRes.status !== 200) fail(`startClaim ${claimRes.status}: ${await claimRes.text()}`);
  const { clientSecret } = (await claimRes.json()) as { clientSecret: string };
  const setupIntentId = clientSecret.split('_secret')[0];
  if (!setupIntentId.startsWith('seti_')) fail(`unexpected client secret shape`);
  console.log(`claim started, ${setupIntentId} pending`);

  // card saved (server-side confirm = same event Stripe emits for the Payment
  // Element; the deployment's webhook receives the real delivery)
  await stripe().setupIntents.confirm(setupIntentId, { payment_method: 'pm_card_visa' });
  console.log('setup intent confirmed with test card; waiting for webhook…');

  const deadline = Date.now() + TIMEOUT_MS;
  let sequence: number | null = null;
  while (Date.now() < deadline) {
    const { claim } = (await (
      await fetch(`${base}/api/presale/claim`, { headers: { Cookie: cookie } })
    ).json()) as { claim: { status: string; sequence: number | null } | null };
    if (claim?.status === PresaleStatus.confirmed) {
      sequence = claim.sequence;
      break;
    }
    if (claim && claim.status !== PresaleStatus.pending_card) fail(`claim became ${claim.status}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (sequence == null) fail(`webhook did not confirm the claim within ${TIMEOUT_MS / 1000}s`);
  console.log(`confirmed: founding member #${sequence}`);

  // counter decrements
  const after = (await (await fetch(`${base}/api/presale/status`)).json()) as {
    confirmed: number;
    remaining: number;
  };
  if (after.confirmed !== before.confirmed + 1) {
    fail(`counter ${before.confirmed} → ${after.confirmed}, expected +1`);
  }
  console.log(`counter after: ${after.confirmed} confirmed, ${after.remaining} remaining`);

  // membership + schedule
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const membership = await db.membership.findUniqueOrThrow({ where: { userId: user.id } });
  if (!membership.stripeScheduleId) fail('membership has no stripeScheduleId');
  const schedule = await stripe().subscriptionSchedules.retrieve(membership.stripeScheduleId);
  if (schedule.status !== 'not_started') fail(`schedule status ${schedule.status}`);
  console.log(
    `membership ${membership.status}, schedule ${schedule.id} (${schedule.phases.length} phases, starts ${new Date((schedule.phases[0].start_date as number) * 1000).toISOString()})`,
  );

  if (keep) {
    console.log('--keep: leaving test claim in place');
    return;
  }

  // cleanup: this was a rehearsal, not founding member #N
  await stripe().subscriptionSchedules.cancel(schedule.id);
  if (user.stripeCustomerId) await stripe().customers.del(user.stripeCustomerId);
  await db.membership.delete({ where: { id: membership.id } });
  await db.presaleClaim.delete({ where: { userId: user.id } });
  await db.user.delete({ where: { id: user.id } });
  const final = (await (await fetch(`${base}/api/presale/status`)).json()) as {
    confirmed: number;
  };
  if (final.confirmed !== before.confirmed) fail(`cleanup left counter at ${final.confirmed}`);
  console.log(`cleaned up; counter back to ${final.confirmed} confirmed`);
}

main()
  .then(() => {
    console.log('SMOKE PASS');
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
