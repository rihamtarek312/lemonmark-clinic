import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SITES } from '@/content/sites';
import { ClinicHome } from '@/components/site/clinic-home';
import { AestheticHome } from '@/components/site/aesthetic-home';

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const s = SITES[slug];
  if (!s) return {};
  const ar = locale === 'ar';
  return {
    title: ar ? `${s.name.ar} — ${s.tagline.ar}` : `${s.name.en} — ${s.tagline.en}`,
    description: ar ? s.hero.text.ar : s.hero.text.en,
    robots: { index: true, follow: true },
    ...(s.mark ? { icons: { icon: `/clinics/${slug}/mark.svg` } } : {}),
  };
}

/** A clinic's public home page. Clinics without site content go straight to booking. */
export default async function ClinicPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!SITES[slug]) redirect(`/${locale}/book/${slug}`);
  return SITES[slug].layout === 'aesthetic' ? <AestheticHome slug={slug} /> : <ClinicHome slug={slug} />;
}
