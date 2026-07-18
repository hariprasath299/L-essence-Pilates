import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';

// argon2id with @node-rs/argon2 library defaults (OWASP-aligned: 19 MiB
// memory, 2 iterations). Each hash string embeds its own parameters, so the
// defaults can rise later without invalidating stored hashes.

export function hash(password: string): Promise<string> {
  return argon2Hash(password);
}

export async function verify(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await argon2Verify(passwordHash, password);
  } catch {
    return false; // malformed stored hash reads as a failed match, never a crash
  }
}
