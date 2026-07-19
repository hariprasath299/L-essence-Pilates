import '../prisma/load-env';
import { stripe } from '../src/server/lib/stripe';

// `pnpm tsx scripts/stripe-webhook-endpoint.ts <url>` — creates the Stripe
// webhook endpoint for the deployed app, replacing any existing endpoint at
// the same URL (the signing secret is only issued at creation, so re-running
// rotates it). Prints the signing secret — and nothing else — to stdout so it
// can be piped into `vercel env add STRIPE_WEBHOOK_SECRET production --force`
// without landing in a terminal scrollback. Everything human goes to stderr.
// Re-run against the live-mode key at launch.

async function main(): Promise<void> {
  const url = process.argv[2];
  if (!url?.startsWith('https://')) throw new Error('usage: stripe-webhook-endpoint.ts <https-url>');

  const existing = await stripe().webhookEndpoints.list({ limit: 100 });
  for (const endpoint of existing.data) {
    if (endpoint.url === url) {
      await stripe().webhookEndpoints.del(endpoint.id);
      console.error(`replaced existing endpoint ${endpoint.id}`);
    }
  }

  const endpoint = await stripe().webhookEndpoints.create({
    url,
    // Must match the cases handled in src/app/api/webhooks/stripe/route.ts.
    enabled_events: [
      'setup_intent.succeeded',
      'invoice.paid',
      'invoice.payment_failed',
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'payment_intent.succeeded',
    ],
    description: "L'Essence — presale + billing webhooks",
  });
  console.error(`created ${endpoint.id} for ${url}`);
  if (!endpoint.secret) throw new Error('Stripe returned no signing secret');
  process.stdout.write(endpoint.secret);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
