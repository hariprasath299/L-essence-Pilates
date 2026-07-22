import '../prisma/load-env';
import { encryptPlaintextNotes } from '../src/server/services/health-notes';

// `pnpm notes:encrypt` — PHASE-8 task 1's migration. Seals any health note
// still stored as plaintext (every row written before the Phase 8 crypto pass)
// under HEALTH_NOTE_ENC_KEY. Idempotent: a second run converts nothing.
//
// Note text is never printed, not even on failure. Run this against the same
// database the app reads, with the same key the app decrypts with — see
// PROJECT-STATE.md on local and production sharing one Neon database.

async function main(): Promise<void> {
  const result = await encryptPlaintextNotes();
  console.log(
    `notes: ${result.total} · converted: ${result.converted} · already sealed: ${result.alreadySealed}`,
  );
  if (result.failed.length) {
    console.error(`round-trip failed, left as-is: ${result.failed.join(', ')}`);
  }
  if (result.plaintextLeft.length) {
    console.error(`FAIL: ${result.plaintextLeft.length} note(s) still plaintext`);
    process.exit(1);
  }
  console.log('OK: no plaintext notes remain');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
