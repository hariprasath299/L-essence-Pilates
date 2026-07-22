import { existsSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';

// PHASE-8 task 1, storage half: the unit tests in crypto.test.ts prove the
// cipher; these prove the column. What lands in Postgres must be ciphertext,
// the service must still hand plaintext back to the people entitled to it,
// and the migration must convert any pre-Phase-8 row exactly once.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.TOKEN_PEPPER ??= 'vitest-pepper';

const hasDb = Boolean(process.env.DATABASE_URL);
const hasKey = Boolean(process.env.HEALTH_NOTE_ENC_KEY);

const EMAIL_SUFFIX = '@phase8-notes.lessence.test';
const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}${EMAIL_SUFFIX}`;

describe.skipIf(!hasDb || !hasKey)('health notes at rest (integration)', () => {
  const makeMember = async (tag: string) => {
    const { db } = await import('../src/server/lib/db');
    return db.user.create({
      data: { name: `Member ${tag}`, email: uniqueEmail(tag), passwordHash: 'x' },
    });
  };

  afterAll(async () => {
    const { db } = await import('../src/server/lib/db');
    const users = await db.user.findMany({
      where: { email: { endsWith: EMAIL_SUFFIX } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await db.healthNoteAccess.deleteMany({ where: { subjectUserId: { in: ids } } });
    await db.healthNote.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  });

  it('stores ciphertext and returns plaintext to the member', async () => {
    const { db } = await import('../src/server/lib/db');
    const { isEncrypted } = await import('../src/server/lib/crypto');
    const { getHealthNote, saveHealthNote } = await import('../src/server/services/health-notes');
    const member = await makeMember('at-rest');
    const text = 'Lumbar disc bulge L4/L5 — no loaded spinal flexion.';

    await saveHealthNote(member.id, text, true);

    const row = await db.healthNote.findUniqueOrThrow({ where: { userId: member.id } });
    expect(isEncrypted(row.textEncrypted)).toBe(true);
    expect(row.textEncrypted).not.toContain('Lumbar');
    expect(row.textEncrypted).not.toContain('L4/L5');
    expect(row.textEncrypted).not.toContain(text);

    expect((await getHealthNote(member.id))?.text).toBe(text);
  });

  it('re-seals with a fresh IV on every save', async () => {
    const { db } = await import('../src/server/lib/db');
    const { getHealthNote, saveHealthNote } = await import('../src/server/services/health-notes');
    const member = await makeMember('rotate');
    const text = 'Hypermobility — cue end-range control.';

    await saveHealthNote(member.id, text, true);
    const first = (await db.healthNote.findUniqueOrThrow({ where: { userId: member.id } }))
      .textEncrypted;
    await saveHealthNote(member.id, text, true);
    const second = (await db.healthNote.findUniqueOrThrow({ where: { userId: member.id } }))
      .textEncrypted;

    expect(second).not.toBe(first);
    expect((await getHealthNote(member.id))?.text).toBe(text);
  });

  it('migrates a pre-Phase-8 plaintext row exactly once, and tolerates it until then', async () => {
    const { db } = await import('../src/server/lib/db');
    const { isEncrypted } = await import('../src/server/lib/crypto');
    const { encryptPlaintextNotes, getHealthNote, HEALTH_CONSENT_VERSION } = await import(
      '../src/server/services/health-notes'
    );
    const member = await makeMember('legacy');
    const legacy = 'Recovering from a caesarean; GP cleared 6 weeks ago.';

    // exactly what Phase 7 wrote: the plaintext straight into the column
    await db.healthNote.create({
      data: {
        userId: member.id,
        textEncrypted: legacy,
        consentVersion: HEALTH_CONSENT_VERSION,
        consentedAt: new Date(),
      },
    });

    // readable before the migration rather than throwing at an instructor
    expect((await getHealthNote(member.id))?.text).toBe(legacy);

    const first = await encryptPlaintextNotes();
    expect(first.converted).toBeGreaterThanOrEqual(1);
    expect(first.failed).toEqual([]);
    expect(first.plaintextLeft).toEqual([]);

    const row = await db.healthNote.findUniqueOrThrow({ where: { userId: member.id } });
    expect(isEncrypted(row.textEncrypted)).toBe(true);
    expect(row.textEncrypted).not.toContain('caesarean');
    expect((await getHealthNote(member.id))?.text).toBe(legacy);

    // idempotent: nothing left to convert
    const second = await encryptPlaintextNotes();
    expect(second.converted).toBe(0);
    expect(second.plaintextLeft).toEqual([]);
    expect(
      (await db.healthNote.findUniqueOrThrow({ where: { userId: member.id } })).textEncrypted,
    ).toBe(row.textEncrypted);
  });

  it('hard-deletes on consent withdrawal, leaving no ciphertext behind', async () => {
    const { db } = await import('../src/server/lib/db');
    const { getHealthNote, saveHealthNote, withdrawHealthNoteConsent } = await import(
      '../src/server/services/health-notes'
    );
    const member = await makeMember('withdraw');

    await saveHealthNote(member.id, 'Achilles tendinopathy — no jumping.', true);
    await withdrawHealthNoteConsent(member.id);

    expect(await db.healthNote.findUnique({ where: { userId: member.id } })).toBeNull();
    expect(await getHealthNote(member.id)).toBeNull();
  });
});
