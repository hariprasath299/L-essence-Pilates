# Phase 4 — Presale vertical slice (deploys to production)

**Objective:** the founding-membership presale live on Vercel: `/presale` with live counter, $0-today card save via Stripe SetupIntent, atomic 1–100 sequencing, confirmation email, refund guard — wrapped in a minimal but real marketing shell. Target: production by end of August.
**Prerequisites:** Phase 3 committed; Stripe **test** keys in `.env.local`; Resend domain verifying in parallel (console fallback fine for dev).
**Scope guard:** no recurring billing engine, no credits, no booking. Founding members' subscriptions are *scheduled*, not billed, in this phase.

## Product facts (from MASTER-PROMPT — binding)

First 100 members · Two-a-week at **$42/wk locked 12 months** (vs $56) · founding rate persists while continuously subscribed · **$0 today**, card saved, first debit **Mon 5 Oct** · automatic full refund if not open by **1 Nov** · live counter ("37 of 100 remaining") + progress meter · page flips to sold out at 100.

## Tasks

1. **`scripts/stripe-setup.ts`** (`pnpm stripe:setup`, idempotent via `lookup_key`s): products + prices in AUD, `tax_behavior: 'inclusive'` —
   - Recurring weekly: `one` $32, `two` $56, `unlimited` $89, `founding_two` $42.
   - One-off: casual $38, pack_5 $175, pack_10 $330, intro $45.
   - Write recurring price ids onto `Plan.stripePriceId`; print the one-off ids for a `src/server/lib/stripe-prices.ts` config map.
2. **`src/server/lib/stripe.ts`** — configured client, pinned `apiVersion`.
3. **Presale service** (`src/server/services/presale.ts`):
   - `getStatus()` → `{ confirmed, remaining, soldOut }` from confirmed-claim count.
   - `startClaim(userId)` → reject if sold out or user already has a claim; create/reuse Stripe Customer (store id on User); create SetupIntent (`usage: 'off_session'`); create `PresaleClaim` `pending_card`; return `client_secret`.
   - `confirmClaim(setupIntentId)` — called **only from the webhook**, in a `Serializable` transaction with retry-on-conflict:
     a. count confirmed; if ≥ 100 → status `missed_out`, send the "missed the hundred" email (on-voice, apologetic, no exclamation marks), stop.
     b. else `sequence = max(sequence)+1` (unique constraint is the backstop), status `confirmed`, set the SetupIntent's payment method as the customer's default.
     c. create a **Subscription Schedule**: `start_date = 2026-10-05T00:00:00 Australia/Melbourne` (convert to UTC), phase 1 = `founding_two` price × 52 weekly iterations, phase 2 = standard `two` price ongoing. Store `stripeScheduleId` on a `Membership` row with status `pending_presale`, `founding: true`.
     d. confirmation email: their number ("Founding member #37 of 100"), $0 today, first debit 5 Oct, refund promise, link to `/legal`.
   - `expireStaleClaims()` — `pending_card` older than 24h → delete (frees the funnel; safe, nothing was charged).
4. **Webhook** `POST /api/webhooks/stripe`: raw body, verify signature, `WebhookEvent` insert-or-skip idempotency, then switch — this phase handles `setup_intent.succeeded` (→ `confirmClaim`) and logs-and-acks everything else. Always 200 after recording; throw → 500 only on our own failures so Stripe retries.
5. **Pages** (copy + structure ported **verbatim** from `prototype/`; nav per MASTER-PROMPT §3 with transparent-over-hero variant):
   - `/presale` — counter + meter (poll `GET /api/presale/status` every ~15s), founding terms, flow: inline account create (or "Sign in instead" with `?next=/presale`) → Stripe Payment Element bound to the SetupIntent → success state with sequence number. Sold-out state per prototype.
   - `/` minimal shell (hero with placeholder-video slot + scrim, intro-offer anchor `#intro`, closing CTA — sections that exist in the prototype), `/contact`, `/legal`. Other nav links may point to stubs labeled "opening 5 October" for now; Phase 7 replaces them.
6. **Refund guard cron** — `vercel.json`: `regions: ["syd1"]`, cron `0 21 * * *` (≈ 08:00 Melbourne) → `GET /api/cron/presale-refund-guard`, guarded by `Authorization: Bearer CRON_SECRET`. Logic: if today ≥ 1 Nov Melbourne **and** `AppSetting.studio_opened_at` unset → for every confirmed claim: cancel the schedule/subscription, refund any invoices already charged since 5 Oct, mark `refunded`, send the refund email. Also call `expireStaleClaims()` daily. Script `scripts/mark-open.ts` sets `studio_opened_at` (owner UI arrives later).
7. **Deploy** — Vercel project: env vars, Sydney region, Stripe webhook endpoint (test mode) pointed at the deployment, `pnpm seed` against Neon prod. Smoke-test the full claim flow in test mode on the deployed URL.

## Tests

Sequence allocation under concurrency (spawn ~20 parallel `confirmClaim`s against a near-full state → no duplicates, no >100); webhook idempotency (same event twice → one claim); sold-out gate at both `startClaim` and `confirmClaim`; status math; schedule payload shape (mock Stripe).

## Acceptance criteria

Full test-mode walkthrough on the **deployed** URL: new visitor → account → card saved → counter decrements → email received (Resend) → claim + schedule visible in Stripe test dashboard. Tests + build green.

## Checkpoint

Update PROJECT-STATE.md (record the deployed URL + webhook config; next → PHASE-5), commit `"phase 4: presale slice live"`. Stop.
