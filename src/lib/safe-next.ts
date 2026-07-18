// Guard for ?next= redirect targets (login/signup, checkout return later).
// Only same-origin relative paths pass; anything that could leave the site —
// absolute URLs, protocol-relative //host, backslash tricks — returns null.
// Shared by client pages, so no server-only imports here.
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return null;
  }
  try {
    // belt and braces: resolved against a known origin it must stay there
    if (new URL(next, 'http://n').origin !== 'http://n') return null;
  } catch {
    return null;
  }
  return next;
}
