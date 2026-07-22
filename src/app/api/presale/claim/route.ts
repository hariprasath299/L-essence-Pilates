import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { db } from '@/server/lib/db';
import { assertSameOrigin } from '@/server/lib/origin';
import { LIMITS, rateLimit } from '@/server/lib/rate-limit';
import { clientIp } from '@/server/lib/request';
import { requireUser } from '@/server/lib/session';
import { startClaim } from '@/server/services/presale';

// The signed-in user's own claim — polled by the page's success state while
// the webhook settles the sequence number.
export async function GET() {
  try {
    const user = await requireUser();
    const claim = await db.presaleClaim.findUnique({ where: { userId: user.id } });
    return NextResponse.json({
      claim: claim ? { status: claim.status, sequence: claim.sequence } : null,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(
      [`presale:ip:${clientIp(req)}`, `presale:user:${user.id}`],
      LIMITS.presale,
    );
    const { clientSecret } = await startClaim(user.id);
    return NextResponse.json({ clientSecret });
  } catch (error) {
    return jsonError(error);
  }
}
