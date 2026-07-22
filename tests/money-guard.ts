import { existsSync } from 'node:fs';

// Setup file for `pnpm test:money` only. Every money suite is DB-gated and
// skips itself when DATABASE_URL is absent — which means the deploy gate could
// report green having asserted nothing at all. That failure mode is worse than
// a red run, so refuse to start without a database.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}

if (!process.env.DATABASE_URL) {
  throw new Error(
    'test:money needs DATABASE_URL — the money suites skip without one, and a skipped suite is not a green one.',
  );
}
