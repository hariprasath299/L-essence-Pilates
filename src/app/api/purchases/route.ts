import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { LIMITS, rateLimit } from '@/server/lib/rate-limit';
import { clientIp } from '@/server/lib/request';
import { requireUser } from '@/server/lib/session';
import { startPurchase } from '@/server/services/purchases';

const bodySchema = z.object({
  product: z.enum(['casual', 'pack_5', 'pack_10', 'intro'], { error: 'Pick a pack.' }),
});

// One-off purchase (casual / packs / intro): returns a PaymentIntent secret.
// Credits are granted by the payment_intent.succeeded webhook, never here.
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    // after requireUser so the limit can name the account: an anonymous flood
    // costs the same session lookup either way
    const user = await requireUser();
    await rateLimit(
      [`purchase:ip:${clientIp(req)}`, `purchase:user:${user.id}`],
      LIMITS.purchase,
    );
    const { product } = bodySchema.parse(await readJson(req));
    const result = await startPurchase(user.id, product);
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error);
  }
}
