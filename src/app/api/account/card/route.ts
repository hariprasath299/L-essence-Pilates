import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { requireUser } from '@/server/lib/session';
import { startCardUpdateForUser } from '@/server/services/billing';

// POST /api/account/card — signed-in card update: hands back a SetupIntent
// secret for the Payment Element. The card only changes when the webhook
// confirms it (setup_intent.succeeded), same as the emailed dunning link.

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { clientSecret } = await startCardUpdateForUser(user.id);
    return NextResponse.json({ clientSecret });
  } catch (error) {
    return jsonError(error);
  }
}
