import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { requireUser } from '@/server/lib/session';
import { resumeMembership } from '@/server/services/billing';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await resumeMembership(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
