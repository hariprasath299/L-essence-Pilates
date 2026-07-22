import { BookingStatus } from '../../generated/prisma/enums';
import { decryptNote, encryptNote, isEncrypted } from '../lib/crypto';
import { db } from '../lib/db';
import { HttpError } from '../lib/errors';

// Health & injury notes (MASTER-PROMPT §3.14, §7). Sensitive data, so the
// rules are structural: one note per member, saved only with explicit
// versioned consent; the text is revealed to a third party only by the
// instructor actually taking a session the member is booked into, and every
// such reveal writes a HealthNoteAccess audit row. Withdrawing consent
// hard-deletes immediately (the spec allows 24h; PHASE-8 confirms immediate).
// Storage: `textEncrypted` is AES-256-GCM sealed under the member's own id —
// see lib/crypto. This module is the only reader and writer of that column.

export const HEALTH_CONSENT_VERSION = 2;

const NOTE_MAX_CHARS = 2000;

/**
 * Reads the stored column, tolerating a pre-Phase-8 plaintext row rather than
 * throwing: an instructor mid-class needs the note more than we need purity,
 * and `pnpm notes:encrypt` converts stragglers. Writes are always sealed.
 */
function readNoteText(note: { userId: string; textEncrypted: string }): string {
  if (!isEncrypted(note.textEncrypted)) {
    console.warn(
      `[health-notes] plaintext note on disk for user ${note.userId} — run pnpm notes:encrypt`,
    );
    return note.textEncrypted;
  }
  return decryptNote(note.textEncrypted, note.userId);
}

export type HealthNoteView = {
  text: string;
  consentVersion: number;
  consentedAt: Date;
  updatedAt: Date;
};

export async function getHealthNote(userId: string): Promise<HealthNoteView | null> {
  const note = await db.healthNote.findUnique({ where: { userId } });
  if (!note) return null;
  return {
    text: readNoteText(note),
    consentVersion: note.consentVersion,
    consentedAt: note.consentedAt,
    updatedAt: note.updatedAt,
  };
}

/** Create or replace the member's note. Every save re-asks consent. */
export async function saveHealthNote(
  userId: string,
  text: string,
  consent: boolean,
): Promise<void> {
  if (!consent) throw new HttpError(400, 'The note is only saved with your consent.');
  const trimmed = text.trim();
  if (!trimmed) throw new HttpError(400, 'Write the note before saving it.');
  if (trimmed.length > NOTE_MAX_CHARS) {
    throw new HttpError(400, 'Keep the note under 2000 characters.');
  }
  const now = new Date();
  const sealed = encryptNote(trimmed, userId);
  await db.healthNote.upsert({
    where: { userId },
    create: {
      userId,
      textEncrypted: sealed,
      consentVersion: HEALTH_CONSENT_VERSION,
      consentedAt: now,
    },
    update: {
      textEncrypted: sealed,
      consentVersion: HEALTH_CONSENT_VERSION,
      consentedAt: now,
    },
  });
}

/** Withdraw consent: hard-delete the note. Audit rows remain. Idempotent. */
export async function withdrawHealthNoteConsent(userId: string): Promise<void> {
  await db.healthNote.deleteMany({ where: { userId } });
}

export type NoteSealResult = {
  total: number;
  converted: number;
  alreadySealed: number;
  /** user ids whose plaintext did not survive a round trip — left untouched */
  failed: string[];
  /** user ids still plaintext after the pass; must be empty */
  plaintextLeft: string[];
};

/**
 * PHASE-8 task 1 migration, behind `pnpm notes:encrypt`: seal every note still
 * written as plaintext. Idempotent — sealed rows are skipped, so a second run
 * converts nothing. Each row's round trip is verified before the plaintext,
 * the only copy, is overwritten.
 */
export async function encryptPlaintextNotes(): Promise<NoteSealResult> {
  const notes = await db.healthNote.findMany({ select: { userId: true, textEncrypted: true } });
  const failed: string[] = [];
  let converted = 0;
  let alreadySealed = 0;

  for (const note of notes) {
    if (isEncrypted(note.textEncrypted)) {
      alreadySealed += 1;
      continue;
    }
    const sealed = encryptNote(note.textEncrypted, note.userId);
    if (decryptNote(sealed, note.userId) !== note.textEncrypted) {
      failed.push(note.userId);
      continue;
    }
    await db.healthNote.update({ where: { userId: note.userId }, data: { textEncrypted: sealed } });
    converted += 1;
  }

  // Re-read rather than trust the loop — this is the phase's acceptance criterion.
  const after = await db.healthNote.findMany({ select: { userId: true, textEncrypted: true } });
  return {
    total: notes.length,
    converted,
    alreadySealed,
    failed,
    plaintextLeft: after.filter((n) => !isEncrypted(n.textEncrypted)).map((n) => n.userId),
  };
}

const FLAGGABLE: BookingStatus[] = [
  BookingStatus.booked,
  BookingStatus.attended,
  BookingStatus.no_show,
];

/**
 * Reveal a member's note to the instructor taking a session the member is
 * booked into — no other role, no other session — and audit the read.
 */
export async function revealHealthNote(
  accessorUserId: string,
  subjectUserId: string,
  sessionId: string,
): Promise<{ text: string }> {
  const session = await db.classSession.findUnique({
    where: { id: sessionId },
    include: { instructor: true },
  });
  if (!session) throw new HttpError(404, "That class doesn't exist.");
  if (session.instructor.userId !== accessorUserId) {
    throw new HttpError(403, 'Notes are shown only to the instructor taking that class.');
  }

  const booking = await db.booking.findUnique({
    where: { userId_sessionId: { userId: subjectUserId, sessionId } },
  });
  if (!booking || !FLAGGABLE.includes(booking.status)) {
    throw new HttpError(404, "That person isn't booked into this class.");
  }

  const note = await db.healthNote.findUnique({ where: { userId: subjectUserId } });
  if (!note) throw new HttpError(404, 'No note on file.');

  // Audit first, then decrypt: a crash between the two must not be able to
  // reveal a note that no audit row accounts for. Over-recording is the safe
  // direction for an audit log.
  await db.healthNoteAccess.create({
    data: { subjectUserId, accessorUserId, sessionId },
  });
  return { text: readNoteText(note) };
}
