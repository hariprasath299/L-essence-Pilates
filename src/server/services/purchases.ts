import { DateTime } from 'luxon';
import type Stripe from 'stripe';
import { GrantSource } from '../../generated/prisma/enums';
import { db } from '../lib/db';
import { HttpError } from '../lib/errors';
import { stripe } from '../lib/stripe';
import { grantCredits, lockLedger } from './credits';

// One-off purchases (phases/PHASE-5-billing-credits.md task 4): a
// PaymentIntent per purchase, credits granted only when Stripe reports
// payment_intent.succeeded. Amounts are MASTER-PROMPT §3.3 prices, integer
// cents, GST-inclusive. Casual validity is unspecified in the spec — default
// 1 month, recorded in the deviation log for client confirmation.

export const PURCHASE_KIND = 'lessence_purchase';

type ProductSpec = {
  name: string;
  amountCents: number;
  credits: number;
  validity: { days?: number; months?: number };
  source: GrantSource;
};

export const PRODUCTS = {
  casual: {
    name: 'Casual class',
    amountCents: 3800,
    credits: 1,
    validity: { months: 1 },
    source: GrantSource.casual,
  },
  pack_5: {
    name: '5-class pack',
    amountCents: 17500,
    credits: 5,
    validity: { months: 3 },
    source: GrantSource.pack_5,
  },
  pack_10: {
    name: '10-class pack',
    amountCents: 33000,
    credits: 10,
    validity: { months: 6 },
    source: GrantSource.pack_10,
  },
  intro: {
    name: 'Intro — 3 classes',
    amountCents: 4500,
    credits: 3,
    validity: { days: 14 },
    source: GrantSource.intro,
  },
} satisfies Record<string, ProductSpec>;

export type ProductKey = keyof typeof PRODUCTS;

export function isProductKey(value: string): value is ProductKey {
  return value in PRODUCTS;
}

export type PurchaseStart = { clientSecret: string; amountCents: number; name: string };

/** Create the PaymentIntent behind a one-off purchase. Nothing is granted here. */
export async function startPurchase(userId: string, product: ProductKey): Promise<PurchaseStart> {
  const spec = PRODUCTS[product];
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, 'Sign in to continue.');

  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe().customers.create({
      email: user.email,
      name: user.name,
      ...(user.phone ? { phone: user.phone } : {}),
      metadata: { userId: user.id },
    });
    customerId = customer.id;
    await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: customerId } });
  }

  const intent = await stripe().paymentIntents.create({
    amount: spec.amountCents,
    currency: 'aud',
    customer: customerId,
    payment_method_types: ['card'],
    description: spec.name,
    metadata: { kind: PURCHASE_KIND, userId: user.id, product },
  });
  if (!intent.client_secret) throw new HttpError(500, 'Stripe did not return a client secret.');
  return { clientSecret: intent.client_secret, amountCents: spec.amountCents, name: spec.name };
}

/**
 * payment_intent.succeeded — grant the purchased credits, exactly once: the
 * PaymentIntent id in the ledger note is the idempotency handle. Intents
 * without our metadata (e.g. subscription invoices) are ignored.
 */
export async function fulfillPurchase(intent: Stripe.PaymentIntent): Promise<void> {
  if (intent.metadata?.kind !== PURCHASE_KIND) return;
  const { userId, product } = intent.metadata;
  if (!userId || !product || !isProductKey(product)) {
    throw new Error(`purchases: payment_intent ${intent.id} has malformed purchase metadata`);
  }
  const spec = PRODUCTS[product];
  const expiresAt = DateTime.now().plus(spec.validity).toJSDate();

  await db.$transaction(async (tx) => {
    await lockLedger(tx, userId);
    const already = await tx.creditLedger.findFirst({
      where: { userId, note: intent.id },
      select: { id: true },
    });
    if (already) return;
    await grantCredits(tx, userId, spec.credits, spec.source, expiresAt, intent.id);
  });
}
