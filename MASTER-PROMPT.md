# Master Prompt — L'Essence Pilates

Build a production web app for **L'Essence Pilates**, a reformer Pilates studio at 214 High Street, Northcote (Melbourne, AU). React.js frontend, real backend, real auth, Stripe billing. This spec describes a fully working HTML prototype — replicate its content, flows, and visual system exactly, replacing the prototype's sessionStorage simulation with a real database and API.

---

## 1. Tech stack (required)

- **Frontend:** React (Next.js preferred for SEO on marketing pages), React Router or file-based routing.
- **Backend:** Node/TypeScript API (REST or tRPC) + PostgreSQL. Prisma or equivalent ORM.
- **Auth:** Email + password (bcrypt/argon2), session cookies or JWT with refresh; password-reset via emailed link. Roles: `member`, `instructor`, `staff`, `owner`.
- **Payments:** Stripe — Subscriptions for weekly memberships, PaymentIntents for class packs/casual/intro, SetupIntent for presale (save card, charge later), Customer Portal or Elements for card updates. Webhooks drive credit grants and membership state.
- **Timezone:** Australia/Melbourne. Currency AUD, GST-inclusive prices.

---

## 2. Visual design system — "Classical" (binding)

Editorial, book-like. Reproduce exactly:

- **Ground:** near-white `#f3f2f2`; text `#201f1d`; single gold accent `#b68235` (use a deep step ≈`#7a5623` for small accent text — contrast). Full tonal ramps 100–900 per role, generated in OKLCH.
- **Type:** Cormorant Garamond (headings, weight 400 at display sizes — never bold) over Lora (body, 17px, line-height ≈28px). Justified body copy at ~58ch measure. Tabular numerals (`font-feature-settings: "tnum"`) wherever numbers stand as figures (prices, times, counts) — but not in running prose.
- **Structure:** hairline 1px rules (`#e3e1de`-ish divider) carry the layout; color is applied as **stroke, not fill** — buttons are outlined (1px accent border, transparent fill), cards are bordered and unfilled, no solid accent blocks, no heavy shadows.
- **Kickers:** 13px uppercase, 0.08em letter-spacing, deep-gold, above every section/page title.
- **Images:** matted in a thin surface-colored frame ("plate" treatment), like tipped-in book plates.
- **Spacing rhythm:** 28px leading unit / 14px half-step; airy density; radius 4px.
- **Icons:** Lucide.
- **States:** hover tints and pressed states from the accent ramp; `:focus-visible` = 2px gold outline, offset 2px. No browser-default blue anywhere.
- **Buttons:** `.btn-primary` = gold outline; `.btn-secondary` = neutral outline; `.btn-ghost` = borderless. Min-height 48px in app views.

---

## 3. Site map

**Marketing (public, SEO):**
1. `/` — Home. Full-screen hero video masthead (placeholder slot until real footage) with transparent nav overlaid, white text, gold-tinted hover; scrim gradient over video. Display headline breaks per sentence. Sections: intro offer, classes, studio, instructors teaser, timetable teaser, closing CTA. Intro offer: **3 classes for $45, valid 14 days** (anchor `#intro`).
2. `/timetable` — 34 classes/week. Day segmented control (defaults to today) + filters by class type and instructor. Weekday slots: 6:00 Reformer (Claire), 7:00 Reformer (Claire, waitlist), 9:30 Foundation (Claire), 12:15 Reformer (Mia), 17:30 Strength (Mia), 18:30 Reformer (Tom). Weekend: 7:00 Reformer (Tom), 8:00 Foundation (Claire). Rows show remaining spots; 0 = "waitlist". Book button per row.
3. `/pricing` — Memberships (One a week $32/wk · Two a week $56/wk, highlighted "Most members" · Unlimited $89/wk) and packs (Casual $38 · 5-pack $175, valid 3 months · 10-pack $330, valid 6 months). Plain-language expiry/renewal/cancellation terms on the page. Intro CTA at bottom.
4. `/membership` — The three tiers with Join buttons → `/checkout?plan=one|two|unlimited`. Included benefits: priority booking (members 14 days ahead, casual 7), 14-day credit rollover, free freezes (2×/year, min 1 week, max 6 weeks total), self-service cancel (effective end of paid week, no exit fee).
5. `/studio` — One room, twelve maple-framed reformers with towers; the space and why it's small.
6. `/instructors` — Claire Duval, Mia Okafor, Tom Reyes; all comprehensively certified. Claire: founder, Polestar comprehensive 2014, 600 apparatus hours, ten years teaching.
7. `/faq` — Accordion (`<details>`-style, gold +/− marker). Questions: never done Pilates / what to wear / grip socks ($4 at desk, mandatory) / what to bring / pregnancy (prenatal adaptations, Mia) / injuries (declared at booking, shown to instructor only) / cancellation policy / is it cardio / are men welcome.
8. `/contact` — Address, hours (first class 6:00 sharp), parking, 86 tram, phone, hello@lessence.com.au.
9. `/legal` — Terms, privacy, direct-debit agreement — written to be readable.
10. `/presale` — Founding membership: first 100 members get Two-a-week at **$42/wk locked 12 months** (vs $56), first pick of opening timetable, founding rate persists while continuously subscribed. Live counter (e.g. "37 of 100 remaining") + progress meter. **$0 today** — Stripe saves the card (SetupIntent), first debit on opening day 5 October; automatic full refund if not open by 1 November. Studio opens Mon 5 Oct.

**Nav (all marketing pages):** brand mark "L'Essence Pilates" (links home) · Classes · Timetable · Pricing · Membership · Studio · FAQ · Contact · Presale · **Sign in** (secondary btn → portal) · **Book** (primary btn). Transparent over hero on home; no bottom hairline on the overlay nav. Current page marked. Mobile collapses to brand + Book.

**App (auth required):**
11. `/signup` — Create account (name, email, password ≥8 chars); cross-links with login.
12. `/login` — Email + password; forgot-password reset flow; link to signup.
13. `/checkout?plan=` — Two steps: **1 · Your account** (create account inline, or "Sign in instead" → login with `?next=checkout&plan=` return; if already signed in show "Signed in as X — Not you?") and **2 · Payment** (Stripe Elements). Sticky order summary: plan name, $/wk, credit detail, "Due today", fine print (rollover, freezes, change-plan link). Pay button reads "Pay $56 — start membership". Success → portal dashboard with welcome state.
14. `/portal` — Member app, mobile-first (~430px column, works on desktop). Bottom tab bar: **Home · Book · Bookings · Account**.
    - **Home:** greeting by first name, big credit balance numeral, expiry line ("2 expire Sun 26 Jul · membership renews Mon $56"), next class, upcoming list, Book CTA. Fresh accounts: "N credits granted today", empty states with friendly copy.
    - **Book:** today's classes with instructor + spots; Book spends 1 credit (optimistic update + ledger entry); full classes offer Waitlist. Note: "Booking spends 1 credit. Cancel up to 12 h before and it comes back."
    - **Bookings:** upcoming (with per-class cancel deadline, Cancel button returns credit if ≥12h out) and past (attended, −1 credit).
    - **Account:** Credits ledger (every grant/spend/refund/expiry, newest first, running balance) · Membership (plan, next charge, freeze/cancel self-service) · Payment method (card brand + last4, Stripe-hosted update, dunning note: retry once after 3 days + one-tap emailed update link) · Profile & health notes (injury notes with explicit versioned consent — shown only to instructors; withdrawing consent deletes notes within 24h) · Sign out.

**Staff (auth-gated, role-based):**
15. `/desk` — Front desk: today's roster, one-tap check-in.
16. `/instructor` — Today's roster per class with injury flags, one-tap attendance.
17. `/owner` — Dashboard: MRR, fill rate, no-shows, outstanding credit liability.

---

## 4. Data model

- **User** (id, name, email unique, password hash, phone, role)
- **Plan** (`one` $32/1 credit/wk · `two` $56/2/wk · `unlimited` $89, every class, one booking per day; plus founding variant $42 with 12-month price lock) — mirror as Stripe Prices
- **Membership** (user, plan, status: active/frozen/cancelled/pending-presale, stripe_subscription_id, started_at, renews_at, freeze windows used, founding flag)
- **CreditGrant** (user, amount, source: weekly-grant/pack/intro/refund, granted_at, expires_at — weekly credits expire 14 days after grant)
- **ClassType** (Reformer, Foundation, Strength) · **Instructor** (Claire, Mia, Tom)
- **ClassSession** (type, instructor, starts_at, capacity 12, room/reformer assignment)
- **Booking** (user, session, status: booked/attended/cancelled/no-show/waitlisted, credit_txn)
- **CreditLedger** (append-only: ±amount, reason, related booking/grant, running balance) — the portal ledger renders straight from this
- **Waitlist** (session, user, position; auto-promote on cancellation, notify, spend credit on promotion)
- **HealthNote** (user, text, consent_version, consented_at; hard-delete on consent withdrawal)
- **PresaleClaim** (user, sequence #1–100, stripe setup/customer ids)

## 5. Business rules

- Booking spends 1 credit atomically (reject at 0 balance; unlimited plan: no credit spend, max one booking/day).
- Cancel ≥12h before start → credit auto-returned; inside 12h → forfeited.
- Weekly grants on billing anchor (Monday); unused credits roll 14 days then expire via job, ledgered.
- Member booking window 14 days; casual 7 days.
- Freeze: free, 2×/year, min 1 week, max 6 weeks total; pauses billing + grants, keeps slot preferences.
- Cancel membership: effective end of paid week; credits/history retained on return.
- Failed payment: booking stays enabled; one retry after 3 days; emailed one-tap card-update link (signed token, no login).
- Presale: SetupIntent now, subscription starts 5 Oct at $42; refund-all job if not opened by 1 Nov; counter decrements live; page flips to "sold out" at 100.

## 6. Copy voice

Keep the prototype's copy verbatim where given. Voice: plain, honest, lightly wry; states terms outright ("Nobody phones to talk you out of it"); no exclamation marks, no fitness clichés. All prices GST-inclusive AUD.

## 7. Non-functional

- Marketing pages SSR/SSG with the meta titles/descriptions from the prototype; portal client-rendered behind auth.
- WCAG AA: real focus states, aria-current on nav, labels on all fields, 44px+ touch targets.
- Health notes are sensitive data: encrypt at rest, expose only to instructor role for booked sessions, audit access.
- Seed data: 3 instructors, 3 class types, the weekly timetable above (34 sessions/week recurring), the 3 plans + packs + intro offer.
