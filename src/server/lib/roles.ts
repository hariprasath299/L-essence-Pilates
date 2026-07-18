import { Role } from '../../generated/prisma/enums';
import { HttpError } from './errors';

// Pure role logic, kept free of database imports so the guard matrix is unit
// testable. The cookie-reading guards in session.ts build on these.

export type RequiredRole = 'instructor' | 'staff' | 'owner';

// owner is a superset and passes every guard; staff routes accept owner;
// instructor routes accept instructors (and owner). Members only pass the
// plain signed-in check.
export function roleAllows(actual: Role, required: RequiredRole): boolean {
  return actual === Role.owner || actual === required;
}

export function assertRole(role: Role, required: RequiredRole): void {
  if (!roleAllows(role, required)) {
    throw new HttpError(403, "You don't have access to that.");
  }
}
