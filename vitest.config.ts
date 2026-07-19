import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // the integration suites share one database and several assert on global
    // counts (seed rows, presale sequences) — files must not interleave
    fileParallelism: false,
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
