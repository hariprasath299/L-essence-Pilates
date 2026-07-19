import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { requireUser } from '@/server/lib/session';
import { cancel } from '@/server/services/booking';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { sessionId } = await params;
    const result = await cancel(user.id, sessionId);
    return NextResponse.json({ ok: true, refunded: result.refunded });
  } catch (error) {
    return jsonError(error);
  }
}
