# CLAUDE.md — L'Essence Pilates

Production web app for a reformer Pilates studio in Northcote, Melbourne. Real auth, real Postgres, real Stripe money. Built phase-by-phase; this file is always in force.

## Sources of truth (in conflict, higher wins for its domain)

1. **`MASTER-PROMPT.md`** — product behavior, business rules, data model, prices, dates. Do not reinterpret it; if something is ambiguous, record the interpretation in PROJECT-STATE.md.
2. **`prototype/`** — exported Claude Design HTML. Authoritative for visual system, markup patterns, and **copy, which is ported verbatim — never paraphrased, never "improved."** <!-- If the prototype export lives elsewhere, change this path here only. -->
3. **`phases/PHASE-N-*.md`** — the only work authorized in a session is the current phase.
4. **`PROJECT-STATE.md`** — current status, decision log, deviations, next step. Read it at session start; update it at every checkpoint.

## Locked decisions (do not revisit)

- Hosting: **Vercel** (Sydney `syd1` functions) · DB: **Neon Postgres** `ap-southeast-2` · Jobs: **Vercel Cron** hitting secret-protected route handlers · Email: **Resend**.
- One Next.js repo (App Router, TypeScript strict). No separate API service. No tRPC. No server actions on any path touching credits or Stripe.
- Layering: business logic lives in **`src/server/services/`** as pure TypeScript (testable without HTTP). Route handlers in **`app/api/*`** are thin: parse → Zod-validate → call service → serialize. UI never imports Prisma directly.
- Package manager **pnpm**. Tests **Vitest**. ORM **Prisma**. Validation **Zod**. Time **Luxon**. Hashing **@node-rs/argon2**. Payments **stripe** (official SDK).

## Non-negotiable engineering rules

- **Money is integers.** All amounts in cents, AUD, GST-inclusive. Never floats.
- **Credits move only through the ledger service**, inside a database transaction, writing an append-only `CreditLedger` row with `balanceAfter`. Balance is read from the ledger head — never recomputed ad hoc, never stored on User. No exceptions, including seeds and admin scripts.
- **Stripe webhooks are idempotent**: verify signature, insert the event id into `WebhookEvent` first (unique constraint), skip if already present. Never trust client-side success — state changes on webhooks only.
- **Time:** store UTC (`timestamptz`) everywhere; render and compute "local" (booking windows, one-per-day, timetable) in `Australia/Melbourne` via Luxon. Never do date string math. DST changes Sun 4 Oct 2026 — the day before opening; tests must cover it.
- **Secrets:** only via env. `.env*` is gitignored. Never print env values, never hardcode keys, never commit `.env.local`. All required vars documented in `.env.example`.
- **Every phase ships tests for its money/credit paths.** `pnpm test` and `pnpm build` must be green before a checkpoint.
- **Copy discipline:** marketing copy comes from `prototype/` or MASTER-PROMPT.md word-for-word. Voice for any genuinely new strings (errors, emails): plain, honest, lightly wry, no exclamation marks.
- **Accessibility:** visible `:focus-visible` (2px gold outline, offset 2px), `aria-current` on nav, labels on every field, 44px+ touch targets, 48px min-height buttons in app views.
- **Design system:** the "Classical" system in MASTER-PROMPT.md §2 is binding — color as stroke not fill, hairline rules, Cormorant Garamond over Lora, tabular numerals on standing figures.

## Workflow

- Session start: read `PROJECT-STATE.md`, open the current phase file, continue from *Next step*. (`/resume` does this.)
- **One phase per session. Never start work from a later phase**, even if "it would be quick."
- Checkpoint ritual (end of phase, or `/checkpoint` any time): tests + build green → update PROJECT-STATE.md (status, decisions made, deviations, precise next step a cold session could execute) → `git add -A && git commit -m "phase N: <summary>"` → stop.
- Anything deviating from MASTER-PROMPT.md or a phase file gets a one-line entry in PROJECT-STATE.md's *Deviation log* with the reason.

## Commands

```bash
pnpm dev                 # local dev server
pnpm build               # production build (must pass at checkpoints)
pnpm test                # vitest (must pass at checkpoints)
pnpm lint
pnpm prisma migrate dev  # create/apply migration locally
pnpm seed                # seed instructors, class types, plans, timetable
pnpm stripe:setup        # one-time: create Stripe products/prices (Phase 4)
stripe listen --forward-to localhost:3000/api/webhooks/stripe   # local webhooks
```

## Environment variables (registry — keep `.env.example` in sync)

```
DATABASE_URL, DIRECT_URL                 # Neon pooled + direct
STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
RESEND_API_KEY, EMAIL_FROM               # e.g. "L'Essence Pilates <hello@lessence.com.au>"
NEXT_PUBLIC_APP_URL
CRON_SECRET                              # bearer token checked by /api/cron/*
TOKEN_PEPPER                             # extra secret mixed into action-token hashing
HEALTH_NOTE_ENC_KEY                      # 32-byte base64 (Phase 8)
```
