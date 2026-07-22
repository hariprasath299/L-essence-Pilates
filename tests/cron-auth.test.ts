import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// PHASE-8 task 4: every /api/cron/* route must refuse a missing, wrong, or
// malformed bearer, and must fail closed when CRON_SECRET is unset — a deploy
// that forgot the env var cannot be allowed to leave the jobs open. The work
// each cron does is covered by its own suite; what is asserted here is that
// none of it runs without the secret.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}

const SECRET = 'cron-secret-under-test';

// the work behind each cron, mocked: reaching any of these is the failure
const extendTimetable = vi.fn();
const expireStaleClaims = vi.fn();
const runRefundGuard = vi.fn();
vi.mock('@/server/services/booking', () => ({ extendTimetable }));
vi.mock('@/server/services/presale', () => ({ expireStaleClaims, runRefundGuard }));
vi.mock('@/server/services/credits', () => ({ expireCredits: vi.fn() }));
vi.mock('@/server/lib/db', () => ({
  db: { creditGrant: { findMany: vi.fn() }, $transaction: vi.fn() },
}));
vi.mock('@/server/lib/rate-limit', () => ({ sweepRateLimits: vi.fn() }));

const ROUTES = [
  { job: 'credit-expiry', path: '../src/app/api/cron/credit-expiry/route' },
  { job: 'presale-refund-guard', path: '../src/app/api/cron/presale-refund-guard/route' },
  { job: 'timetable-extend', path: '../src/app/api/cron/timetable-extend/route' },
] as const;

const call = async (path: string, headers: HeadersInit = {}) => {
  const { GET } = await import(path);
  return GET(new Request('http://localhost/api/cron/x', { headers }));
};

const original = process.env.CRON_SECRET;
beforeEach(() => {
  process.env.CRON_SECRET = SECRET;
  for (const mock of [extendTimetable, expireStaleClaims, runRefundGuard]) {
    mock.mockReset().mockResolvedValue(0);
  }
});
afterEach(() => {
  process.env.CRON_SECRET = original;
});

describe.each(ROUTES)('$job cron auth', ({ path }) => {
  const REFUSED: [string, HeadersInit][] = [
    ['no authorization header', {}],
    ['the wrong secret', { authorization: 'Bearer not-the-secret' }],
    ['the right secret without the Bearer scheme', { authorization: SECRET }],
    ['an empty bearer', { authorization: 'Bearer ' }],
    ['the secret in the wrong header', { 'x-cron-secret': SECRET }],
  ];

  it.each(REFUSED)('401s on %s, without doing any work', async (_label, headers) => {
    const res = await call(path, headers);
    expect(res.status).toBe(401);
    expect(extendTimetable).not.toHaveBeenCalled();
    expect(expireStaleClaims).not.toHaveBeenCalled();
    expect(runRefundGuard).not.toHaveBeenCalled();
  });

  it('401s when CRON_SECRET is unset, rather than letting anything through', async () => {
    delete process.env.CRON_SECRET;
    for (const headers of [{}, { authorization: 'Bearer ' }, { authorization: 'Bearer undefined' }]) {
      const res = await call(path, headers);
      expect(res.status).toBe(401);
    }
    expect(extendTimetable).not.toHaveBeenCalled();
    expect(expireStaleClaims).not.toHaveBeenCalled();
    expect(runRefundGuard).not.toHaveBeenCalled();
  });
});
