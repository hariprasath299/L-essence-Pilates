# PROJECT-STATE.md — L'Essence Pilates

The handoff brain. Updated at every checkpoint. A cold session (Claude Code after `/clear`, or Claude chat given this file) must be able to resume from here alone.

## Status

| Phase | Title | Status |
|---|---|---|
| 1 | Scaffold + design tokens | **complete** (2026-07-18) |
| 2 | Data layer (schema, migrations, seed) | **complete** (2026-07-18) |
| 3 | Auth (sessions, roles, reset) | **complete** (2026-07-18) |
| 4 | Presale vertical slice → **deploys to production** | not started |
| 5 | Billing + credits engine | not started |
| 6 | Booking engine | not started |
| 7 | Frontend completion (port prototype) | not started |
| 8 | Hardening + launch runbook | not started |

**Current phase:** 4
**Next step:** Execute `phases/PHASE-4-presale.md` from the top. Before/while starting: Stripe AU account with test-mode keys in `.env.local` (client is opening the account — still pending) and a Vercel project (Harry) are needed for this phase's production deploy; Resend can stay in console mode for local dev. (Optional hygiene, Harry: change `sslmode=require` → `sslmode=verify-full` in both `.env.local` URLs — same behavior today, silences pg's forward-compat warning.)

## Decision log

- 2026-07-18 · Infra: Vercel (syd1) + Neon `ap-southeast-2` + Vercel Cron + Resend. *(Harry)*
- 2026-07-18 · One Next.js repo; service layer in `src/server`; thin Zod-validated REST route handlers; no tRPC; no server actions on money paths. *(Harry)*
- 2026-07-18 · Presale is the first deployable milestone (vertical slice, live by end of August), ahead of billing/booking engines. *(Harry)*
- 2026-07-18 · Client will open their own Stripe AU account (in progress — has none today). Harry controls `lessence.com.au` DNS; Resend verification on him.
- 2026-07-18 · Founding $42/wk 12-month price lock implemented as a Stripe **Subscription Schedule**: phase 1 = founding price × 52 weeks starting 2026-10-05, phase 2 = standard two-a-week price. *(kit default)*
- 2026-07-18 · Phase 1 stack pins: Next.js 16.2.10 (App Router, Turbopack, TS strict), React 19.2.4, Vitest 4, Prisma 7.8, Stripe SDK 22, Zod 4, pnpm 11. `turbopack.root` pinned in `next.config.ts` (a stray lockfile in the user home dir otherwise misroots the workspace). *(Phase 1)*
- 2026-07-18 · Spacing scale interpreted as 7px quarter-steps of the 28px unit: `--space-N` = N×7px (N ∈ 1,2,3,4,6,8), so the prototype's `--space-3` = 21px. *(Phase 1 interpretation — phase file names only "28px/14px spacing scale as variables")*

## Open questions (resolve with Harry/client — defaults noted)

1. **Weekly billing anchor.** MASTER-PROMPT says grants land on a Monday anchor; portal copy says "membership renews Mon". Default implemented in Phase 5: **renew weekly on signup day** (simple, no prorated first invoice, "Pay $56" stays literally true) with portal copy showing the member's actual renewal day. Alternative if client insists on Mondays: `billing_cycle_anchor` = next Monday with a prorated first charge and adjusted checkout copy. Confirm before Phase 5.
2. **Class duration** isn't in the spec. Default: 50 minutes (display + calendar exports later). Confirm with client.
3. **Frozen members and existing credits.** Freeze pauses billing + grants; default interpretation: members may still *spend* credits they already hold while frozen. Confirm.

## External blockers

- Stripe account creation + AU verification (client, started ______)
- Resend domain verification for lessence.com.au (Harry)
- ~~Neon project created~~ — done 2026-07-18: `ap-southeast-2`, pooled + direct URLs in `.env.local`, `init` migration applied. (Two earlier credential mixups pointed at Supabase SG/SYD — always verify hostnames before stateful DB commands.) Vercel project remains (Harry, before Phase 4).
- ~~`phases/PHASE-2-data-layer.md` missing~~ — restored by Harry 2026-07-18 (16:27); heading and content verified as the Phase 2 spec.

## Deviation log

*(entries added whenever implementation departs from MASTER-PROMPT.md or a phase file — date · what · why)*

- 2026-07-18 · Kit repair: every `phases/*.md` filename mismatched its content (e.g. the Phase 4 spec was saved as `PHASE-1-scaffold (2).md`). Renamed all seven files to match their `# Phase N` headings so `/resume` and PROJECT-STATE.md references resolve to the correct spec. No file contents changed.
- 2026-07-18 · Kit repair: `.claude/commands/checkpoint.md` actually contained the `/resume` command text. Renamed it to `resume.md` and reconstructed `checkpoint.md` verbatim from the checkpoint ritual in CLAUDE.md §Workflow + PROJECT-STATE.md's checkpoint-history format.
- 2026-07-18 · **Prisma 7 adjustments to the Phase 2 schema spec** (under its own license: "adjust relation attribute syntax as Prisma requires, but keep every model, field, enum, and constraint" — all models/fields/enums/constraints kept exactly): (a) generator `prisma-client-js` no longer exists in Prisma 7 → `prisma-client` generator, output `src/generated/prisma` (gitignored; regenerated by `postinstall`/`build`); (b) v7 forbids `url`/`directUrl` in the schema datasource → CLI reads `DIRECT_URL` via `prisma.config.ts`, the runtime client uses the pooled `DATABASE_URL` through `@prisma/adapter-pg` in `src/server/lib/db.ts`; (c) explicit `@relation` fields added on both sides of every FK; (d) `pnpm seed` runs `tsx prisma/seed.ts` (also wired as Prisma's `migrations.seed`). Env var registry unchanged.
- 2026-07-18 · Seed-idempotency test is an integration test gated on `DATABASE_URL` (skips cleanly when absent) so `pnpm test` stays green without Neon access. It runs for real once `.env.local` exists.
- 2026-07-18 · Phase 3: dev seed users (one per role, password `dev-password`, `@lessence.test` emails) are created **only when `NODE_ENV !== 'production'`** — the phase file's seed task didn't scope creation, but seeding known-password logins into the production DB would be an obvious hole. The printout was already dev-only per spec.
- 2026-07-18 · Phase 3: `signup()` also accepts optional `phone` — the phase file signature named only name/email/password, but the prototype signup form has the Mobile field and `User.phone` exists in the schema.
- 2026-07-18 · Phase 3: the prototype has no `login.html` — `/login` copy is ported verbatim from `portal.html`'s sign-in screen; forgot/reset pages have no prototype source, so their strings are new (on-voice per CLAUDE.md).
- 2026-07-18 · Phase 3: sliding renewal extends the DB session row in any context, but Next only allows cookie writes in route handlers — after a renewal triggered by a page view, the cookie's own expiry catches up on the next API call.
- 2026-07-18 · Phase 3: commented out the placeholder `RESEND_API_KEY="re_replace_me"` in `.env.local` — a truthy placeholder routed reset emails into a failing real Resend call instead of the documented console fallback.
- 2026-07-18 · The prototype export ships **HTML only** — its base design-system assets (`styles.css`, `ds-base.js`, `image-slot.js`, `assets/photo.jpg`) were not exported; the pages consume `var(--color-*, --font-*, --space-*)` tokens with no definitions on disk. Per the Phase 1 fallback ("if the prototype ships literal ramp values, copy those" — it doesn't), ramps were generated in OKLCH from the §2 anchors. The generated values reproduce the contrast figures documented in the prototype's own CSS comments (accent on ground 3.02:1 vs its stated 3.0:1; accent-700 5.90:1 vs its stated ≈6.0:1 — kept §2's literal `#7a5623`). Component styles (`.btn*`, `.input`, `.card`, `.plate`) re-derived from MASTER-PROMPT §2 + the prototype's inline page CSS. If Harry can re-export the base stylesheet, diff it against `src/styles/globals.css` before Phase 7's verbatim port.

## Checkpoint history

*(appended by /checkpoint: date · phase · commit summary · what remains)*

- 2026-07-18 · Phase 3 (complete) · "phase 3: auth" — argon2id password lib; peppered sha256 tokens; DB-backed 30-day sessions with sliding renewal under 15 days; role guards (owner superset, staff accepts owner); signup/login/logout/request-reset/reset services with Zod + thin routes (same-origin CSRF assert on all mutating routes, 10/min in-memory rate limit on login + request-reset with Phase-8 TODO); on-system `/signup` `/login` `/forgot-password` `/reset-password` pages with validated `?next=`; reset email template with console fallback; dev seed users per role. 35/35 tests (15 new, incl. DB-gated session/reset integration), build + lint green. Manual E2E against dev server all green: signup → signed-in state → logout → wrong-pw/unknown-email parity → login → forgot → console link → reset (revokes sessions, single-use token) → login; cross-origin POST 403; `?next=https://evil.com` dropped from all links; 11th rapid login 429. Remains: Phase 4 (presale slice → production deploy) — blocked externally on Stripe account (client) + Vercel project (Harry).
- 2026-07-18 · Phase 2 (complete) · "phase 2: schema + seed" — `init` migration applied to Neon Sydney; live seed idempotent (3 class types, 3 instructors, 4 plans, 408 sessions / 12 weeks); integration tests against Neon green (idempotency + opening week: 34 sessions, Mon 5 Oct 06:00 = 2026-10-04T19:00:00Z, per-day 6/6/6/6/6/2/2); 20/20 tests, build + lint green. `pnpm prisma studio` available for eyeballing. Remains: Phase 3 (auth) onward; note applied init migration also sits on a scrap Supabase SG project Harry may delete.
- 2026-07-18 · Phase 2 (mid-phase) · "phase 2: schema + seed (code complete; migration pending Neon)" — full Prisma 7 schema (validated + client generated), `prisma.config.ts`, `src/server/lib/db.ts` singleton with pg adapter, timetable generator (34/wk, Melbourne-local → UTC), idempotent `prisma/seed.ts` wired to `pnpm seed`, 8 timetable tests incl. both DST-side 06:00 instants, DB-gated seed test. Tests 18 pass + 1 skip, build + lint green. Remains: Neon creds in `.env.local` → `migrate dev --name init` (commit migration) → live seed → gated test runs → studio check → checkpoint.
- 2026-07-18 · Phase 1 · "phase 1: scaffold + design tokens" — Next.js 16 scaffold (App Router, TS strict, pnpm, no Tailwind), full repo layout, Classical tokens + components in `src/styles/globals.css` (OKLCH ramps from §2 anchors), Cormorant Garamond + Lora via `next/font`, `src/server/lib/time.ts` Luxon helpers, `.env.example` (all 11 registry vars), Vitest with 10 tests incl. the 4 Oct 2026 DST boundary, token-proof home page (verified in-browser: fonts, stroke-not-fill, 2px gold focus ring on Tab), `vercel.json` syd1. Tests, build, lint green. Remains: Phases 2–8; Phase 2 blocked on restoring its spec file + Neon env vars.
