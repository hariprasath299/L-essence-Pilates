import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { LIMITS, rateLimit } from '@/server/lib/rate-limit';
import { clientIp, emailKey } from '@/server/lib/request';
import { setSessionCookie } from '@/server/lib/session';
import { login } from '@/server/services/auth';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    // read the body first so the account limb of the limit has an email to
    // charge — a stuffing run rotating IPs still burns down one bucket
    const body = await readJson(req);
    const email = emailKey((body as { email?: unknown } | null)?.email);
    await rateLimit(
      [`login:ip:${clientIp(req)}`, ...(email ? [`login:email:${email}`] : [])],
      LIMITS.login,
    );
    const { user, token, expiresAt } = await login(body);
    await setSessionCookie(token, expiresAt);
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    return jsonError(error);
  }
}
