import { describe, expect, it } from 'vitest';
import { Role } from '@/generated/prisma/enums';
import { safeNextPath } from '@/lib/safe-next';
import { HttpError } from '@/server/lib/errors';
import { assertSameOrigin } from '@/server/lib/origin';
import { hash, verify } from '@/server/lib/password';
import { clientIp, rateLimit } from '@/server/lib/rate-limit';
import { assertRole, roleAllows } from '@/server/lib/roles';
import { generateToken, hashToken } from '@/server/lib/token';

// Pure units — nothing here touches the database. The session/reset flows
// that do are in auth-db.test.ts, gated on DATABASE_URL like the seed tests.

process.env.TOKEN_PEPPER ??= 'vitest-pepper';

describe('password hashing', () => {
  it('argon2id round-trip; wrong password and malformed hash both read false', async () => {
    const stored = await hash('correct-horse-battery');
    expect(stored.startsWith('$argon2id$')).toBe(true);
    expect(await verify(stored, 'correct-horse-battery')).toBe(true);
    expect(await verify(stored, 'wrong-horse-battery')).toBe(false);
    expect(await verify('not-a-hash-at-all', 'anything')).toBe(false);
  });
});

describe('opaque tokens', () => {
  it('generates unique base64url tokens and peppered sha256 hex hashes', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes, base64url, unpadded
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).toBe(hashToken(a)); // deterministic per pepper
    expect(hashToken(a)).not.toBe(hashToken(b));
  });
});

describe('role guards', () => {
  it('matrix: owner passes everything, others pass only their own guard', () => {
    // member
    expect(roleAllows(Role.member, 'instructor')).toBe(false);
    expect(roleAllows(Role.member, 'staff')).toBe(false);
    expect(roleAllows(Role.member, 'owner')).toBe(false);
    // instructor
    expect(roleAllows(Role.instructor, 'instructor')).toBe(true);
    expect(roleAllows(Role.instructor, 'staff')).toBe(false);
    expect(roleAllows(Role.instructor, 'owner')).toBe(false);
    // staff
    expect(roleAllows(Role.staff, 'instructor')).toBe(false);
    expect(roleAllows(Role.staff, 'staff')).toBe(true);
    expect(roleAllows(Role.staff, 'owner')).toBe(false);
    // owner is a superset
    expect(roleAllows(Role.owner, 'instructor')).toBe(true);
    expect(roleAllows(Role.owner, 'staff')).toBe(true);
    expect(roleAllows(Role.owner, 'owner')).toBe(true);
  });

  it('member hitting a staff guard throws a 403; owner passes it', () => {
    let thrown: unknown;
    try {
      assertRole(Role.member, 'staff');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(HttpError);
    expect((thrown as HttpError).status).toBe(403);
    expect(() => assertRole(Role.owner, 'staff')).not.toThrow();
  });
});

describe('?next= redirect validation', () => {
  it('accepts only same-origin relative paths', () => {
    expect(safeNextPath('/checkout?plan=two')).toBe('/checkout?plan=two');
    expect(safeNextPath('/portal#top')).toBe('/portal#top');
    expect(safeNextPath('/')).toBe('/');
  });

  it('rejects absolute, protocol-relative, backslash and schemeful targets', () => {
    expect(safeNextPath('https://evil.com')).toBeNull();
    expect(safeNextPath('//evil.com')).toBeNull();
    expect(safeNextPath('/\\evil.com')).toBeNull();
    expect(safeNextPath('javascript:alert(1)')).toBeNull();
    expect(safeNextPath('checkout')).toBeNull();
    expect(safeNextPath('')).toBeNull();
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
  });
});

describe('same-origin assertion (CSRF)', () => {
  const post = (headers: Record<string, string>) =>
    new Request('http://localhost:3000/api/auth/login', { method: 'POST', headers });

  it('passes matching Origin, and requests with no Origin at all', () => {
    expect(() =>
      assertSameOrigin(post({ origin: 'http://localhost:3000', host: 'localhost:3000' })),
    ).not.toThrow();
    expect(() => assertSameOrigin(post({ host: 'localhost:3000' }))).not.toThrow();
  });

  it('refuses mismatched, malformed, and "null" Origins with a 403', () => {
    for (const origin of ['https://evil.com', 'null', 'not a url']) {
      let thrown: unknown;
      try {
        assertSameOrigin(post({ origin, host: 'localhost:3000' }));
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(HttpError);
      expect((thrown as HttpError).status).toBe(403);
    }
  });

  it('honors x-forwarded-host in front of a proxy', () => {
    expect(() =>
      assertSameOrigin(
        post({
          origin: 'https://lessence.com.au',
          host: 'internal.vercel.app',
          'x-forwarded-host': 'lessence.com.au',
        }),
      ),
    ).not.toThrow();
  });
});

describe('naive rate limit', () => {
  it('allows 10 per minute per key, then throws 429; other keys unaffected', () => {
    const key = `test:${Date.now()}:${Math.random()}`;
    for (let i = 0; i < 10; i += 1) expect(() => rateLimit(key)).not.toThrow();
    let thrown: unknown;
    try {
      rateLimit(key);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(HttpError);
    expect((thrown as HttpError).status).toBe(429);
    expect(() => rateLimit(`${key}:other`)).not.toThrow();
  });

  it('takes the first x-forwarded-for hop as the client ip', () => {
    const req = new Request('http://x/', {
      headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
    });
    expect(clientIp(req)).toBe('203.0.113.9');
    expect(clientIp(new Request('http://x/'))).toBe('local');
  });
});
