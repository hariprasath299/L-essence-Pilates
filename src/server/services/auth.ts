import { z } from 'zod';
import { TokenPurpose } from '../../generated/prisma/enums';
import { db } from '../lib/db';
import { passwordResetEmail, sendEmail } from '../lib/email';
import { HttpError } from '../lib/errors';
import { hash, verify } from '../lib/password';
import { createSession, destroySessionByToken, type SessionUser } from '../lib/session';
import { generateToken, hashToken } from '../lib/token';

// Auth business rules. Pure service: no Request/Response, no cookies — the
// /api/auth/* handlers adapt HTTP on the outside (CLAUDE.md layering).
// Services take unknown input and Zod-parse it themselves, so they are the
// single validation point whether called from a route or a test.

const emailField = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email.'));
const passwordField = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(200, 'Password must be at most 200 characters.');

export const signupInput = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(200, 'Enter a shorter name.'),
  email: emailField,
  phone: z.string().trim().max(40, 'Enter a shorter mobile number.').optional(),
  password: passwordField,
});

export const loginInput = z.object({
  email: emailField,
  password: z.string().min(1, 'Enter your password.').max(200, 'Enter a shorter password.'),
});

export const requestResetInput = z.object({ email: emailField });

export const resetInput = z.object({
  token: z.string().min(1, 'That reset link is incomplete.'),
  password: passwordField,
});

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 60 minutes, single use
const BAD_CREDENTIALS = 'Email or password is incorrect.';
const RESET_REJECTED = 'That reset link has expired or already been used. Request a new one.';
const DUPLICATE_EMAIL = 'An account with that email already exists. Sign in instead.';

// argon2-verify against a real hash even when the email is unknown, so both
// login failure paths cost the same and return the same error.
let dummyHashPromise: Promise<string> | undefined;
const dummyHash = () => (dummyHashPromise ??= hash('not-any-real-password'));

type AuthenticatedSession = { user: SessionUser; token: string; expiresAt: Date };

const sanitize = (user: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: SessionUser['role'];
}): SessionUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
});

export async function signup(input: unknown): Promise<AuthenticatedSession> {
  const { name, email, phone, password } = signupInput.parse(input);

  if (await db.user.findUnique({ where: { email } })) {
    throw new HttpError(409, DUPLICATE_EMAIL);
  }

  const passwordHash = await hash(password);
  let user;
  try {
    user = await db.user.create({ data: { name, email, phone: phone || null, passwordHash } });
  } catch (error) {
    // unique-constraint race with the pre-check above
    if ((error as { code?: string }).code === 'P2002') throw new HttpError(409, DUPLICATE_EMAIL);
    throw error;
  }

  const session = await createSession(user.id);
  return { user: sanitize(user), ...session };
}

export async function login(input: unknown): Promise<AuthenticatedSession> {
  const { email, password } = loginInput.parse(input);

  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    await verify(await dummyHash(), password); // burn the same time as a real check
    throw new HttpError(401, BAD_CREDENTIALS);
  }
  if (!(await verify(user.passwordHash, password))) {
    throw new HttpError(401, BAD_CREDENTIALS);
  }

  const session = await createSession(user.id);
  return { user: sanitize(user), ...session };
}

export async function logout(token: string | null): Promise<void> {
  if (token) await destroySessionByToken(token);
}

export async function createActionToken(
  userId: string,
  purpose: TokenPurpose,
  ttlMs: number,
): Promise<string> {
  const token = generateToken();
  await db.actionToken.create({
    data: { tokenHash: hashToken(token), purpose, userId, expiresAt: new Date(Date.now() + ttlMs) },
  });
  return token;
}

// Always resolves, whether or not the email has an account — the route
// returns the same 200 either way, so there is no account enumeration.
export async function requestPasswordReset(input: unknown): Promise<void> {
  const { email } = requestResetInput.parse(input);

  const user = await db.user.findUnique({ where: { email } });
  if (!user) return;

  const token = await createActionToken(user.id, TokenPurpose.password_reset, RESET_TOKEN_TTL_MS);
  const base = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const link = `${base}/reset-password?token=${token}`;

  try {
    await sendEmail({ to: user.email, ...passwordResetEmail(user.name, link) });
  } catch (error) {
    // A send failure must not turn into a 500 that leaks account existence.
    console.error('password-reset email failed:', error);
  }
}

export async function resetPassword(input: unknown): Promise<void> {
  const { token, password } = resetInput.parse(input);
  const tokenHash = hashToken(token);
  const passwordHash = await hash(password); // slow work outside the transaction

  await db.$transaction(async (tx) => {
    const actionToken = await tx.actionToken.findUnique({ where: { tokenHash } });
    if (
      !actionToken ||
      actionToken.purpose !== TokenPurpose.password_reset ||
      actionToken.expiresAt.getTime() <= Date.now()
    ) {
      throw new HttpError(400, RESET_REJECTED);
    }

    // single-use, race-safe: only one caller can flip usedAt from null
    const consumed = await tx.actionToken.updateMany({
      where: { id: actionToken.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) throw new HttpError(400, RESET_REJECTED);

    await tx.user.update({ where: { id: actionToken.userId }, data: { passwordHash } });
    // revoke every session — a reset means the old password may be hostile
    await tx.authSession.deleteMany({ where: { userId: actionToken.userId } });
  });
}
