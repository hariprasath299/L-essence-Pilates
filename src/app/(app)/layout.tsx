import { roleAllows } from '@/server/lib/roles';
import { getCurrentUser } from '@/server/lib/session';
import { AppBar } from './app-bar';

// Every signed-in screen shares one strip of navigation. Which screens it
// lists follows the same roleAllows checks the pages themselves gate on, so a
// link never leads to a "No access" page. Signed-out visitors get no bar —
// each page redirects them to /login on its own.
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) return children;

  const staffish = user.role !== 'member';
  const links = staffish
    ? [
        { href: '/portal', label: 'Portal' },
        ...(roleAllows(user.role, 'instructor') ? [{ href: '/instructor', label: 'Instructor' }] : []),
        ...(roleAllows(user.role, 'staff') ? [{ href: '/desk', label: 'Desk' }] : []),
        ...(roleAllows(user.role, 'owner') ? [{ href: '/owner', label: 'Owner' }] : []),
      ]
    : [{ href: '/timetable', label: 'Timetable' }];

  return (
    <div className="app-shell">
      <AppBar links={links} />
      {children}
    </div>
  );
}
