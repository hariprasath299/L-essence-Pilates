import type { Metadata } from 'next';
import { StubPage } from '@/components/stub-page';

export const metadata: Metadata = { title: "Membership — L'Essence Pilates" };

export default function MembershipStub() {
  return <StubPage title="Membership" current="membership" />;
}
