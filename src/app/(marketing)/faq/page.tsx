import type { Metadata } from 'next';
import { StubPage } from '@/components/stub-page';

export const metadata: Metadata = { title: "FAQ — L'Essence Pilates" };

export default function FaqStub() {
  return <StubPage title="Questions, answered" current="faq" />;
}
