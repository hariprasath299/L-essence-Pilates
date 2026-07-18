import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { clientIp, rateLimit } from '@/server/lib/rate-limit';
import { setSessionCookie } from '@/server/lib/session';
import { login } from '@/server/services/auth';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    rateLimit(`login:${clientIp(req)}`);
    const { user, token, expiresAt } = await login(await readJson(req));
    await setSessionCookie(token, expiresAt);
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    return jsonError(error);
  }
}
