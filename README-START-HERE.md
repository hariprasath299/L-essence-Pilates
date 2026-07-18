# L'Essence Pilates — Build Kit

This kit turns MASTER-PROMPT.md into an executable, phase-by-phase build plan for Claude Code. Every file in here goes into your repo. Claude Code reads `CLAUDE.md` automatically at the start of every session; `PROJECT-STATE.md` is the living record of where the build is; `phases/` contains eight self-contained specs executed strictly in order.

## 1 · Install the kit (one time)

1. In the folder where you exported the Claude Design output, arrange things like this:

```
lessence/
├── CLAUDE.md                  ← from this kit
├── PROJECT-STATE.md           ← from this kit
├── MASTER-PROMPT.md           ← from this kit (canonical product spec)
├── README-START-HERE.md       ← this file
├── phases/                    ← from this kit (PHASE-1 … PHASE-8)
├── .claude/commands/          ← from this kit (/checkpoint and /resume)
└── prototype/                 ← YOUR exported HTML files from Claude Design
                                  (index.html, timetable.html, etc.)
```

Putting the prototype under `prototype/` matters: the phase files tell Claude Code to port copy and markup **verbatim** from there. If your export lives elsewhere, either move it or edit the path in `CLAUDE.md` (one line, marked).

2. `git init` if you haven't, then commit everything: `git add -A && git commit -m "phase 0: build kit + prototype"`. Git is your checkpoint system from here on — work is saved on disk and in commits, not in any chat session.

## 2 · The session ritual (every time)

- Start Claude Code in the repo and run **`/resume`**. It reads CLAUDE.md, PROJECT-STATE.md, and the current phase file, then continues from the recorded next step.
- **One phase per session.** When the phase's checkpoint completes (tests green, state file updated, committed), end the session or `/clear`. Fresh context per phase keeps quality high and makes usage limits irrelevant — the repo carries all state.
- If you must stop mid-phase (limits, life, anything), run **`/checkpoint`**. It records exactly where things stand and commits. Nothing is ever lost that's been committed.
- Review diffs before approving commits. You're the senior engineer of record; Claude Code is the hands.

## 3 · Your parallel checklist (start these now — they have lead times)

1. **Stripe — this week.** The client creates their own Stripe account (their ABN, their AU bank account, AUD). Australian business verification and first-payout clearance can take days and must not block the presale launch. They add you as a team member with developer access. You put **test-mode** keys in `.env.local` before Phase 4. Live keys only at presale launch, and never pasted into any chat.
2. **Resend — this week.** Create an account, add `lessence.com.au`, and put the SPF/DKIM records it gives you into DNS (you control it). Verification is quick; do it early so Phase 3's reset emails and Phase 4's confirmations can send for real.
3. **Neon.** Create a project in `ap-southeast-2`. Copy `DATABASE_URL` (pooled) and `DIRECT_URL` (direct) into `.env.local` before Phase 2.
4. **Vercel.** Import the repo, set function region to Sydney (`syd1`), add env vars from `.env.example`. First deploy happens at the end of Phase 4 (the presale slice) — target: live by end of August.

## 4 · Milestones

- **End of Phase 4:** presale is live in production. Marketing shell + `/presale` + Stripe SetupIntent + live counter + refund guard. This is the only hard deadline before opening day (Mon 5 Oct).
- **End of Phase 8:** full site — billing, credits, booking, portal, staff views — hardened and launch-ready.

## 5 · If you come back to Claude chat

For planning, decisions, or replanning phases: upload `PROJECT-STATE.md` (and any phase file in question) to the chat. That file plus the conversation memory is enough to pick up exactly where the build stands.

## 6 · Open items that need a human decision

Listed in PROJECT-STATE.md under *Open questions* — the main one is the weekly billing anchor (spec says renew Mondays; the simpler, more honest default is renew-on-signup-day). Confirm with the client before Phase 5; the phase file implements the default and adapts cleanly if overridden.
