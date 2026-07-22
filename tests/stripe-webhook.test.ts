import { existsSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Webhook route behavior: signature gate, WebhookEvent insert-or-skip
// idempotency, and the retry contract (processing failure forgets the event
// so Stripe's redelivery gets a clean run). Stripe signature verification and
// the presale service are mocked; WebhookEvent rows are real, so this suite
// is DB-gated like the others.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.STRIPE_WEBHOOK_SECRET ??= 'whsec_test';

const hasDb = Boolean(process.env.DATABASE_URL);

const constructEventAsync = vi.fn();
vi.mock('@/server/lib/stripe', () => ({
  STRIPE_API_VERSION: 'test',
  stripe: () => ({ webhooks: { constructEventAsync } }),
}));

const confirmClaim = vi.fn();
vi.mock('@/server/services/presale', () => ({ confirmClaim }));

// every handler the route dispatches to, so a replay can be watched per type
const handlers = {
  handleCardUpdateSetupSucceeded: vi.fn(),
  handleInvoicePaid: vi.fn(),
  handleInvoicePaymentFailed: vi.fn(),
  handleSubscriptionCreated: vi.fn(),
  handleSubscriptionUpdated: vi.fn(),
  handleSubscriptionDeleted: vi.fn(),
};
vi.mock('@/server/services/billing', () => handlers);

const fulfillPurchase = vi.fn();
vi.mock('@/server/services/purchases', () => ({ fulfillPurchase }));

const allMocks = () => [confirmClaim, fulfillPurchase, ...Object.values(handlers)];

const EVENT_PREFIX = `evt_p4test_${Date.now()}`;
let eventCounter = 0;
const nextEventId = () => `${EVENT_PREFIX}_${++eventCounter}`;

const post = async () => {
  const { POST } = await import('../src/app/api/webhooks/stripe/route');
  return POST(
    new Request('http://localhost/api/webhooks/stripe', {
      method: 'POST',
      body: '{}',
      headers: { 'stripe-signature': 'sig' },
    }),
  );
};

describe.skipIf(!hasDb)('stripe webhook (integration — requires DATABASE_URL)', () => {
  beforeEach(() => {
    for (const mock of allMocks()) mock.mockReset().mockResolvedValue(undefined);
    constructEventAsync.mockReset();
  });

  afterAll(async () => {
    const { db } = await import('../src/server/lib/db');
    await db.webhookEvent.deleteMany({ where: { id: { startsWith: EVENT_PREFIX } } });
    await db.$disconnect();
  }, 120_000);

  it(
    'rejects a request whose signature does not verify',
    async () => {
      constructEventAsync.mockRejectedValue(new Error('bad signature'));
      const res = await post();
      expect(res.status).toBe(400);
      expect(confirmClaim).not.toHaveBeenCalled();
    },
    120_000,
  );

  it(
    'the same event delivered twice settles the claim once',
    async () => {
      const id = nextEventId();
      constructEventAsync.mockResolvedValue({
        id,
        type: 'setup_intent.succeeded',
        data: { object: { id: 'seti_webhook_1' } },
      });

      const first = await post();
      expect(first.status).toBe(200);
      expect(confirmClaim).toHaveBeenCalledTimes(1);
      expect(confirmClaim).toHaveBeenCalledWith('seti_webhook_1');

      const second = await post();
      expect(second.status).toBe(200);
      expect(((await second.json()) as { duplicate?: boolean }).duplicate).toBe(true);
      expect(confirmClaim).toHaveBeenCalledTimes(1);
    },
    120_000,
  );

  it(
    'unhandled event types are acked and recorded without touching the presale service',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const id = nextEventId();
      constructEventAsync.mockResolvedValue({
        id,
        type: 'customer.updated',
        data: { object: { id: 'cus_whatever' } },
      });
      const res = await post();
      expect(res.status).toBe(200);
      expect(confirmClaim).not.toHaveBeenCalled();
      expect(await db.webhookEvent.findUnique({ where: { id } })).not.toBeNull();
    },
    120_000,
  );

  // PHASE-8 task 3: the money suite's replay contract. Stripe redelivers on
  // any non-2xx and at least once by design, so *every* handled type has to
  // survive a second delivery without moving money twice.
  const REPLAYS: {
    label: string;
    type: string;
    object: { id: string; metadata?: object };
    handlerOf: () => typeof confirmClaim;
    /** the route hands the presale path an id and everything else the object */
    arg?: unknown;
  }[] = [
      {
        label: 'setup_intent.succeeded (presale claim)',
        type: 'setup_intent.succeeded',
        object: { id: 'seti_replay_presale' },
        handlerOf: () => confirmClaim,
        arg: 'seti_replay_presale',
      },
      {
        label: 'setup_intent.succeeded (card update)',
        type: 'setup_intent.succeeded',
        object: { id: 'seti_replay_card', metadata: { purpose: 'card_update' } },
        handlerOf: () => handlers.handleCardUpdateSetupSucceeded,
      },
      {
        label: 'invoice.paid',
        type: 'invoice.paid',
        object: { id: 'in_replay_paid' },
        handlerOf: () => handlers.handleInvoicePaid,
      },
      {
        label: 'invoice.payment_failed',
        type: 'invoice.payment_failed',
        object: { id: 'in_replay_failed' },
        handlerOf: () => handlers.handleInvoicePaymentFailed,
      },
      {
        label: 'customer.subscription.created',
        type: 'customer.subscription.created',
        object: { id: 'sub_replay_created' },
        handlerOf: () => handlers.handleSubscriptionCreated,
      },
      {
        label: 'customer.subscription.updated',
        type: 'customer.subscription.updated',
        object: { id: 'sub_replay_updated' },
        handlerOf: () => handlers.handleSubscriptionUpdated,
      },
      {
        label: 'customer.subscription.deleted',
        type: 'customer.subscription.deleted',
        object: { id: 'sub_replay_deleted' },
        handlerOf: () => handlers.handleSubscriptionDeleted,
      },
      {
        label: 'payment_intent.succeeded',
        type: 'payment_intent.succeeded',
        object: { id: 'pi_replay_purchase' },
        handlerOf: () => fulfillPurchase,
      },
    ];

  it.each(REPLAYS)(
    'replaying $label runs its handler once and no other',
    async ({ type, object, handlerOf, arg }) => {
      const id = nextEventId();
      constructEventAsync.mockResolvedValue({ id, type, data: { object } });
      const handler = handlerOf();

      const first = await post();
      expect(first.status).toBe(200);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(arg ?? expect.objectContaining({ id: object.id }));

      const second = await post();
      expect(second.status).toBe(200);
      expect(((await second.json()) as { duplicate?: boolean }).duplicate).toBe(true);
      expect(handler).toHaveBeenCalledTimes(1);

      for (const other of allMocks()) {
        if (other !== handler) expect(other).not.toHaveBeenCalled();
      }
    },
    120_000,
  );

  it(
    'a processing failure forgets the event so the retry can succeed',
    async () => {
      const { db } = await import('../src/server/lib/db');
      const id = nextEventId();
      constructEventAsync.mockResolvedValue({
        id,
        type: 'setup_intent.succeeded',
        data: { object: { id: 'seti_webhook_retry' } },
      });

      confirmClaim.mockRejectedValueOnce(new Error('transient'));
      const failed = await post();
      expect(failed.status).toBe(500);
      expect(await db.webhookEvent.findUnique({ where: { id } })).toBeNull();

      const retried = await post();
      expect(retried.status).toBe(200);
      expect(confirmClaim).toHaveBeenCalledTimes(2);
      expect(await db.webhookEvent.findUnique({ where: { id } })).not.toBeNull();
    },
    120_000,
  );
});
