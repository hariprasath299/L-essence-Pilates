import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { db } from '@/server/lib/db';
import { stripe } from '@/server/lib/stripe';
import { confirmClaim } from '@/server/services/presale';

// Stripe is the only caller; auth is the signature over the raw body. State
// changes happen here and only here — client-side "success" is never trusted.
// Idempotency: the event id goes into WebhookEvent before any work (unique
// constraint); a redelivered event is acked without reprocessing. If our own
// processing fails, the row is removed and we 500 so Stripe redelivers.

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get('stripe-signature');
  if (!secret || !signature) {
    return NextResponse.json({ error: 'Missing webhook signature.' }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(await req.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: 'Webhook signature verification failed.' }, { status: 400 });
  }

  try {
    await db.webhookEvent.create({ data: { id: event.id, type: event.type } });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return NextResponse.json({ received: true, duplicate: true });
    }
    console.error('webhook: could not record event', error);
    return NextResponse.json({ error: 'Could not record event.' }, { status: 500 });
  }

  try {
    switch (event.type) {
      case 'setup_intent.succeeded':
        await confirmClaim((event.data.object as Stripe.SetupIntent).id);
        break;
      default:
        console.log(`webhook: acked unhandled event ${event.type} (${event.id})`);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    // our failure: forget the event so Stripe's retry gets a clean run
    console.error(`webhook: processing ${event.type} (${event.id}) failed`, error);
    await db.webhookEvent.deleteMany({ where: { id: event.id } });
    return NextResponse.json({ error: 'Processing failed.' }, { status: 500 });
  }
}
