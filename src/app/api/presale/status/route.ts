import { NextResponse } from 'next/server';
import { jsonError } from '@/server/lib/api';
import { getStatus } from '@/server/services/presale';

// Public counter feed — the presale page polls this every ~15s.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await getStatus());
  } catch (error) {
    return jsonError(error);
  }
}
