import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { db } from '@/server/lib/db';
import { logEvent } from '@/server/lib/log';
import { stripe } from '@/server/lib/stripe';
import {
  handleCardUpdateSetupSucceeded,
  handleInvoicePaid,
  handleInvoicePaymentFailed,
  handleSubscriptionCreated,
  handleSubscriptionDeleted,
  handleSubscriptionUpdated,
} from '@/server/services/billing';
import { confirmClaim } from '@/server/services/presale';
import { fulfillPurchase } from '@/server/services/purchases';

// Stripe is the only caller; auth is the signature over the raw body. State
// changes happen here and only here — client-side "success" is never trusted.
// Idempotency: the event id goes into WebhookEvent before any work (unique
// constraint); a redelivered event is acked without reprocessing. If our own
// processing fails, the row is removed and we 500 so Stripe redelivers.
//
// Go-live checklist (Stripe Dashboard, not code):
//   Settings → Billing → Automations → Smart Retries: configure ONE retry,
//   3 days after the failure — the dunning email promises exactly that.

export async function POST(req: Request) {
  const started = Date.now();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get('stripe-signature');
  if (!secret || !signature) {
    logEvent('webhook', { outcome: 'unsigned' });
    return NextResponse.json({ error: 'Missing webhook signature.' }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(await req.text(), signature, secret);
  } catch {
    logEvent('webhook', { outcome: 'bad-signature' });
    return NextResponse.json({ error: 'Webhook signature verification failed.' }, { status: 400 });
  }

  try {
    await db.webhookEvent.create({ data: { id: event.id, type: event.type } });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      logEvent('webhook', { eventId: event.id, type: event.type, outcome: 'duplicate' });
      return NextResponse.json({ received: true, duplicate: true });
    }
    logEvent('webhook', { eventId: event.id, type: event.type, outcome: 'not-recorded' });
    console.error('webhook: could not record event', error);
    return NextResponse.json({ error: 'Could not record event.' }, { status: 500 });
  }

  try {
    switch (event.type) {
      case 'setup_intent.succeeded': {
        const intent = event.data.object as Stripe.SetupIntent;
        if (intent.metadata?.purpose === 'card_update') {
          await handleCardUpdateSetupSucceeded(intent);
        } else {
          await confirmClaim(intent.id);
        }
        break;
      }
      case 'invoice.paid':
        await handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;
      case 'invoice.payment_failed':
        await handleInvoicePaymentFailed(event.data.object as Stripe.Invoice);
        break;
      case 'customer.subscription.created':
        await handleSubscriptionCreated(event.data.object as Stripe.Subscription);
        break;
      case 'customer.subscription.updated':
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;
      case 'customer.subscription.deleted':
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;
      case 'payment_intent.succeeded':
        await fulfillPurchase(event.data.object as Stripe.PaymentIntent);
        break;
      default:
        logEvent('webhook', {
          eventId: event.id,
          type: event.type,
          outcome: 'unhandled',
          ms: Date.now() - started,
        });
        return NextResponse.json({ received: true });
    }
    logEvent('webhook', {
      eventId: event.id,
      type: event.type,
      outcome: 'processed',
      ms: Date.now() - started,
    });
    return NextResponse.json({ received: true });
  } catch (error) {
    // our failure: forget the event so Stripe's retry gets a clean run
    logEvent('webhook', {
      eventId: event.id,
      type: event.type,
      outcome: 'failed',
      ms: Date.now() - started,
      error: String(error),
    });
    console.error(`webhook: processing ${event.type} (${event.id}) failed`, error);
    await db.webhookEvent.deleteMany({ where: { id: event.id } });
    return NextResponse.json({ error: 'Processing failed.' }, { status: 500 });
  }
}
