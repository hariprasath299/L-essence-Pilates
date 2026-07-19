import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { requireUser } from '@/server/lib/session';
import { cancelMembership } from '@/server/services/billing';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { cancelAt } = await cancelMembership(user.id);
    return NextResponse.json({ ok: true, cancelAt });
  } catch (error) {
    return jsonError(error);
  }
}
