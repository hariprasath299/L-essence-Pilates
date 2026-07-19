import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { requireUser } from '@/server/lib/session';
import { freezeMembership } from '@/server/services/billing';

const bodySchema = z.object({
  weeks: z.number({ error: 'Freezes run in whole weeks — one to six.' }),
});

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { weeks } = bodySchema.parse(await readJson(req));
    await freezeMembership(user.id, weeks);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
