import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { HttpError } from '@/server/lib/errors';
import { assertSameOrigin } from '@/server/lib/origin';
import { roleAllows } from '@/server/lib/roles';
import { requireUser } from '@/server/lib/session';
import { revealHealthNote } from '@/server/services/health-notes';

// POST /api/sessions/:id/health-note — reveal one member's note to the
// instructor taking that class. The role check here is only the outer door:
// revealHealthNote re-checks that the caller is *this* session's instructor
// and that the member is actually on the roster, then writes the audit row.

const bodySchema = z.object({
  userId: z.string().min(1, 'Say whose note this is.'),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    if (!roleAllows(user.role, 'instructor')) {
      throw new HttpError(403, 'Notes are shown only to the instructor taking that class.');
    }
    const { id: sessionId } = await params;
    const { userId } = bodySchema.parse(await readJson(req));
    const { text } = await revealHealthNote(user.id, userId, sessionId);
    return NextResponse.json({ text });
  } catch (error) {
    return jsonError(error);
  }
}
