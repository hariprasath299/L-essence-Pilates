# Go-live checklist — L'Essence Pilates

Written for Phase 8 task 5. The studio opens **Monday 5 October 2026**; founding
subscriptions start that morning (00:00 Melbourne = `2026-10-04T13:00Z`).

Work top to bottom. Every box says who owns it and how to prove it is done —
"looks right" is not a verification. Anything marked **money** changes what
members are charged; do it in test mode first and read the result twice.

Times are Melbourne. Note the DST change on **Sun 4 Oct 2026**, the day before
opening: the clocks go forward, and everything in this list that names an hour
already accounts for it.

---

## 0. Gate: nothing ships red

- [ ] `pnpm test` green
- [ ] `pnpm test:money` green — this is the deploy gate, and it refuses to run
      without `DATABASE_URL` so it can never pass by skipping
- [ ] `pnpm build` green
- [ ] `pnpm lint` clean
- [ ] `pnpm copy:diff` — 0 missing prototype phrases

## 1. Domain and DNS *(Harry — start here, it gates 2 and 3)*

`lessence.com.au` is **not yet purchased**. One purchase unblocks both the
custom domain and the email sender.

- [ ] Buy `lessence.com.au`
- [ ] Add it to the Vercel project (`hariprasath3/lessence-pilates`) and follow
      Vercel's DNS instructions
- [ ] `NEXT_PUBLIC_APP_URL=https://lessence.com.au` in Vercel **production**
      env, then redeploy — env changes do not reach a running deployment
- [ ] Verify: `curl -sI https://lessence.com.au/` returns 200, and a password
      reset email's link points at the custom domain, not `*.vercel.app`

## 2. Email — Resend *(Harry)*

Until the domain verifies, confirmation emails only reach the Vercel function
log. A personal Gmail address can never be a verified sender.

- [ ] Verify `lessence.com.au` in Resend (SPF + DKIM records)
- [ ] `EMAIL_FROM="L'Essence Pilates <hello@lessence.com.au>"` in production env
- [ ] `RESEND_API_KEY` set in production (a live key, not the test one)
- [ ] Send a real test of **each** of the seven templates and read them on a
      phone. In order of how much it matters if one is broken:
  - [ ] `Founding member #N of 100` — presale confirmation **money**
  - [ ] `Your weekly payment didn't go through` — dunning, carries the one-tap
        card-update link **money**
  - [ ] `We didn't open on time — your refund is on its way` **money**
  - [ ] `The hundredth membership sold first` — presale missed out
  - [ ] `A place opened up — you're in` — waitlist promoted
  - [ ] `Your place came up — we couldn't book you` — waitlist skipped
  - [ ] `Reset your password`
- [ ] Verify: each arrives, the From name renders, and every link resolves to
      the custom domain

## 3. Stripe — live mode *(client owns the account; Harry configures)* **money**

Everything today runs on test-mode keys. Live keys are **never pasted into a
chat** — they go straight into Vercel env.

- [ ] Client's Stripe AU account verified and able to accept charges
- [ ] `pnpm stripe:setup` re-run against **live** keys — it is idempotent, but
      it mints new price ids. The 4 recurring prices land on `Plan.stripePriceId`
      in the database; the 4 one-off ids are written into
      `src/server/lib/stripe-prices.ts` and must be committed and deployed
- [ ] `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (live) in
      Vercel production
- [ ] Live-mode webhook endpoint created:
      `pnpm tsx scripts/stripe-webhook-endpoint.ts` against the live key and the
      **exact** URL `https://lessence.com.au/api/webhooks/stripe`.
      Re-running rotates the signing secret — push the new
      `STRIPE_WEBHOOK_SECRET` to Vercel and redeploy, in that order
- [ ] Confirm all **7** event types are enabled on the endpoint:
      `setup_intent.succeeded`, `invoice.paid`, `invoice.payment_failed`,
      `customer.subscription.{created,updated,deleted}`,
      `payment_intent.succeeded`
- [ ] **Smart retries: exactly ONE retry, 3 days after failure.**
      Dashboard → Settings → Billing → Automations. The dunning email promises
      this in words; a different setting makes the app a liar
- [ ] Stripe Tax **off**. Every price in the catalogue is already GST-inclusive
      AUD in integer cents; letting Stripe add tax would double-charge GST
- [ ] Verify: one real card, one real membership, one real refund, end to end.
      Then check `WebhookEvent` has the event ids and `CreditLedger` has exactly
      one grant row for the invoice

## 4. Database — Neon *(Harry)*

Today **local development and production share one database.** That was
tolerable while nothing was live. It stops being tolerable the moment a member's
data is in it.

- [ ] Decide: separate the dev branch from production before opening, or accept
      the risk in writing in PROJECT-STATE.md
- [ ] Confirm the point-in-time-restore window on the production branch and
      write the number down here: `________`
- [ ] `pnpm prisma migrate deploy` against production, then confirm
      `_prisma_migrations` lists all three migrations (`init`,
      `phase5_ledger_seq_freeze_year`, `phase8_rate_limit`)
- [ ] Confirm no dev seed logins survive:
      `pnpm tsx scripts/rotate-dev-users.ts` (safe to re-run; run it after *any*
      re-seed that touches production)
- [ ] **Real owner account exists.** `pnpm tsx scripts/create-owner.ts <email> "<name>"`
      creates or promotes one and prints a fresh password once. The studio's
      owner must be able to receive a password reset — the seed
      `owner@lessence.test` cannot, and its password was rotated to an
      unrecorded random when this database started serving production
- [ ] **Retire the six `@lessence.test` seed users** before opening, or accept
      them in writing. They are dev artefacts sitting in the production
      database: `owner`, `staff`, `member`, and the three instructors. The
      instructor rows are linked to `Instructor` records and to class sessions,
      so **do not delete them** — repoint each `Instructor.userId` at a real
      person's account first, then remove the orphaned logins
- [ ] Confirm the owner password is in a password manager, not a terminal
      scrollback
- [ ] Confirm health notes are sealed:
      `pnpm notes:encrypt` prints `OK: no plaintext notes remain`

## 5. Timetable and crons

- [ ] Timetable horizon covers opening. As of 22 Jul 2026 the seeded sessions
      run **2026-10-05 → 2026-12-27** (408 sessions, 34/week). The weekly
      `timetable-extend` cron keeps 12 weeks ahead — but it has never run in
      production, because production is still on Phase 5 code
- [ ] Deploy phases 6–8 so the cron exists at all
- [ ] After the first Sunday, confirm in Vercel logs that each cron fired and
      returned its JSON summary. Filter on `"channel":"cron"`:
  - [ ] `presale-refund-guard` — daily 21:00 UTC (08:00 Melbourne)
  - [ ] `credit-expiry` — daily 14:00 UTC (~midnight Melbourne)
  - [ ] `timetable-extend` — Sundays 15:00 UTC
- [ ] Verify each rejects a wrong secret in production:
      `curl -s -o /dev/null -w '%{http_code}' -H 'authorization: Bearer wrong' \
        https://lessence.com.au/api/cron/credit-expiry` → `401`

## 6. Opening morning — Monday 5 October 2026

Do these in order, early. The refund guard runs at 08:00.

- [ ] **Run `pnpm tsx scripts/mark-open.ts` against production.** This writes
      `studio_opened_at` and is the single thing that stands the 1 November
      refund guard down. If it is not run, the guard will eventually refund
      every founding member automatically **money**
- [ ] Confirm it printed a timestamp, and that today's refund-guard run reports
      no refunds
- [ ] Confirm founding subscriptions activated: each schedule moved from
      `not_started` to its first phase, and `Membership.status` is `active`
- [ ] Confirm the first `invoice.paid` events granted credits — one ledger row
      per member, `balanceAfter` matching their plan's weekly allowance
- [ ] Watch the webhook log for the morning. Filter `"channel":"webhook"` and
      look for any `"outcome":"failed"`

## 7. Rollback

**Pause the crons.** Remove the `crons` array from `vercel.json` and redeploy,
or unset `CRON_SECRET` in production — every cron fails closed without it, which
is the faster of the two and needs no deploy. Both stop the refund guard.

**Refund a founding member by hand.** In the Stripe Dashboard: cancel their
subscription schedule first (otherwise it re-bills), then refund the paid
invoice. Then in the database set their `Membership.status` to `cancelled` and
their `PresaleClaim.status` to `refunded`. Credits already granted stay in the
ledger by design — the ledger is append-only, so correct it with an adjustment
row through the credits service, never by editing history.

**Roll back the app.** Vercel → Deployments → the last known-good build →
Promote to Production. Note that this does **not** roll back the database; a
migration that has been applied stays applied.

---

## Rehearsal log

Phase 8 rehearsed the following in test mode. Fill in the live-mode column as
each is done for real.

| Item | Test mode | Live |
|---|---|---|
| Presale claim → founding member → webhook delivered | ✅ `scripts/presale-smoke.ts` (2026-07-19, deployed URL) | ☐ |
| Membership checkout → grant → freeze → cancel → dunning | ✅ `scripts/billing-smoke.ts` (2026-07-19) | ☐ |
| Book → cancel → refund → waitlist promotion | ✅ `scripts/booking-smoke.ts` (2026-07-20) | ☐ |
| Portal: book, cancel, ledger, 12h boundary | ✅ `scripts/portal-smoke.ts` (2026-07-20) | ☐ |
| Health notes sealed at rest | ✅ `pnpm notes:encrypt` + `tests/health-notes-db.test.ts` | ☐ |
| Rate limits trigger and survive a cold start | ✅ `tests/rate-limit-db.test.ts` | ☐ |
| Every cron refuses a wrong secret | ✅ `tests/cron-auth.test.ts` | ☐ |
| Every webhook event type survives replay | ✅ `tests/stripe-webhook.test.ts` | ☐ |
