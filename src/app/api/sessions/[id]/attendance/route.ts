import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { HttpError } from '@/server/lib/errors';
import { assertSameOrigin } from '@/server/lib/origin';
import { roleAllows } from '@/server/lib/roles';
import { requireUser } from '@/server/lib/session';
import { markAttendance } from '@/server/services/booking';

const bodySchema = z.object({
  userId: z.string().min(1, 'Say whose attendance this is.'),
  status: z.enum(['attended', 'no_show'], { error: 'Attendance is attended or no_show.' }),
});

// instructor, staff, or owner — the only roles that take a roll
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    if (!roleAllows(user.role, 'instructor') && !roleAllows(user.role, 'staff')) {
      throw new HttpError(403, "You don't have access to that.");
    }
    const { id: sessionId } = await params;
    const { userId, status } = bodySchema.parse(await readJson(req));
    await markAttendance(sessionId, userId, status);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
