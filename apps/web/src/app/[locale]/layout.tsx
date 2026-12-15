import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { dirOf, LOCALES, type Locale } from '@lm/shared';
import { I18nProvider } from '@/lib/i18n';
import '../globals.css';

export const metadata: Metadata = { title: 'Clinic', robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#183E38', width: 'device-width', initialScale: 1 };

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!LOCALES.includes(locale as Locale)) notFound();
  return (
    <html lang={locale} dir={dirOf(locale as Locale)}>
      <body className="min-h-dvh bg-canvas text-ink">
        <I18nProvider locale={locale as Locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
