import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';

// Runtime DB access goes through the pooled Neon URL; migrations use
// DIRECT_URL via prisma.config.ts. Relative imports (not `@/`) so scripts run
// under tsx without alias resolution.

function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Put the Neon pooled URL in .env.local.');
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// Next.js dev mode re-evaluates modules on hot reload; cache the client on
// globalThis so connections don't leak.
const globalForPrisma = globalThis as typeof globalThis & { prisma?: PrismaClient };

export const db: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db;
}
