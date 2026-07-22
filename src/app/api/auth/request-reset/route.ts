import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { LIMITS, rateLimit } from '@/server/lib/rate-limit';
import { clientIp, emailKey } from '@/server/lib/request';
import { requestPasswordReset } from '@/server/services/auth';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    // per-address as well as per-IP: nobody's inbox should be usable as a
    // mailbomb target by rotating the source address
    const body = await readJson(req);
    const email = emailKey((body as { email?: unknown } | null)?.email);
    await rateLimit(
      [`reset:ip:${clientIp(req)}`, ...(email ? [`reset:email:${email}`] : [])],
      LIMITS.passwordReset,
    );
    await requestPasswordReset(body);
    // same 200 whether or not the email has an account
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
