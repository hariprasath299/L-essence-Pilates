import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { resetPassword } from '@/server/services/auth';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    await resetPassword(await readJson(req));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
