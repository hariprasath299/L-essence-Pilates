import { DateTime } from 'luxon';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { roleAllows } from '@/server/lib/roles';
import { getCurrentUser } from '@/server/lib/session';
import { MEL } from '@/server/lib/time';
import { deskDay } from '@/server/services/staff';
import '../staff.css';
import { DeskView } from './desk-view';

// Front desk (prototype/desk.html, MASTER-PROMPT §3.15): today's roster,
// one-tap check-in. Staff and owner only.

export const metadata: Metadata = { title: "Front desk — L'Essence Pilates" };

export const dynamic = 'force-dynamic';

export default async function DeskPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent('/desk')}`);
  if (!roleAllows(user.role, 'staff')) {
    return (
      <div className="pg-gate">
        <h1>No access</h1>
        <p>You don&rsquo;t have access to that. If that looks wrong, ask Claire.</p>
      </div>
    );
  }

  const now = DateTime.now().setZone(MEL);
  const sessions = await deskDay(
    now.startOf('day').toUTC().toJSDate(),
    now.endOf('day').toUTC().toJSDate(),
  );

  return (
    <div className="pg-desk app-view">
      <DeskView sessions={sessions} today={now.toFormat('ccc d LLL')} />
    </div>
  );
}
