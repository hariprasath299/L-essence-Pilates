import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/server/lib/api';
import { assertSameOrigin } from '@/server/lib/origin';
import { LIMITS, rateLimit } from '@/server/lib/rate-limit';
import { clientIp } from '@/server/lib/request';
import { startCardUpdate } from '@/server/services/billing';

const bodySchema = z.object({ token: z.string().min(1, 'This card-update link is not valid.') });

// The one-tap card update from the dunning email. No session — the signed
// single-use token in the link is the whole authentication.
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    // per-IP only: there is no account to key on before the token resolves,
    // and the token is what an attacker would be guessing
    await rateLimit([`card-update:ip:${clientIp(req)}`], LIMITS.purchase);
    const { token } = bodySchema.parse(await readJson(req));
    const result = await startCardUpdate(token);
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error);
  }
}
