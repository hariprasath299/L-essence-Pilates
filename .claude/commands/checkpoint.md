Checkpoint the L'Essence Pilates build — run at the end of a phase, or any time you must stop mid-phase.

1. Run `pnpm test` and `pnpm build`. Both must be green before committing; if genuinely blocked mid-phase, record the exact red state in PROJECT-STATE.md rather than committing broken work silently.
2. Update PROJECT-STATE.md: the phase status table, new decision-log entries for decisions made this session, deviation-log entries for anything that departed from MASTER-PROMPT.md or the phase file, and a precise **Next step** a cold session could execute alone.
3. Append a line to *Checkpoint history*: date · phase · commit summary · what remains.
4. `git add -A && git commit -m "phase N: <summary>"`.
5. Stop. Do not begin the next phase in this session.
