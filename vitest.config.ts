import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // the integration suites share one database and several assert on global
    // counts (seed rows) — files must not interleave
    fileParallelism: false,
    // these are integration tests over the network to Neon, not unit tests:
    // the 5s default fails healthy tests from anywhere far from Sydney
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/server/**'],
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
