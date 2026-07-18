# Phase 6 — Booking engine

**Objective:** book, cancel, waitlist, and attendance against real sessions, with atomic credit spend and every business rule from MASTER-PROMPT §5 enforced in the service layer.
**Prerequisites:** Phase 5 committed.
**Scope guard:** services + routes + tests. A bare functional list page to exercise the flow manually is fine; the real Book/Bookings tabs are Phase 7.

## Tasks

1. **`src/server/services/booking.ts`:**
   - `book(userId, sessionId)` — one serializable transaction: advisory lock on the user (ledger discipline) **and** `SELECT … FOR UPDATE` on the ClassSession row (capacity discipline). Checks, in order:
     - session exists and `startsAt > now`;
     - **booking window**: members (membership `active`, `frozen`, or `past_due` — booking stays enabled while past_due per spec) may book sessions starting ≤ **14 days** out; everyone else ≤ **7 days** (Melbourne-local day math via `lib/time`);
     - not already actively booked (`@@unique([userId, sessionId])`; an existing `cancelled` row flips back to `booked` and spends again);
     - capacity: count of `booked`+`attended` < capacity, else throw typed `SessionFull` (caller offers the waitlist);
     - spend: `unlimited` plan → no credit spend, but enforce **one booking per Melbourne-local day** (`melbourneDayKey`); all others → `spendCredit` (frozen members may spend existing credits — the default interpretation in PROJECT-STATE; `InsufficientCredits` surfaces as a clean 422).
   - `cancel(userId, sessionId)` — if `startsAt − now ≥ 12h`: status `cancelled` + `refundCredit` (skip for spendless unlimited bookings); inside 12h: `cancelled`, credit forfeited, no refund. Either way, if a seat was freed → `promoteWaitlist(sessionId)`.
   - `joinWaitlist` (only when full; `position = max+1`) and `leaveWaitlist`.
   - `promoteWaitlist(sessionId)` — walk entries in position order: attempt a book-for-them transaction (spending their credit / applying their plan rules). On `InsufficientCredits` or one-per-day conflict: email that person ("your spot came up but…", on-voice), remove the entry, try the next. First success: booked, credit spent, notified. Empty list: stop.
   - `markAttendance(sessionId, userId, 'attended' | 'no_show')` — instructor/staff/owner guard. No-show forfeits (credit already spent; no refund).
2. **Routes:** `GET /api/sessions?from&to` (sessions with spots remaining and, when authed, the caller's booking/waitlist state — this powers both `/timetable` and the portal in Phase 7), `POST /api/bookings`, `POST /api/bookings/:sessionId/cancel`, waitlist join/leave, `POST /api/sessions/:id/attendance`.
3. **Timetable horizon cron** — weekly `timetable-extend` in `vercel.json`: keep 12 weeks of future sessions generated (reuses the Phase 2 generator; idempotent via the `[instructorId, startsAt]` unique).
4. **Emails:** waitlist promotion + waitlist skip only. (Booking confirmations aren't in the spec — don't add them; note in deviation log if the client asks later.)

## Tests

- **Capacity race:** ~20 parallel `book` calls on a 12-capacity session → exactly 12 booked, the rest `SessionFull`, ledger shows exactly 12 spends.
- **12-hour boundary:** cancel at 12h01m before start → refund; at 11h59m → forfeit. Ledger exact in both.
- **Unlimited:** second same-day booking rejected; next-day allowed; day boundary tested across the 4 Oct DST change.
- **Windows:** member at day 14 ok / day 15 rejected; casual day 7 ok / day 8 rejected.
- **Waitlist:** promotion spends the promoted member's credit; zero-credit entrant is skipped with the next in line promoted; positions stay dense.
- **Rebooking** a previously cancelled session spends again and yields two spend rows + one refund row in the ledger.

## Acceptance criteria

Manual walkthrough (bare page or curl): book → balance −1 → cancel outside 12h → balance restored → fill a session with seeds → waitlist → cancel one → auto-promotion fires with email. Tests + build green.

## Checkpoint

Update PROJECT-STATE.md (next → PHASE-7), commit `"phase 6: booking engine"`. Stop.
