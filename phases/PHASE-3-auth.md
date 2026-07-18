# Phase 3 — Auth

**Objective:** hand-rolled, boring, correct email+password auth: argon2id, DB-backed session cookies, role guards, password reset. Presale (Phase 4) depends on signup existing.
**Prerequisites:** Phase 2 committed.
**Scope guard:** no Stripe, no portal features. `/signup` and `/login` pages get functional, on-system styling — final visual polish against the prototype happens in Phase 7.

## Tasks

1. `src/server/lib/password.ts` — `@node-rs/argon2` (argon2id, library defaults). `hash()`, `verify()`.
2. `src/server/lib/session.ts` —
   - Create: 32 random bytes → base64url token; store `sha256(token + TOKEN_PEPPER)` in `AuthSession` with 30-day expiry; set cookie `session` (httpOnly, secure, sameSite=lax, path=/).
   - Validate: hash incoming cookie, look up, reject expired; sliding renewal when <15 days remain. `getCurrentUser()` for route handlers/RSC; `requireUser()` and `requireRole('instructor'|'staff'|'owner')` guards (staff routes accept owner; owner is superset).
   - Destroy on logout (delete row + clear cookie).
   - CSRF stance: sameSite=lax **plus** an Origin/Host check on every mutating `app/api` route — add a small `assertSameOrigin(req)` helper and use it from here on.
3. `src/server/services/auth.ts` — `signup(name,email,password)` (≥8 chars, email-format Zod, normalized lowercase email, duplicate → clean 409), `login`, `logout`, `requestPasswordReset(email)` (always 200 regardless of existence; create `ActionToken` purpose `password_reset`, 60-min expiry, single-use), `resetPassword(token,newPassword)` (consume token, revoke all the user's sessions).
4. `src/server/lib/email.ts` — Resend wrapper: if `RESEND_API_KEY` unset, log the full email to console and return ok (dev mode). From `EMAIL_FROM`. First template: password reset (plain, on-voice, one link).
5. Routes: `POST /api/auth/signup | login | logout | request-reset | reset` — thin, Zod-validated, generic error messages (no user enumeration). Naive in-memory rate limit on login + request-reset (per-IP, e.g. 10/min) with a `// TODO Phase 8: durable rate limit` marker.
6. Pages per MASTER-PROMPT §3: `/signup`, `/login` (cross-linked), forgot/reset pages. Support `?next=` redirect (used by checkout later) — **validate it's a relative path** before redirecting.
7. Seed additions: one user per role (owner/staff/instructor×3 linked to Instructor rows/member) with an obviously-dev password, printed by the seed only in dev.

## Tests

Session round-trip incl. expiry + sliding renewal; wrong-password and unknown-email login both return the same error shape; reset token single-use and expiring; role guard matrix (member hitting staff route → 403); `?next=https://evil.com` rejected.

## Acceptance criteria

Manual flow works end-to-end locally (signup → logout → login → forgot → console link → reset → login). Tests + build green. No plaintext passwords or raw tokens ever stored or logged.

## Checkpoint

Update PROJECT-STATE.md (next → PHASE-4), commit `"phase 3: auth"`. Stop.
