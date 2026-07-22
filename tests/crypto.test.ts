import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decryptNote, encryptNote, isEncrypted } from '../src/server/lib/crypto';

// PHASE-8 task 1. Health notes are the app's only column of genuinely
// sensitive personal data, so the crypto gets asserted rather than assumed:
// that ciphertext really is ciphertext, that tampering is detected, and that a
// note sealed for one member cannot be read as another's.

const KEY_A = randomBytes(32).toString('base64');
const KEY_B = randomBytes(32).toString('base64');
const USER_A = 'cuid_member_a';
const USER_B = 'cuid_member_b';

const original = process.env.HEALTH_NOTE_ENC_KEY;
beforeEach(() => {
  process.env.HEALTH_NOTE_ENC_KEY = KEY_A;
});
afterEach(() => {
  process.env.HEALTH_NOTE_ENC_KEY = original;
});

describe('health-note encryption', () => {
  it('round-trips text, including unicode and the 2000-char maximum', () => {
    const samples = [
      'Lower back — disc bulge L4/L5. No spinal flexion under load.',
      'Recovering from a caesarean; cleared by GP 6 weeks ago. Naïve to reformer.',
      '膝の怪我 — avoid deep knee flexion. 🩺',
      'x'.repeat(2000),
      '',
    ];
    for (const text of samples) {
      expect(decryptNote(encryptNote(text, USER_A), USER_A)).toBe(text);
    }
  });

  it('leaves no plaintext in the stored value', () => {
    const text = 'Shoulder impingement, left side';
    const sealed = encryptNote(text, USER_A);
    expect(sealed).not.toContain(text);
    expect(sealed).not.toContain('Shoulder');
    expect(sealed).not.toContain('impingement');
    // and the whole payload decodes to bytes, not readable text
    const [, , , ciphertext] = sealed.split('.');
    expect(Buffer.from(ciphertext, 'base64url').toString('utf8')).not.toContain('Shoulder');
  });

  it('uses a fresh IV per write, so the same note seals differently each time', () => {
    const text = 'Hypermobility — cue end-range control';
    const first = encryptNote(text, USER_A);
    const second = encryptNote(text, USER_A);
    expect(first).not.toBe(second);
    expect(first.split('.')[1]).not.toBe(second.split('.')[1]);
    expect(decryptNote(first, USER_A)).toBe(decryptNote(second, USER_A));
  });

  it('refuses a note sealed for another member (user id is the AAD)', () => {
    const sealed = encryptNote('Pregnancy, second trimester', USER_A);
    expect(() => decryptNote(sealed, USER_B)).toThrow();
    expect(decryptNote(sealed, USER_A)).toBe('Pregnancy, second trimester');
  });

  it('refuses a tampered ciphertext, tag, or IV', () => {
    const sealed = encryptNote('Achilles tendinopathy — no jumping', USER_A);
    const [version, iv, tag, ciphertext] = sealed.split('.');
    const flip = (part: string) => {
      const bytes = Buffer.from(part, 'base64url');
      bytes[0] ^= 0x01;
      return bytes.toString('base64url');
    };
    expect(() => decryptNote([version, iv, tag, flip(ciphertext)].join('.'), USER_A)).toThrow();
    expect(() => decryptNote([version, iv, flip(tag), ciphertext].join('.'), USER_A)).toThrow();
    expect(() => decryptNote([version, flip(iv), tag, ciphertext].join('.'), USER_A)).toThrow();
  });

  it('refuses to decrypt under a different key', () => {
    const sealed = encryptNote('Rotator cuff repair 2024', USER_A);
    process.env.HEALTH_NOTE_ENC_KEY = KEY_B;
    expect(() => decryptNote(sealed, USER_A)).toThrow();
  });

  it('distinguishes sealed values from pre-Phase-8 plaintext rows', () => {
    expect(isEncrypted(encryptNote('anything', USER_A))).toBe(true);
    for (const plaintext of [
      'Lower back pain',
      '',
      'v1.short.parts.here',
      'v1.not-base64!!.nope.nope',
      'v2.aaaa.bbbb.cccc',
      'no dots at all',
    ]) {
      expect(isEncrypted(plaintext), plaintext).toBe(false);
    }
  });

  it('fails loudly on a missing or wrong-length key', () => {
    delete process.env.HEALTH_NOTE_ENC_KEY;
    expect(() => encryptNote('x', USER_A)).toThrow(/HEALTH_NOTE_ENC_KEY is not set/);

    process.env.HEALTH_NOTE_ENC_KEY = randomBytes(21).toString('base64');
    expect(() => encryptNote('x', USER_A)).toThrow(/must decode to 32 bytes, got 21/);
  });
});
