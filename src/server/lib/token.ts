import { createHash, randomBytes } from 'node:crypto';

// Opaque bearer tokens (session cookies, password-reset links): 32 random
// bytes, base64url on the wire, only sha256(token + TOKEN_PEPPER) at rest.
// The pepper lives outside the database, so a leaked database alone cannot
// forge or replay a token.

export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  const pepper = process.env.TOKEN_PEPPER;
  if (!pepper) {
    throw new Error('TOKEN_PEPPER is not set — add it to .env.local (see .env.example).');
  }
  return createHash('sha256')
    .update(token + pepper)
    .digest('hex');
}
