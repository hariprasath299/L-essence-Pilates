import type { Metadata } from 'next';
import { StubPage } from '@/components/stub-page';

export const metadata: Metadata = { title: "Pricing — L'Essence Pilates" };

export default function PricingStub() {
  return <StubPage title="Pricing" current="pricing" />;
}
