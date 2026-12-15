import type { Metadata } from 'next';
import { TrackingPage } from '@/components/site/tracking';

export const metadata: Metadata = { title: 'متابعة الحجز', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <TrackingPage token={token} />;
}
