import { DateTime } from 'luxon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';
import { getCurrentUser } from '@/server/lib/session';
import { MEL, openingDayUtc } from '@/server/lib/time';
import { listSessions } from '@/server/services/booking';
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

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function TimetablePage({ searchParams }: { searchParams: SearchParams }) {
  const later = (await searchParams).week === '2';
  const user = await getCurrentUser();
  const now = DateTime.now().setZone(MEL);
  const opening = DateTime.fromJSDate(openingDayUtc()).setZone(MEL);
  // The week on display is the next seven days starting today — every row is a
  // class that can still be booked, not a Monday that has already happened —
  // or opening week while the studio hasn't opened. `?week=2` is the seven
  // days after that: members book 14 days out and need to see them.
  const firstDay = DateTime.max(now.startOf('day'), opening).plus({ days: later ? 7 : 0 });
  const lastDay = firstDay.plus({ days: 6 }).endOf('day');
  const sessions = await listSessions(
    firstDay.toUTC().toJSDate(),
    lastDay.toUTC().toJSDate(),
    user?.id,
  );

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
          key={firstDay.toISODate()}
          sessions={sessions}
          firstDay={firstDay.toFormat('yyyy-LL-dd')}
          now={now.toUTC().toISO() ?? ''}
          signedIn={Boolean(user)}
          later={later}
        />
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote ·{' '}
          <Link href="/">Home</Link>
        </footer>
      </div>
    </div>
  );
}
