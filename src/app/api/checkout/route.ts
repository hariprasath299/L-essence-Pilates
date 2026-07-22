import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { LIMITS, rateLimit } from '@/server/lib/rate-limit';
import { clientIp } from '@/server/lib/request';
import { requireUser } from '@/server/lib/session';
import { startMembershipCheckout } from '@/server/services/billing';

const bodySchema = z.object({
  plan: z.enum(['one', 'two', 'unlimited'], { error: 'Pick a membership plan.' }),
});

// Start (or resume) a membership checkout: returns the first invoice's
// PaymentIntent secret for the Payment Element. Nothing becomes a membership
// until the invoice.paid webhook lands.
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(
      [`checkout:ip:${clientIp(req)}`, `checkout:user:${user.id}`],
      LIMITS.purchase,
    );
    const { plan } = bodySchema.parse(await readJson(req));
    const result = await startMembershipCheckout(user.id, plan);
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error);
  }
}
