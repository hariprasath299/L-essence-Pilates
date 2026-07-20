import { BookingStatus } from '../../generated/prisma/enums';
import { db } from '../lib/db';
import { HttpError } from '../lib/errors';

// Health & injury notes (MASTER-PROMPT §3.14, §7). Sensitive data, so the
// rules are structural: one note per member, saved only with explicit
// versioned consent; the text is revealed only to the instructor actually
// taking a session the member is booked into, and every reveal writes a
// HealthNoteAccess audit row. Withdrawing consent hard-deletes immediately
// (the spec allows 24h; PHASE-8 confirms immediate is the implementation).
// Storage: the column is named textEncrypted but holds plaintext until the
// Phase 8 crypto pass — PHASE-8 task 1 explicitly migrates plaintext rows.

export const HEALTH_CONSENT_VERSION = 2;

const NOTE_MAX_CHARS = 2000;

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
    text: note.textEncrypted,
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
  await db.healthNote.upsert({
    where: { userId },
    create: {
      userId,
      textEncrypted: trimmed,
      consentVersion: HEALTH_CONSENT_VERSION,
      consentedAt: now,
    },
    update: {
      textEncrypted: trimmed,
      consentVersion: HEALTH_CONSENT_VERSION,
      consentedAt: now,
    },
  });
}

/** Withdraw consent: hard-delete the note. Audit rows remain. Idempotent. */
export async function withdrawHealthNoteConsent(userId: string): Promise<void> {
  await db.healthNote.deleteMany({ where: { userId } });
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

  await db.healthNoteAccess.create({
    data: { subjectUserId, accessorUserId, sessionId },
  });
  return { text: note.textEncrypted };
}
