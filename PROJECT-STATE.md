# PROJECT-STATE.md — L'Essence Pilates

The handoff brain. Updated at every checkpoint. A cold session (Claude Code after `/clear`, or Claude chat given this file) must be able to resume from here alone.

## Status

| Phase | Title | Status |
|---|---|---|
| 1 | Scaffold + design tokens | **complete** (2026-07-18) |
| 2 | Data layer (schema, migrations, seed) | not started — **spec file missing, restore before starting** |
| 3 | Auth (sessions, roles, reset) | not started |
| 4 | Presale vertical slice → **deploys to production** | not started |
| 5 | Billing + credits engine | not started |
| 6 | Booking engine | not started |
| 7 | Frontend completion (port prototype) | not started |
| 8 | Hardening + launch runbook | not started |

**Current phase:** 2
**Next step:** Harry re-exports the Phase 2 spec from the kit as `phases/PHASE-2-data-layer.md` (it is missing — see external blockers; do **not** reconstruct it from memory). Once the file exists, execute it from the top. Neon `DATABASE_URL`/`DIRECT_URL` must be in `.env.local` first.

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
- Neon project + Vercel project created, env vars set (Harry, before Phases 2 and 4 respectively)
- **`phases/PHASE-2-data-layer.md` is missing from the kit** — the seven files on disk held phases 1, 3, 4, 5, 6, 7, 8 under shuffled names (now fixed; see deviation log). Harry must re-export the Phase 2 spec from the kit before the Phase 2 session; do not reconstruct it from memory.

## Deviation log

*(entries added whenever implementation departs from MASTER-PROMPT.md or a phase file — date · what · why)*

- 2026-07-18 · Kit repair: every `phases/*.md` filename mismatched its content (e.g. the Phase 4 spec was saved as `PHASE-1-scaffold (2).md`). Renamed all seven files to match their `# Phase N` headings so `/resume` and PROJECT-STATE.md references resolve to the correct spec. No file contents changed.
- 2026-07-18 · Kit repair: `.claude/commands/checkpoint.md` actually contained the `/resume` command text. Renamed it to `resume.md` and reconstructed `checkpoint.md` verbatim from the checkpoint ritual in CLAUDE.md §Workflow + PROJECT-STATE.md's checkpoint-history format.
- 2026-07-18 · The prototype export ships **HTML only** — its base design-system assets (`styles.css`, `ds-base.js`, `image-slot.js`, `assets/photo.jpg`) were not exported; the pages consume `var(--color-*, --font-*, --space-*)` tokens with no definitions on disk. Per the Phase 1 fallback ("if the prototype ships literal ramp values, copy those" — it doesn't), ramps were generated in OKLCH from the §2 anchors. The generated values reproduce the contrast figures documented in the prototype's own CSS comments (accent on ground 3.02:1 vs its stated 3.0:1; accent-700 5.90:1 vs its stated ≈6.0:1 — kept §2's literal `#7a5623`). Component styles (`.btn*`, `.input`, `.card`, `.plate`) re-derived from MASTER-PROMPT §2 + the prototype's inline page CSS. If Harry can re-export the base stylesheet, diff it against `src/styles/globals.css` before Phase 7's verbatim port.

## Checkpoint history

*(appended by /checkpoint: date · phase · commit summary · what remains)*

- 2026-07-18 · Phase 1 · "phase 1: scaffold + design tokens" — Next.js 16 scaffold (App Router, TS strict, pnpm, no Tailwind), full repo layout, Classical tokens + components in `src/styles/globals.css` (OKLCH ramps from §2 anchors), Cormorant Garamond + Lora via `next/font`, `src/server/lib/time.ts` Luxon helpers, `.env.example` (all 11 registry vars), Vitest with 10 tests incl. the 4 Oct 2026 DST boundary, token-proof home page (verified in-browser: fonts, stroke-not-fill, 2px gold focus ring on Tab), `vercel.json` syd1. Tests, build, lint green. Remains: Phases 2–8; Phase 2 blocked on restoring its spec file + Neon env vars.
