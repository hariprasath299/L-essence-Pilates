import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { requireUser } from '@/server/lib/session';
import { saveHealthNote, withdrawHealthNoteConsent } from '@/server/services/health-notes';

// POST saves (or replaces) the member's health note — consent is explicit in
// the body, not implied. DELETE withdraws consent and hard-deletes the note.

const bodySchema = z.object({
  text: z.string(),
  consent: z.boolean(),
});

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { text, consent } = bodySchema.parse(await readJson(req));
    await saveHealthNote(user.id, text, consent);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await withdrawHealthNoteConsent(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
