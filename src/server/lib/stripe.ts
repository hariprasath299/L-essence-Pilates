import Stripe from 'stripe';

// Single configured Stripe client, API version pinned to the one this SDK
// ships types for — upgrades happen by bumping the SDK, not by drifting to
// whatever the account default is. Lazy so `pnpm build`/tests run without env.
export const STRIPE_API_VERSION = '2026-06-24.dahlia' as const;

let client: Stripe | undefined;

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error('STRIPE_SECRET_KEY is not set. Put the Stripe secret key in .env.local.');
  }
  return (client ??= new Stripe(key, { apiVersion: STRIPE_API_VERSION }));
}
