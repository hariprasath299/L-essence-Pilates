import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { HttpError } from './errors';

// Shared plumbing for the thin /api handlers: read JSON safely, map errors to
// { error } responses. HttpError and Zod messages are written for users;
// everything else is logged and hidden behind a generic 500.

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, 'Send a JSON body.');
  }
}

export function jsonError(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const message = error.issues[0]?.message ?? 'Check the form and try again.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
  console.error(error);
  return NextResponse.json(
    { error: 'Something went wrong on our end. Try again in a moment.' },
    { status: 500 },
  );
}
