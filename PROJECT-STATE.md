# PROJECT-STATE.md — L'Essence Pilates

The handoff brain. Updated at every checkpoint. A cold session (Claude Code after `/clear`, or Claude chat given this file) must be able to resume from here alone.

## Status

| Phase | Title | Status |
|---|---|---|
| 1 | Scaffold + design tokens | not started |
| 2 | Data layer (schema, migrations, seed) | not started |
| 3 | Auth (sessions, roles, reset) | not started |
| 4 | Presale vertical slice → **deploys to production** | not started |
| 5 | Billing + credits engine | not started |
| 6 | Booking engine | not started |
| 7 | Frontend completion (port prototype) | not started |
| 8 | Hardening + launch runbook | not started |

**Current phase:** 1
**Next step:** Execute `phases/PHASE-1-scaffold.md` from the top.

## Decision log

- 2026-07-18 · Infra: Vercel (syd1) + Neon `ap-southeast-2` + Vercel Cron + Resend. *(Harry)*
- 2026-07-18 · One Next.js repo; service layer in `src/server`; thin Zod-validated REST route handlers; no tRPC; no server actions on money paths. *(Harry)*
- 2026-07-18 · Presale is the first deployable milestone (vertical slice, live by end of August), ahead of billing/booking engines. *(Harry)*
- 2026-07-18 · Client will open their own Stripe AU account (in progress — has none today). Harry controls `lessence.com.au` DNS; Resend verification on him.
- 2026-07-18 · Founding $42/wk 12-month price lock implemented as a Stripe **Subscription Schedule**: phase 1 = founding price × 52 weeks starting 2026-10-05, phase 2 = standard two-a-week price. *(kit default)*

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

## Checkpoint history

*(appended by /checkpoint: date · phase · commit summary · what remains)*
