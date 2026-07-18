import { existsSync } from 'node:fs';

// Scripts run outside Next.js don't get .env.local loaded for them. Import
// this module first (import order is execution order). First existing file
// wins; values are never printed.
const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
