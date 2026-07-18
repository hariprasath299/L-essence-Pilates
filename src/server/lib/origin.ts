import { HttpError } from './errors';

// CSRF stance (Phase 3): the session cookie is sameSite=lax, PLUS every
// mutating /api route calls this. Browsers attach an Origin header to every
// non-GET request, so a cross-site request forged from a victim's browser
// arrives with a mismatched Origin and is refused. Requests with no Origin
// at all (curl, server-to-server) pass — they never carry a victim's cookie.
// Stripe webhooks and cron routes use their own auth and never call this.
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get('origin');
  if (!origin) return;
  // Vercel terminates TLS upstream; x-forwarded-host is the public host there.
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    if (host && new URL(origin).host === host) return;
  } catch {
    // malformed Origin (e.g. "null") falls through to the refusal
  }
  throw new HttpError(403, 'Cross-origin request refused.');
}
