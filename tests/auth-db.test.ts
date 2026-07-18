import { existsSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { HttpError } from '@/server/lib/errors';

// Integration tests for sessions and the reset flow — run only when Neon
// credentials exist (same gating as seed.test.ts). Every user created here
// carries the EMAIL_SUFFIX and is deleted in afterAll; AuthSession and
// ActionToken rows cascade with the user.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.TOKEN_PEPPER ??= 'vitest-pepper';
process.env.RESEND_API_KEY = ''; // force console mode — tests never send real email

const hasDb = Boolean(process.env.DATABASE_URL);

const EMAIL_SUFFIX = '@phase3-tests.lessence.test';
const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}${EMAIL_SUFFIX}`;
const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!hasDb)('auth (integration — requires DATABASE_URL)', () => {
  afterAll(async () => {
    const { db } = await import('../src/server/lib/db');
    await db.user.deleteMany({ where: { email: { endsWith: EMAIL_SUFFIX } } });
    await db.$disconnect();
  });

  it(
    'signup normalizes email, opens a valid session, and rejects duplicates with 409',
    async () => {
      const { signup } = await import('../src/server/services/auth');
      const { validateSessionToken } = await import('../src/server/lib/session');

      const email = uniqueEmail('signup');
      const { user, token } = await signup({
        name: '  Test One  ',
        email: email.toUpperCase(),
        password: 'first-password-1',
      });
      expect(user.email).toBe(email); // lowercased
      expect(user.name).toBe('Test One'); // trimmed
      expect(user.role).toBe('member');

      const validated = await validateSessionToken(token);
      expect(validated?.user.id).toBe(user.id);
      expect(validated?.renewed).toBe(false); // fresh session, no renewal yet

      const dup = await signup({ name: 'Again', email, password: 'other-password-1' }).catch(
        (e: unknown) => e,
      );
      expect(dup).toBeInstanceOf(HttpError);
      expect((dup as HttpError).status).toBe(409);
    },
    120_000,
  );

  it(
    'sessions expire, slide-renew under 15 days, and die on logout',
    async () => {
      const { signup, logout } = await import('../src/server/services/auth');
      const { validateSessionToken } = await import('../src/server/lib/session');
      const { hashToken } = await import('../src/server/lib/token');
      const { db } = await import('../src/server/lib/db');

      const { token } = await signup({
        name: 'Session Test',
        email: uniqueEmail('session'),
        password: 'session-pass-1',
      });
      const tokenHash = hashToken(token);

      // 10 days remaining → sliding renewal back out to ~30
      await db.authSession.update({
        where: { tokenHash },
        data: { expiresAt: new Date(Date.now() + 10 * DAY_MS) },
      });
      const renewed = await validateSessionToken(token);
      expect(renewed?.renewed).toBe(true);
      expect(renewed!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);
      const row = await db.authSession.findUnique({ where: { tokenHash } });
      expect(row!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);

      // expired → rejected and the row cleaned up
      await db.authSession.update({
        where: { tokenHash },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(await validateSessionToken(token)).toBeNull();
      expect(await db.authSession.findUnique({ where: { tokenHash } })).toBeNull();

      // logout destroys (and is idempotent on a dead token)
      const again = await signup({
        name: 'Session Test 2',
        email: uniqueEmail('session2'),
        password: 'session-pass-2',
      });
      await logout(again.token);
      await logout(again.token);
      expect(await validateSessionToken(again.token)).toBeNull();
    },
    120_000,
  );

  it(
    'wrong password and unknown email fail with the identical error shape',
    async () => {
      const { signup, login } = await import('../src/server/services/auth');

      const email = uniqueEmail('login');
      await signup({ name: 'Login Test', email, password: 'right-password-1' });

      const wrongPassword = await login({ email, password: 'wrong-password-1' }).catch(
        (e: unknown) => e,
      );
      const unknownEmail = await login({
        email: uniqueEmail('ghost'),
        password: 'whatever-password',
      }).catch((e: unknown) => e);

      for (const failure of [wrongPassword, unknownEmail]) {
        expect(failure).toBeInstanceOf(HttpError);
        expect((failure as HttpError).status).toBe(401);
      }
      expect((wrongPassword as HttpError).message).toBe((unknownEmail as HttpError).message);

      await expect(login({ email, password: 'right-password-1' })).resolves.toMatchObject({
        user: { email },
      });
    },
    120_000,
  );

  it(
    'reset tokens are single-use, expire, and revoke every session',
    async () => {
      const { signup, login, createActionToken, resetPassword, requestPasswordReset } =
        await import('../src/server/services/auth');
      const { validateSessionToken } = await import('../src/server/lib/session');
      const { hashToken } = await import('../src/server/lib/token');
      const { db } = await import('../src/server/lib/db');

      const email = uniqueEmail('reset');
      const { user, token: sessionToken } = await signup({
        name: 'Reset Test',
        email,
        password: 'old-password-1',
      });

      const reset1 = await createActionToken(user.id, 'password_reset', 60 * 60 * 1000);
      await resetPassword({ token: reset1, password: 'new-password-1' });

      // every session revoked; old password dead; new one works
      expect(await validateSessionToken(sessionToken)).toBeNull();
      await expect(login({ email, password: 'old-password-1' })).rejects.toMatchObject({
        status: 401,
      });
      await expect(login({ email, password: 'new-password-1' })).resolves.toBeTruthy();

      // single-use
      await expect(resetPassword({ token: reset1, password: 'sneaky-password-1' })).rejects.toMatchObject(
        { status: 400 },
      );

      // expired
      const reset2 = await createActionToken(user.id, 'password_reset', 60 * 60 * 1000);
      await db.actionToken.update({
        where: { tokenHash: hashToken(reset2) },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await expect(resetPassword({ token: reset2, password: 'expired-password-1' })).rejects.toMatchObject(
        { status: 400 },
      );

      // unknown token
      await expect(resetPassword({ token: 'garbage-token', password: 'whatever-pass-1' })).rejects.toMatchObject(
        { status: 400 },
      );

      // requesting a reset for an unknown email resolves quietly (no enumeration)
      await expect(requestPasswordReset({ email: uniqueEmail('nobody') })).resolves.toBeUndefined();
    },
    120_000,
  );
});
