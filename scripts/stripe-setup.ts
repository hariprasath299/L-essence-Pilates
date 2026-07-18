import '../prisma/load-env';
import type Stripe from 'stripe';
import { PlanCode } from '../src/generated/prisma/enums';
import { db } from '../src/server/lib/db';
import { stripe } from '../src/server/lib/stripe';

// One-time Stripe catalogue setup (`pnpm stripe:setup`), idempotent via
// lookup_keys: re-running finds existing prices instead of duplicating them.
// All prices AUD, GST-inclusive (tax_behavior: 'inclusive'), amounts in cents.
// Recurring price ids are written onto Plan.stripePriceId; one-off ids are
// printed for the src/server/lib/stripe-prices.ts config map.

type CatalogueEntry = {
  lookupKey: string;
  productId: string; // stable custom id — makes product creation idempotent too
  productName: string;
  unitAmountCents: number;
  recurring?: { interval: 'week' };
  planCode?: PlanCode; // recurring plans mirror onto the Plan table
};

const CATALOGUE: CatalogueEntry[] = [
  // Recurring weekly memberships (MASTER-PROMPT §4; founding presale variant)
  { lookupKey: 'one', productId: 'plan_one', productName: 'One a week', unitAmountCents: 3200, recurring: { interval: 'week' }, planCode: PlanCode.one },
  { lookupKey: 'two', productId: 'plan_two', productName: 'Two a week', unitAmountCents: 5600, recurring: { interval: 'week' }, planCode: PlanCode.two },
  { lookupKey: 'unlimited', productId: 'plan_unlimited', productName: 'Unlimited', unitAmountCents: 8900, recurring: { interval: 'week' }, planCode: PlanCode.unlimited },
  { lookupKey: 'founding_two', productId: 'plan_founding_two', productName: 'Two a week — founding', unitAmountCents: 4200, recurring: { interval: 'week' }, planCode: PlanCode.founding_two },
  // One-off purchases (packs, casual, intro — used from Phase 5)
  { lookupKey: 'casual', productId: 'oneoff_casual', productName: 'Casual class', unitAmountCents: 3800 },
  { lookupKey: 'pack_5', productId: 'oneoff_pack_5', productName: '5-class pack', unitAmountCents: 17500 },
  { lookupKey: 'pack_10', productId: 'oneoff_pack_10', productName: '10-class pack', unitAmountCents: 33000 },
  { lookupKey: 'intro', productId: 'oneoff_intro', productName: 'Intro — 3 classes', unitAmountCents: 4500 },
];

async function ensureProduct(entry: CatalogueEntry): Promise<Stripe.Product> {
  try {
    return await stripe().products.retrieve(entry.productId);
  } catch (error) {
    if ((error as Stripe.errors.StripeError).code !== 'resource_missing') throw error;
    return stripe().products.create({ id: entry.productId, name: entry.productName });
  }
}

async function ensurePrice(entry: CatalogueEntry): Promise<Stripe.Price> {
  const existing = await stripe().prices.list({ lookup_keys: [entry.lookupKey], limit: 1 });
  if (existing.data[0]) return existing.data[0];

  const product = await ensureProduct(entry);
  return stripe().prices.create({
    product: product.id,
    lookup_key: entry.lookupKey,
    currency: 'aud',
    unit_amount: entry.unitAmountCents,
    tax_behavior: 'inclusive',
    ...(entry.recurring ? { recurring: entry.recurring } : {}),
  });
}

async function main(): Promise<void> {
  const oneOff: Record<string, string> = {};

  for (const entry of CATALOGUE) {
    const price = await ensurePrice(entry);
    if (entry.planCode) {
      await db.plan.update({
        where: { code: entry.planCode },
        data: { stripePriceId: price.id },
      });
      console.log(`recurring  ${entry.lookupKey.padEnd(14)} ${price.id}  → Plan.stripePriceId`);
    } else {
      oneOff[entry.lookupKey] = price.id;
      console.log(`one-off    ${entry.lookupKey.padEnd(14)} ${price.id}`);
    }
  }

  console.log('\nPaste into src/server/lib/stripe-prices.ts:\n');
  console.log(`export const ONE_OFF_PRICE_IDS = {`);
  for (const [key, id] of Object.entries(oneOff)) {
    console.log(`  ${key}: '${id}',`);
  }
  console.log(`} as const;`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
