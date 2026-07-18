# Phase 1 — Scaffold + design tokens

**Objective:** a running Next.js app with the repo layout, tooling, and the Classical design system implemented as CSS — the foundation every later phase builds on.
**Prerequisites:** kit installed at repo root, `prototype/` present, git initialized.
**Scope guard:** no database, no auth, no Stripe, no real pages beyond a token-proofing placeholder. Do not port marketing pages yet.

## Tasks

1. Scaffold Next.js (App Router, TypeScript `strict: true`, `src/` directory, no Tailwind — this design system is hand-rolled CSS custom properties) with pnpm. Add: `zod`, `luxon`, `@types/luxon`, `stripe`, `@node-rs/argon2`, `resend`, `@prisma/client` + `prisma` (dev), `vitest` + `@vitest/coverage-v8` (dev), ESLint + Prettier.
2. Repo layout (create directories with `.gitkeep` or index files):
   ```
   src/server/services/   # business logic (pure TS)
   src/server/lib/        # db client, stripe client, email, time, tokens
   src/app/(marketing)/   # public pages (later phases)
   src/app/(app)/         # portal + staff (later phases)
   src/app/api/           # route handlers
   src/components/
   src/styles/
   scripts/
   tests/
   ```
3. `src/styles/globals.css` — implement MASTER-PROMPT.md §2 exactly, cross-checked against `prototype/`'s CSS (the prototype is ground truth where they differ):
   - CSS custom properties for the full tonal ramps (100–900) of ground `#f3f2f2`, ink `#201f1d`, accent gold `#b68235` with deep step `#7a5623`, hairline `#e3e1de`. Generate ramps in OKLCH; if the prototype ships literal ramp values, copy those.
   - Fonts via `next/font/google`: Cormorant Garamond (400 at display sizes — never bold headings) + Lora (body 17px / 28px line-height). Justified body at ~58ch. `.tnum { font-feature-settings: "tnum" }` utility for standing figures only.
   - `.btn-primary` (gold outline), `.btn-secondary` (neutral outline), `.btn-ghost`; 1px borders, transparent fills, 4px radius, 48px min-height in app contexts; hover/pressed tints from the ramp; global `:focus-visible` 2px gold outline offset 2px; kill default blue outlines.
   - Kicker class: 13px uppercase, 0.08em tracking, deep gold. Plate/matte image frame class. 28px/14px spacing scale as variables.
4. `src/server/lib/time.ts`: Luxon helpers — `MEL = 'Australia/Melbourne'`, `toMelbourne(dt)`, `melbourneDayKey(dt)` (for one-booking-per-day later), `formatClassTime(dt)`. All future code imports these; no raw `new Date()` timezone logic anywhere.
5. `.env.example` with every var from CLAUDE.md's registry (placeholder values, commented). Confirm `.gitignore` covers `.env*`, `node_modules`, `.next`.
6. Vitest config + one real test (e.g. `melbourneDayKey` across the 4 Oct 2026 DST boundary). `package.json` scripts: `dev`, `build`, `test`, `lint`, `seed` (stub), `stripe:setup` (stub).
7. Placeholder home route rendering the token proof: a kicker, a Cormorant display heading, Lora justified paragraph, all three button styles, a hairline-ruled card, a `.tnum` price figure — enough to eyeball the system against `prototype/index.html` side by side.
8. `vercel.json` with `regions: ["syd1"]` (cron entries come in Phase 4).

## Acceptance criteria

- `pnpm build`, `pnpm test`, `pnpm lint` all green.
- Placeholder page visually matches the prototype's tokens (fonts load, gold is stroke-not-fill, focus ring correct via keyboard tab).
- `.env.example` complete; no secrets anywhere in the repo.

## Checkpoint

Update PROJECT-STATE.md (Phase 1 → complete, next step → "Execute phases/PHASE-2-data-layer.md"), then `git add -A && git commit -m "phase 1: scaffold + design tokens"`. Stop.
