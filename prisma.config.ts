import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7's CLI does not auto-load .env files. Next.js loads .env.local for
// the app; this mirrors that for CLI commands (migrate, studio, db seed).
// First existing file wins. Values are never printed.
const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
  // Migrations/introspection/studio talk to Neon over the non-pooled URL.
  // Included only when set so `prisma generate`/`validate` work without env;
  // the runtime client never reads this — it gets the pooled DATABASE_URL
  // via the PrismaPg adapter in src/server/lib/db.ts.
  ...(process.env.DIRECT_URL ? { datasource: { url: process.env.DIRECT_URL } } : {}),
});
