import { DateTime } from 'luxon';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { roleAllows } from '@/server/lib/roles';
import { getCurrentUser } from '@/server/lib/session';
import { MEL } from '@/server/lib/time';
import { instructorDay } from '@/server/services/staff';
import '../staff.css';
import { InstructorView } from './instructor-view';

// Instructor view (prototype/instructor-app.html, MASTER-PROMPT §3.16):
// today's classes for the signed-in instructor, injury flags, one-tap
// attendance. Note *text* is never in this payload — revealing it is a
// separate audited call (see /api/sessions/:id/health-note).

export const metadata: Metadata = { title: "Instructor — L'Essence Pilates" };

export const dynamic = 'force-dynamic';

export default async function InstructorPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent('/instructor')}`);
  if (!roleAllows(user.role, 'instructor')) {
    return (
      <div className="pg-gate">
        <h1>No access</h1>
        <p>You don&rsquo;t have access to that. If that looks wrong, ask Claire.</p>
      </div>
    );
  }

  const now = DateTime.now().setZone(MEL);
  const dayStart = now.startOf('day');
  // today's roster in full, plus the rest of the week for the "My week" list
  const sessions = await instructorDay(
    user.id,
    dayStart.toUTC().toJSDate(),
    dayStart.plus({ days: 7 }).endOf('day').toUTC().toJSDate(),
  );
  const dayEnd = dayStart.endOf('day').toMillis();
  const today = sessions.filter((s) => Date.parse(s.startsAt) <= dayEnd);
  const week = sessions.filter((s) => Date.parse(s.startsAt) > dayEnd);

  return (
    <div className="pg-instructor app-view">
      <InstructorView
        today={today}
        week={week}
        heading={`${user.name.split(' ')[0]} · ${now.toFormat('ccc d LLL')}`}
      />
    </div>
  );
}
