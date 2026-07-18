# Phase 8 — Hardening + launch

**Objective:** the security, privacy, and operational work that turns a working app into one you can hand a paying studio. Ends with a go-live runbook for the morning of Mon 5 Oct.
**Prerequisites:** Phase 7 committed.

## Tasks

1. **Health-note encryption at rest:** AES-256-GCM in `src/server/lib/crypto.ts` keyed by `HEALTH_NOTE_ENC_KEY` (32-byte base64; random IV per write, stored alongside ciphertext). All reads/writes of `HealthNote.textEncrypted` go through it; migrate any plaintext rows. Decrypted text is served **only** to the instructor role for their own booked sessions (already enforced) and every decrypt logs `HealthNoteAccess`. Consent withdrawal hard-deletes the note **immediately** (spec allows 24h; immediate is simpler and compliant) — the audit rows remain.
2. **Durable rate limiting:** replace Phase 3's in-memory limiter with a Postgres token-bucket (per-IP and per-account) on login, password reset, purchase, and presale endpoints. No new infrastructure.
3. **Money-path regression suite:** `pnpm test:money` — webhook replay tests for every handled event type, the Phase 4 sequence race, the Phase 5 ledger property test, the Phase 6 capacity race and 12h boundary. This is the suite that must be green before *any* future deploy.
4. **Ops polish:** on-system 404/500 pages; structured logging on webhook + cron routes (event id, outcome); crons all return JSON summaries; verify every cron rejects a missing/wrong `CRON_SECRET`.
5. **`scripts/go-live-checklist.md`** — write it, then rehearse what's rehearsable in test mode:
   - Stripe: live keys in Vercel env, **live-mode webhook endpoint** created + secret set, smart retries configured (one retry after 3 days), Stripe Tax off / prices confirmed GST-inclusive.
   - Resend: `lessence.com.au` verified, `EMAIL_FROM` live, send a real test of each template.
   - Neon: production branch, point-in-time-restore window confirmed.
   - DNS cutover to Vercel; `NEXT_PUBLIC_APP_URL` updated.
   - Seed/verify production timetable horizon; confirm crons fired in Vercel logs.
   - **Opening morning:** run `scripts/mark-open.ts` (sets `studio_opened_at`) — this is what stands down the refund guard; verify founding subscriptions activated and first `invoice.paid` events granted credits.
   - Rollback notes: how to pause crons, how to refund a founding member manually.
6. **Full regression:** re-run every prior phase's acceptance walkthrough in test mode on a preview deploy. Review the deviation log with Harry — each entry either gets client sign-off or a fix.

## Acceptance criteria

`pnpm test`, `pnpm test:money`, `pnpm build` green. Encryption verified (DB dump shows no plaintext notes). Rate limits demonstrably trigger. Checklist rehearsed. Deviation log reviewed.

## Checkpoint

Update PROJECT-STATE.md (all phases complete; remaining items are calendar events, not code), commit `"phase 8: hardened + launch-ready"`. Stop.
