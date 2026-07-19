import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { requireUser } from '@/server/lib/session';
import { book } from '@/server/services/booking';

const bodySchema = z.object({
  sessionId: z.string().min(1, 'Pick a class to book.'),
});

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { sessionId } = bodySchema.parse(await readJson(req));
    const result = await book(user.id, sessionId);
    return NextResponse.json({ ok: true, spentCredit: result.spentCredit });
  } catch (error) {
    return jsonError(error);
  }
}
