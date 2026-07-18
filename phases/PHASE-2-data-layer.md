# Phase 2 — Data layer

**Objective:** the complete Prisma schema (whole product, not just presale — one migration now beats churn later), applied to Neon, plus a deterministic seed.
**Prerequisites:** Phase 1 committed; `DATABASE_URL`/`DIRECT_URL` for Neon in `.env.local`.
**Scope guard:** no services, no routes, no UI. Schema + seed + their tests only.

## Tasks

1. `prisma/schema.prisma` — implement exactly this (adjust relation attribute syntax as Prisma requires, but keep every model, field, enum, and constraint):

```prisma
generator client { provider = "prisma-client-js" }

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

enum Role { member instructor staff owner }
enum PlanCode { one two unlimited founding_two }
enum MembershipStatus { pending_presale active frozen past_due cancelled }
enum BookingStatus { booked attended cancelled no_show waitlisted }
enum GrantSource { weekly pack_5 pack_10 casual intro refund admin }
enum LedgerReason { weekly_grant pack_purchase casual_purchase intro_purchase booking_spend waitlist_promote_spend cancel_refund expiry admin_adjust }
enum TokenPurpose { password_reset card_update }
enum PresaleStatus { pending_card confirmed missed_out refunded converted }

model User {
  id               String   @id @default(cuid())
  name             String
  email            String   @unique
  passwordHash     String
  phone            String?
  role             Role     @default(member)
  stripeCustomerId String?  @unique
  createdAt        DateTime @default(now())
  // relations: authSessions, actionTokens, membership, creditGrants,
  // ledger, bookings, waitlistEntries, healthNote, presaleClaim
}

model AuthSession {
  id        String   @id @default(cuid())
  tokenHash String   @unique   // sha256(token + TOKEN_PEPPER); raw token only in cookie
  userId    String
  expiresAt DateTime
  createdAt DateTime @default(now())
  @@index([userId])
}

model ActionToken {            // password reset + one-tap card-update links
  id        String       @id @default(cuid())
  tokenHash String       @unique
  purpose   TokenPurpose
  userId    String
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime     @default(now())
  @@index([userId, purpose])
}

model Plan {
  code             PlanCode @id
  name             String
  weeklyPriceCents Int                 // 3200 | 5600 | 8900 | 4200
  weeklyCredits    Int?                // 1 | 2 | null (unlimited) | 2
  founding         Boolean  @default(false)
  stripePriceId    String?             // filled by scripts/stripe-setup.ts
}

model Membership {
  id                   String           @id @default(cuid())
  userId               String           @unique
  planCode             PlanCode
  status               MembershipStatus
  stripeSubscriptionId String?          @unique
  stripeScheduleId     String?          @unique  // founding members
  founding             Boolean          @default(false)
  startedAt            DateTime?
  currentPeriodEnd     DateTime?        // "renews …" in the portal
  cancelAt             DateTime?
  frozenUntil          DateTime?
  freezesUsedThisYear  Int              @default(0)
  freezeWeeksUsedTotal Int              @default(0)
}

model CreditGrant {
  id        String      @id @default(cuid())
  userId    String
  amount    Int
  remaining Int                       // decremented FIFO-by-expiry on spend
  source    GrantSource
  grantedAt DateTime    @default(now())
  expiresAt DateTime?                 // weekly/intro: +14d; pack_5: +3mo; pack_10: +6mo; casual: +7d? see note
  @@index([userId, expiresAt])
}

model ClassType   { id String @id @default(cuid()); name String @unique }  // Reformer, Foundation, Strength
model Instructor  { id String @id @default(cuid()); name String @unique; userId String? @unique; bio String? }

model ClassSession {
  id           String   @id @default(cuid())
  classTypeId  String
  instructorId String
  startsAt     DateTime            // UTC; generated from Melbourne-local slot times
  durationMin  Int      @default(50)   // assumption — see PROJECT-STATE open questions
  capacity     Int      @default(12)
  @@unique([instructorId, startsAt])
  @@index([startsAt])
}

model Booking {
  id             String        @id @default(cuid())
  userId         String
  sessionId      String
  status         BookingStatus
  spendLedgerId  String?       @unique  // the −1 ledger row (null for unlimited-plan bookings)
  createdAt      DateTime      @default(now())
  cancelledAt    DateTime?
  @@unique([userId, sessionId])          // rebooking flips this row's status back, spending again
  @@index([sessionId, status])
  @@index([userId, status])
}

model CreditLedger {              // APPEND-ONLY. Balance = latest balanceAfter per user.
  id           String       @id @default(cuid())
  userId       String
  delta        Int                        // ±credits
  reason       LedgerReason
  balanceAfter Int
  bookingId    String?
  grantId      String?
  note         String?
  createdAt    DateTime     @default(now())
  @@index([userId, createdAt(sort: Desc)])
}

model WaitlistEntry {
  id        String   @id @default(cuid())
  sessionId String
  userId    String
  position  Int
  createdAt DateTime @default(now())
  @@unique([sessionId, userId])
  @@unique([sessionId, position])
}

model HealthNote {
  id             String   @id @default(cuid())
  userId         String   @unique
  textEncrypted  String                    // AES-256-GCM in Phase 8; plaintext forbidden in prod
  consentVersion Int
  consentedAt    DateTime
  updatedAt      DateTime @updatedAt
}

model HealthNoteAccess {           // audit: every instructor read
  id             String   @id @default(cuid())
  subjectUserId  String
  accessorUserId String
  sessionId      String?
  at             DateTime @default(now())
  @@index([subjectUserId, at])
}

model PresaleClaim {
  id                  String        @id @default(cuid())
  userId              String        @unique
  sequence            Int?          @unique   // 1–100, assigned only on confirmation
  status              PresaleStatus @default(pending_card)
  stripeSetupIntentId String        @unique
  createdAt           DateTime      @default(now())
  confirmedAt         DateTime?
}

model WebhookEvent {               // Stripe idempotency
  id          String   @id        // stripe event id
  type        String
  processedAt DateTime @default(now())
}

model AppSetting { key String @id; value String }   // e.g. studio_opened_at
```

2. `pnpm prisma migrate dev --name init` against Neon. Commit the migration.
3. `src/server/lib/db.ts` — singleton Prisma client (Next.js dev-mode-safe pattern).
4. **Seed** (`prisma/seed.ts`, wired to `pnpm seed`, idempotent via upserts):
   - Class types: Reformer, Foundation, Strength. Instructors: Claire Duval, Mia Okafor, Tom Reyes.
   - Plans: `one` $32/1cr, `two` $56/2cr, `unlimited` $89/null, `founding_two` $42/2cr founding=true. (Packs/casual/intro are one-off Stripe prices, not Plans — Phase 4's stripe-setup script owns them.)
   - **Timetable generator** `src/server/services/timetable.ts` + seed call: given a Melbourne-local date range, emit ClassSessions for the recurring week — weekdays 06:00 Reformer/Claire, 07:00 Reformer/Claire, 09:30 Foundation/Claire, 12:15 Reformer/Mia, 17:30 Strength/Mia, 18:30 Reformer/Tom; Sat+Sun 07:00 Reformer/Tom, 08:00 Foundation/Claire. 34/week, capacity 12. Slots defined in Melbourne local time, converted to UTC with Luxon. Seed from **Mon 5 Oct 2026** through 12 weeks (regeneration/extension jobs come later).
5. **Tests** (Vitest):
   - Generator emits exactly 34 sessions/week and correct instructor/type per slot.
   - **DST correctness:** Fri 2 Oct 2026 06:00 Melbourne = 2026-10-01T20:00Z (AEST), Mon 5 Oct 2026 06:00 Melbourne = 2026-10-04T19:00Z (AEDT) — both must render "6:00" locally.
   - Seed is idempotent (run twice → same row counts).

## Acceptance criteria

`pnpm test` + `pnpm build` green; migration applied to Neon; `pnpm seed` idempotent; `npx prisma studio` shows 34 sessions in the week of 5 Oct with correct local times.

## Checkpoint

Update PROJECT-STATE.md (Phase 2 complete, note any schema deviations, next → PHASE-3), commit `"phase 2: schema + seed"`. Stop.
