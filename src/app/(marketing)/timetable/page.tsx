import type { Metadata } from 'next';
import { StubPage } from '@/components/stub-page';

export const metadata: Metadata = { title: "Timetable — L'Essence Pilates" };

export default function TimetableStub() {
  return <StubPage title="The timetable" current="timetable" />;
}
