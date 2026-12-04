// Where each role's working day starts: the screen "My account" and a plain
// sign-in land on. Kept free of server imports so client components can use it.
export function roleHome(role: string): string {
  if (role === 'owner') return '/owner';
  if (role === 'staff') return '/desk';
  if (role === 'instructor') return '/instructor';
  return '/portal';
}
