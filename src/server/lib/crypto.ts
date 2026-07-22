import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Encryption at rest for health notes (MASTER-PROMPT §7, PHASE-8 task 1).
// AES-256-GCM under HEALTH_NOTE_ENC_KEY, a fresh 12-byte IV per write, held
// with the ciphertext in the one column as `v1.<iv>.<tag>.<ciphertext>`
// (base64url). The key lives only in env, so a leaked database alone yields
// no note text.
//
// The member's user id is the additional authenticated data: a ciphertext
// lifted into another member's row fails authentication instead of quietly
// decrypting under the wrong name — the failure mode that matters most when
// the plaintext is somebody's injury history.

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

let cached: { raw: string; key: Buffer } | null = null;

function key(): Buffer {
  const raw = process.env.HEALTH_NOTE_ENC_KEY;
  if (!raw) {
    throw new Error('HEALTH_NOTE_ENC_KEY is not set — add it to .env.local (see .env.example).');
  }
  if (cached?.raw === raw) return cached.key;
  const decoded = Buffer.from(raw, 'base64');
  if (decoded.length !== KEY_BYTES) {
    throw new Error(
      `HEALTH_NOTE_ENC_KEY must decode to ${KEY_BYTES} bytes, got ${decoded.length} — ` +
        'generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"',
    );
  }
  cached = { raw, key: decoded };
  return decoded;
}

export function encryptNote(plaintext: string, aad: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

/**
 * True for values this module wrote. Anything else is a pre-Phase-8 plaintext
 * row that `pnpm notes:encrypt` has not reached yet.
 */
export function isEncrypted(value: string): boolean {
  const parts = value.split('.');
  return (
    parts.length === 4 &&
    parts[0] === VERSION &&
    Buffer.from(parts[1], 'base64url').length === IV_BYTES &&
    Buffer.from(parts[2], 'base64url').length === TAG_BYTES
  );
}

/** Throws if the payload was tampered with, or if `aad` is not the id it was sealed under. */
export function decryptNote(payload: string, aad: string): string {
  const [, ivPart, tagPart, ciphertextPart] = payload.split('.');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivPart, 'base64url'));
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
