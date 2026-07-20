import { DateTime } from 'luxon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';
import { MEL } from '@/server/lib/time';
import { listSessions } from '@/server/services/booking';
import { openingDayUtc } from '@/server/services/presale';
import { TimetableView } from './timetable-view';

// Ported verbatim from prototype/timetable.html; the prototype's hardcoded
// week is replaced by live rows from the sessions service.

export const metadata: Metadata = {
  title: "Timetable — L'Essence Pilates",
  description:
    'The weekly reformer timetable. Filter by day, class or instructor and book in one tap.',
  openGraph: {
    title: "Timetable — L'Essence Pilates",
    description: '34 reformer classes a week in Northcote. First class 6:00 sharp.',
  },
};

export const dynamic = 'force-dynamic';

export default async function TimetablePage() {
  const today = DateTime.now().setZone(MEL).startOf('day');
  const opening = DateTime.fromJSDate(openingDayUtc()).setZone(MEL);
  // The week on display: the current Melbourne week — or opening week while
  // the studio hasn't opened, since the timetable only exists from Mon 5 Oct.
  const weekStart = DateTime.max(today.startOf('week'), opening.startOf('week'));
  const weekEnd = weekStart.plus({ days: 6 }).endOf('day');
  const sessions = await listSessions(weekStart.toUTC().toJSDate(), weekEnd.toUTC().toJSDate());
  const defaultDay = DateTime.max(today, weekStart).toFormat('yyyy-LL-dd');

  return (
    <div className="pg-timetable">
      <SiteNav current="timetable" />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">This week · 34 classes</span>
          <h1>Timetable</h1>
          <p className="sub">
            Book from the row — one tap, one credit. Cancel up to 12 hours before class and the
            credit comes straight back.
          </p>
        </header>
        <hr className="rule" />
        <TimetableView
          sessions={sessions}
          weekStart={weekStart.toFormat('yyyy-LL-dd')}
          defaultDay={defaultDay}
        />
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote ·{' '}
          <Link href="/">Home</Link>
        </footer>
      </div>
    </div>
  );
}
