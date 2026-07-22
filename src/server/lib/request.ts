// Pure things derived from an incoming Request. Kept apart from rate-limit.ts
// so that reading them costs nothing: that module reaches for the database at
// import time, and these are wanted in places (and tests) that have none.

export function clientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
}

/** Normalised so `Bob@X.com ` and `bob@x.com` share one rate-limit bucket. */
export function emailKey(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null;
}
