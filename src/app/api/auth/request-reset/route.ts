import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { clientIp, rateLimit } from '@/server/lib/rate-limit';
import { requestPasswordReset } from '@/server/services/auth';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    rateLimit(`request-reset:${clientIp(req)}`);
    await requestPasswordReset(await readJson(req));
    // same 200 whether or not the email has an account
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
