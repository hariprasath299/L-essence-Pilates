import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// `pnpm test:money` (PHASE-8 task 3) — the suite that must be green before any
// deploy. Deliberately a hand-written list, not a glob: what belongs here is
// every path that can move money or credits, and adding one should be a
// decision somebody made, not a file that happened to match a pattern.
//
//   stripe-webhook — replay of every handled event type (state changes only
//                    ever happen on a webhook, and Stripe redelivers)
//   presale        — the 100-place sequence race
//   credits        — the ledger property test under concurrent workers
//   billing        — grants, dunning, freeze matrix, cancellation
//   booking        — the capacity race and the 12h refund boundary
//
// Kept standalone rather than merged with vitest.config.ts: mergeConfig
// concatenates `include`, which would quietly pull in the whole suite and
// defeat the point.
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'tests/stripe-webhook.test.ts',
      'tests/presale.test.ts',
      'tests/credits.test.ts',
      'tests/billing.test.ts',
      'tests/booking.test.ts',
    ],
    // refuses to run at all without a database — see the file for why
    setupFiles: ['tests/money-guard.ts'],
    // these suites share one Neon database and assert on global counts
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
