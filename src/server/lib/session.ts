import { cookies } from 'next/headers';
import type { Role } from '../../generated/prisma/enums';
import { db } from './db';
import { HttpError } from './errors';
import { assertRole, type RequiredRole } from './roles';
import { generateToken, hashToken } from './token';

// DB-backed sessions. The cookie holds an opaque random token; the database
// holds sha256(token + TOKEN_PEPPER) with an expiry. Record-level functions
// are pure DB (what the tests exercise); the cookie-level helpers below wrap
// them for route handlers and RSC.

export const SESSION_COOKIE = 'session';
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 30 * DAY_MS;
const RENEW_BELOW_MS = 15 * DAY_MS; // sliding renewal once under 15 days remain

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
};

export type ValidatedSession = {
  user: SessionUser;
  expiresAt: Date;
  renewed: boolean;
};

// —— record level ——

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.authSession.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  return { token, expiresAt };
}

export async function validateSessionToken(token: string): Promise<ValidatedSession | null> {
  const session = await db.authSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await db.authSession.deleteMany({ where: { id: session.id } });
    return null;
  }

  let expiresAt = session.expiresAt;
  let renewed = false;
  if (session.expiresAt.getTime() - now < RENEW_BELOW_MS) {
    expiresAt = new Date(now + SESSION_TTL_MS);
    await db.authSession.update({ where: { id: session.id }, data: { expiresAt } });
    renewed = true;
  }

  const { id, name, email, phone, role } = session.user;
  return { user: { id, name, email, phone, role }, expiresAt, renewed };
}

export async function destroySessionByToken(token: string): Promise<void> {
  await db.authSession.deleteMany({ where: { tokenHash: hashToken(token) } });
}

// —— cookie level ——

const cookieOptions = (expires: Date) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production', // localhost dev runs plain http
  sameSite: 'lax' as const,
  path: '/',
  expires,
});

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, '', cookieOptions(new Date(0)));
}

export async function getSessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const validated = await validateSessionToken(token);
  if (!validated) return null;
  if (validated.renewed) {
    // Next only allows cookie writes in route handlers / server actions. In
    // RSC the DB row is already renewed; the cookie keeps its original 30-day
    // life until the next API call refreshes it.
    try {
      await setSessionCookie(token, validated.expiresAt);
    } catch {
      // read-only rendering context
    }
  }
  return validated.user;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, 'Sign in to continue.');
  return user;
}

export async function requireRole(required: RequiredRole): Promise<SessionUser> {
  const user = await requireUser();
  assertRole(user.role, required);
  return user;
}
