# Phase 5 — Billing + credits engine

**Objective:** memberships purchasable, weekly grants flowing from Stripe webhooks through the append-only ledger, packs/casual/intro purchasable, freeze/cancel self-service, dunning. The presale conversion on 5 Oct also lands here.
**Prerequisites:** Phase 4 committed and deployed.
**Decision gate:** read PROJECT-STATE.md *Open questions #1* (billing anchor). If still unresolved, implement **Default A — renew weekly on signup day** — and log it in the deviation log.
**Scope guard:** no booking. Checkout page is built functional here; the full portal UI is Phase 7 — a minimal `/portal` placeholder showing balance, ledger, and membership is enough to verify this phase.

## Tasks

1. **Ledger service** (`src/server/services/credits.ts`) — the heart of the system:
   - Every function takes a Prisma transaction client; callers own the transaction. First statement inside any credit-mutating transaction: `SELECT pg_advisory_xact_lock(hashtext(<userId>))` — this serializes all ledger writes per user so `balanceAfter` can never interleave.
   - `grantCredits(tx, userId, amount, source, expiresAt)` → `CreditGrant` (+`remaining`) plus ledger row (+amount, correct `balanceAfter`).
   - `spendCredit(tx, userId, reason, bookingId?)` → decrement the grant with the **earliest `expiresAt`** (nulls last) that has `remaining > 0`; ledger −1. Throw typed `InsufficientCredits` at zero.
   - `refundCredit(tx, userId, bookingId)` → +1 onto the original grant if it hasn't expired, otherwise a new grant `source: refund` expiring now+14d; ledger row either way.
   - `expireCredits(tx, userId?)` → every grant past `expiresAt` with `remaining > 0`: zero it, ledger −remaining `reason: expiry`.
   - `getBalance(userId)` → latest `balanceAfter` (0 if no rows).
   - **Property test:** random interleavings of grant/spend/refund/expire across concurrent workers → final balance equals the delta sum, `balanceAfter` is monotonic-consistent per row, never negative.
2. **Membership checkout** — `/checkout?plan=one|two|unlimited` per MASTER-PROMPT §3.13:
   - Step 1 account (inline create, or "Sign in instead" via `?next=`; signed-in shows "Signed in as X — Not you?"). Step 2 Stripe Payment Element. Sticky order summary with plan, $/wk, credit detail, "Due today", fine print. Button: "Pay $56 — start membership" (amount per plan).
   - Server: create the subscription with `payment_behavior: 'default_incomplete'` and `save_default_payment_method: 'on_subscription'`, return the invoice's PaymentIntent `client_secret` for the Element. Default A: no anchor override — cycles run weekly from signup. (Monday-anchor alternative if the client overrides: `billing_cycle_anchor` = next Monday 00:00 Melbourne with prorated first invoice and adjusted button copy.)
   - Success → `/portal` welcome state (placeholder ok this phase).
3. **Webhook expansion** (same idempotent handler):
   - `invoice.paid` → resolve membership by subscription id → tx: advisory lock → if plan has `weeklyCredits` and membership not frozen: `grantCredits(weeklyCredits, weekly, +14d)`; sync `currentPeriodEnd`; status `active`.
   - `customer.subscription.created` where a schedule id matches a `pending_presale` membership → attach subscription id, status `active`, claim → `converted`. (This is the 5 Oct presale conversion — no special cron needed.)
   - `customer.subscription.updated` / `deleted` → sync status, `currentPeriodEnd`, `cancelAt`; deleted → `cancelled`.
   - `invoice.payment_failed` → status `past_due` (**booking stays enabled** per spec); create `ActionToken` purpose `card_update` (7-day expiry); email the one-tap link. Document in the file header of the webhook route: Stripe Dashboard smart-retry must be configured to **one retry after 3 days** (dashboard setting — add to go-live checklist).
4. **Packs / casual / intro** — `POST /api/purchases` creates a PaymentIntent for the one-off price (metadata: userId + product). On `payment_intent.succeeded`: intro → 3 credits / 14d; pack_5 → 5 / 3 months; pack_10 → 10 / 6 months; casual → 1 credit. Casual validity is unspecified in the spec — default **1 month** and record in the deviation log for client confirmation.
5. **Freeze** — service + routes: free, max 2 per calendar year, min 1 week, max 6 weeks cumulative (validate against `freezesUsedThisYear` / `freezeWeeksUsedTotal`); Stripe `pause_collection: { behavior: 'mark_uncharged', resumes_at }`; membership `frozen` + `frozenUntil`; grants suppressed (belt: the `invoice.paid` guard; braces: paused collection produces no invoices). Resume path included.
6. **Cancel** — `cancel_at_period_end: true`; membership shows `cancelAt`; effective end of paid week; on the deletion webhook → `cancelled`. Credits and history are never deleted — returning members keep both.
7. **Card-update page** — `/account/card?token=` works **without login** via the signed single-use token: Payment Element on a SetupIntent, sets the new default payment method on customer + subscription, marks token used.
8. **Crons** — add daily `credit-expiry` to `vercel.json` (calls `expireCredits` for all users, ledgered).

## Tests

Grant-on-invoice idempotency (replayed event → one grant) · FIFO spend across mixed expiries · expiry job ledger correctness · freeze validation matrix (3rd freeze, 5-day freeze, 7th cumulative week → all rejected) · dunning token single-use + expiry · the ledger property test above.

## Acceptance criteria

Test-mode E2E: join Two-a-week → 2 credits appear with a ledger entry and correct expiry · buy a 5-pack → +5 · freeze → next cycle grants nothing · cancel → `cancelAt` end of paid week · failed-payment card (`4000 0000 0000 0341`) → past_due + working one-tap update link. Tests + build green.

## Checkpoint

Update PROJECT-STATE.md (resolve/record the anchor decision; next → PHASE-6), commit `"phase 5: billing + credits"`. Stop.
