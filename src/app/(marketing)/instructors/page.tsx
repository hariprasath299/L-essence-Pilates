import type { Metadata } from 'next';
import { StubPage } from '@/components/stub-page';

export const metadata: Metadata = { title: "Instructors — L'Essence Pilates" };

export default function InstructorsStub() {
  return <StubPage title="Instructors" />;
}
