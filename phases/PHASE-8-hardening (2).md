# Phase 7 — Frontend completion

**Objective:** every remaining page from the prototype, ported verbatim and wired to the real APIs: full marketing site, the four-tab member portal, and the three staff views.
**Prerequisites:** Phase 6 committed.
**Scope guard:** no new business logic in this phase — if a rule seems missing, it belongs in a service and gets a deviation-log entry, not an inline fix in a component.

## Tasks

1. **Marketing pages** (SSR/SSG, meta titles/descriptions taken from the prototype `<head>`s):
   - `/` complete per prototype: hero video masthead (placeholder slot), transparent overlaid nav (white text, gold-tinted hover, no bottom hairline), scrim, display headline broken per sentence, sections — intro offer (`#intro`, 3 for $45 / 14 days), classes, studio, instructors teaser, timetable teaser, closing CTA.
   - `/timetable` — day segmented control defaulting to **today**, filters by class type and instructor, rows from `GET /api/sessions` with remaining spots (`.tnum`), 0 → "waitlist", Book per row (→ auth flow or portal booking).
   - `/pricing`, `/membership` (Join → `/checkout?plan=…`), `/studio`, `/instructors`, `/faq` (`<details>`-style accordion with the gold +/− marker, all nine questions), `/contact`, `/legal`. Replace every Phase 4 stub.
   - Nav exactly per MASTER-PROMPT §3: full link set, Sign in (secondary) + Book (primary), `aria-current` on the current page, mobile collapse to brand + Book.
2. **Member portal `/portal`** — mobile-first ~430px column, bottom tab bar Home · Book · Bookings · Account, per MASTER-PROMPT §3.14:
   - **Home:** first-name greeting, big `.tnum` balance numeral, expiry line ("2 expire Sun 26 Jul · membership renews <day> $56" — renewal day from `currentPeriodEnd`), next class, upcoming list, Book CTA. Fresh accounts: "N credits granted today" + friendly empty states from the prototype.
   - **Book:** today's classes with instructor + spots; Book performs an **optimistic** spend (balance decrements immediately, rolls back with a plain-voiced error on failure); full classes offer Waitlist. Include the note: "Booking spends 1 credit. Cancel up to 12 h before and it comes back."
   - **Bookings:** upcoming with each class's cancel deadline and a Cancel button (copy reflects refund vs forfeit based on the 12h line); past shows attended −1.
   - **Account:** credits ledger rendered **straight from CreditLedger** (newest first, running balance — no client-side recomputation); membership panel (plan, next charge, freeze and cancel flows with the spec's plain-language terms); payment method (brand + last4, update via SetupIntent, the dunning note); profile & health notes — explicit versioned consent copy, instructor-only visibility notice, withdraw-consent deletes; sign out.
3. **Staff views** (role-guarded):
   - `/desk` — today's roster grouped by class, one-tap check-in (attendance endpoint).
   - `/instructor` — today's classes for the signed-in instructor with rosters and injury **flags**; revealing a note's text calls the health-note endpoint, which writes a `HealthNoteAccess` row. Notes visible only for that instructor's own booked sessions. One-tap attendance.
   - `/owner` — MRR (sum of active weekly prices), fill rate, no-show count, outstanding credit liability (sum of unexpired `remaining`), founding-member count.
4. **Copy verification:** produce `scripts/copy-diff.ts` (or a documented manual pass) comparing rendered marketing text against `prototype/` — the diff for ported copy must be empty.
5. **Accessibility pass:** keyboard-only through signup → book → cancel; focus-visible everywhere; labels; 44px+ targets; 48px buttons in the portal.

## Acceptance criteria

Side-by-side, each marketing page matches the prototype (copy identical, visual system faithful). Full member journey clickable on a phone-sized viewport: signup → checkout → credits → book → cancel → ledger reflects. Staff journeys work per role. Lighthouse accessibility ≥ 95 on `/`, `/timetable`, `/portal`. Tests + build green.

## Checkpoint

Update PROJECT-STATE.md (next → PHASE-8), commit `"phase 7: frontend complete"`. Stop.
