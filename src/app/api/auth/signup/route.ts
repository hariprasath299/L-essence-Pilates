import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { setSessionCookie } from '@/server/lib/session';
import { signup } from '@/server/services/auth';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { user, token, expiresAt } = await signup(await readJson(req));
    await setSessionCookie(token, expiresAt);
    return NextResponse.json({ ok: true, user }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
