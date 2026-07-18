import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Integration test — runs only when Neon credentials are available (vitest
// does not load .env.local by itself). Skipped otherwise, so `pnpm test`
// stays green on machines without database access.
const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('seed (integration — requires DATABASE_URL)', () => {
  it(
    'is idempotent: a second run leaves row counts unchanged',
    async () => {
      // Dynamic import so the Prisma client is only constructed when a
      // database is actually configured.
      const { seed } = await import('../prisma/seed');
      const first = await seed();
      const second = await seed();

      expect(second).toEqual(first);
      expect(first.classTypes).toBe(3);
      expect(first.instructors).toBe(3);
      expect(first.plans).toBe(4);
      expect(first.sessions).toBeGreaterThanOrEqual(408);
    },
    180_000,
  );
});
