import type { Metadata } from 'next';
import { TrackLookup } from '@/components/site/tracking';

export const metadata: Metadata = { title: 'تابعي دورك', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <TrackLookup slug={slug} />;
}
