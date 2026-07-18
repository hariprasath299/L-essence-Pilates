import type { Metadata } from 'next';
import { StubPage } from '@/components/stub-page';

export const metadata: Metadata = { title: "The studio — L'Essence Pilates" };

export default function StudioStub() {
  return <StubPage title="The studio" current="studio" />;
}
