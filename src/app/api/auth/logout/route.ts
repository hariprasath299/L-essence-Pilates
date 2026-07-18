import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { clearSessionCookie, getSessionToken } from '@/server/lib/session';
import { logout } from '@/server/services/auth';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    await logout(await getSessionToken());
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
