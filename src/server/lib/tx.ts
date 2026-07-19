import type { Prisma } from '../../generated/prisma/client';
import { db } from './db';

// Serializable transactions with conflict retry, shared by the booking engine
// (presale.ts predates this and carries its own copy of the same logic).
// Serialization failures arrive as Prisma P2034 through the classic engine and
// as DriverAdapterError{ cause.kind: 'TransactionWriteConflict' } through the
// pg driver adapter this app runs on; deadlocks (40P01) are retryable the same
// way — the locks that produced them are gone once both transactions roll back.

type Tx = Prisma.TransactionClient;

export function isRetryableTxError(error: unknown): boolean {
  const e = error as { code?: string; message?: string; cause?: { kind?: string } };
  return (
    e?.code === 'P2034' ||
    e?.cause?.kind === 'TransactionWriteConflict' ||
    (typeof e?.message === 'string' &&
      (e.message.includes('TransactionWriteConflict') || e.message.includes('deadlock detected')))
  );
}

export async function withSerializableRetry<T>(
  fn: (tx: Tx) => Promise<T>,
  attempts = 30,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      // generous timeouts: a booking burst queues on the session row lock,
      // and Prisma's 2s/5s defaults count that waiting as transaction time
      return await db.$transaction(fn, {
        isolationLevel: 'Serializable',
        maxWait: 10_000,
        timeout: 20_000,
      });
    } catch (error) {
      if (isRetryableTxError(error) && attempt < attempts) {
        // jittered backoff — immediate retries under contention keep colliding
        await new Promise((r) => setTimeout(r, Math.random() * 40 * attempt));
        continue;
      }
      throw error;
    }
  }
}
