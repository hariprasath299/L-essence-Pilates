import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/server/lib/session';

// Who is signed in, for the marketing nav (its pages are static, so the nav
// asks after load). Always 200 — "nobody" is an answer, not an error.
export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json(
    { user: user ? { name: user.name, role: user.role } : null },
    { headers: { 'cache-control': 'no-store' } },
  );
}
