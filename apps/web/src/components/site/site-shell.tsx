'use client';
import Link from 'next/link';
import { CalendarPlus, House, MessageCircle, Phone, Radio, UserRound } from 'lucide-react';
import type { PublicClinic } from '@lm/shared';
import { apiFetch } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { OmarMark } from '@/content/sites/dromaraboali-mark';
import { LavaMark } from '@/content/sites/lava-mark';
import { SITES, type SiteBase } from '@/content/sites';
import { LocaleSwitch } from '@/components/locale-switch';
import { useI18n } from '@/lib/i18n';
import { cn, pick } from '@/lib/utils';

export const siteFor = (slug: string): SiteBase | null => SITES[slug] ?? null;

/** The clinic's mark: Dr. Omar's traced logo, or the clinic name set as a wordmark. */
export function SiteMark({ site, className }: { site: SiteBase; className?: string }) {
  if (site.mark === 'omar') return <OmarMark className={className} />;
  if (site.mark === 'lava') return <LavaMark className={className} />;
  return null;
}

/** Colors for a clinic's public pages: its own site theme if it has one, else its brand settings. */
export function siteStyle(slug: string, clinic?: Pick<PublicClinic, 'brandPrimary' | 'publicBackground'> | null): React.CSSProperties {
  const s = siteFor(slug);
  const ink = s?.theme.ink ?? clinic?.brandPrimary ?? '#183e38';
  return {
    ['--brand-primary' as string]: ink,
    ['--site-ink' as string]: ink,
    ['--site-bg' as string]: s?.theme.bg ?? clinic?.publicBackground ?? '#ffffff',
    ['--site-soft' as string]: s?.theme.soft ?? '#f4f5f8',
    ['--site-gold' as string]: s?.theme.gold ?? ink,
    background: 'var(--site-bg)',
    color: 'var(--site-ink)',
  };
}

/** Booking is the home page; the header carries Book · Your queue · About the doctor, like the patient app's tabs. */
export function SiteHeader({ slug, clinicName, current }: { slug: string; clinicName?: string; current?: 'book' | 'track' | 'about' }) {
  const { locale } = useI18n();
  const s = siteFor(slug);
  const ar = locale === 'ar';
  const tabs = [
    { key: 'book', href: `/${locale}/book/${slug}`, label: ar ? 'احجزي' : 'Book', Icon: CalendarPlus },
    { key: 'track', href: `/${locale}/track/${slug}`, label: ar ? 'تابعي دورك' : 'Your queue', Icon: Radio },
    ...(s ? [{ key: 'about', href: `/${locale}/clinic/${slug}`, label: s.layout === 'aesthetic' ? (ar ? 'الرئيسية' : 'Home') : ar ? 'عن الدكتور' : 'About', Icon: s.layout === 'aesthetic' ? House : UserRound }] : []),
  ];
  if (s?.layout === 'aesthetic') tabs.unshift(tabs.pop()!);
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-[color-mix(in_srgb,var(--site-ink)_10%,transparent)] bg-[var(--site-bg)]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-5">
          <Link href={s?.layout === 'aesthetic' ? `/${locale}/clinic/${slug}` : `/${locale}/book/${slug}`} className="flex items-center gap-2.5">
            {s && <SiteMark site={s} className="h-9 w-auto text-[var(--site-ink)]" />}
            <span className="leading-tight">
              <span className="block whitespace-nowrap text-[15px] font-semibold">{s ? pick(s.name, locale) : clinicName}</span>
              {s && <span className="hidden text-[11px] tracking-wide text-[var(--site-gold)] sm:block">{pick(s.tagline, locale)}</span>}
            </span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label={ar ? 'القائمة' : 'Menu'}>
            {tabs.map((t) => (
              <Link key={t.key} href={t.href} aria-current={current === t.key ? 'page' : undefined}
                className={cn('inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm', current === t.key ? 'bg-[var(--site-ink)] text-white' : 'hover:bg-[var(--site-soft)]')}>
                <t.Icon className="size-4" aria-hidden />{t.label}
              </Link>
            ))}
          </nav>
          <LocaleSwitch className="text-[var(--site-ink)] hover:bg-[var(--site-soft)]" />
        </div>
      </header>
      {/* Phone: bottom tab bar, like the app */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--site-ink)]/10 bg-[var(--site-bg)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label={ar ? 'القائمة' : 'Menu'}>
        <div className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          {tabs.map((t) => (
            <Link key={t.key} href={t.href} aria-current={current === t.key ? 'page' : undefined}
              className={cn('flex flex-col items-center gap-1 py-2.5 text-[11px]', current === t.key ? 'font-semibold text-[var(--site-ink)]' : 'opacity-60')}>
              <t.Icon className="size-5" aria-hidden />{t.label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}

export function BookButton({ slug, small, className }: { slug: string; small?: boolean; className?: string }) {
  const { locale } = useI18n();
  return (
    <Link
      href={`/${locale}/book/${slug}`}
      className={cn('inline-flex items-center justify-center whitespace-nowrap rounded-full bg-[var(--site-ink)] font-medium text-white transition hover:opacity-90', small ? 'h-9 px-3.5 text-[13px] sm:px-4 sm:text-sm' : 'h-12 px-7 text-[15px]', className)}
    >
      {locale === 'ar' ? (small ? 'احجزي' : 'احجزي ميعاد') : small ? 'Book' : 'Book a visit'}
    </Link>
  );
}

type IconProps = { className?: string; 'aria-hidden'?: boolean };
const Instagram = (p: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>
);
const Facebook = (p: IconProps) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H7.9v3h2.6V21h3z" /></svg>
);
const TikTok = (p: IconProps) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M16.6 3c.3 2.1 1.6 3.6 3.6 3.8v3c-1.3.1-2.5-.3-3.6-1v6.3c0 3.7-3.4 6.2-6.9 5.1-2.4-.7-3.9-3.1-3.6-5.6.4-3.1 3.4-5.1 6.4-4.4v3.2c-1.4-.5-3 .4-3.2 1.9-.2 1.3.8 2.5 2.1 2.6 1.3.1 2.3-.9 2.3-2.2V3h2.9z" /></svg>
);

export function SocialLinks({ slug, className }: { slug: string; className?: string }) {
  const s = siteFor(slug);
  if (!s) return null;
  const items = [
    { href: s.links.instagram, label: 'Instagram', Icon: Instagram },
    { href: s.links.facebook, label: 'Facebook', Icon: Facebook },
    { href: s.links.tiktok, label: 'TikTok', Icon: TikTok },
    { href: s.links.whatsapp, label: 'WhatsApp', Icon: MessageCircle },
  ];
  return (
    <div className={cn('flex items-center gap-2', className)}>
      {items.filter((i) => i.href).map(({ href, label, Icon }) => (
        <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="grid size-10 place-items-center rounded-full border border-current/20 transition hover:bg-current/10">
          <Icon className="size-[18px]" aria-hidden />
        </a>
      ))}
    </div>
  );
}

export function SiteFooter({ slug }: { slug: string }) {
  const { locale } = useI18n();
  const s = siteFor(slug);
  const clinic = useAsync(() => (s ? apiFetch<PublicClinic>(`/public/clinics/${slug}`, { kind: null }) : Promise.resolve(null)), [slug]);
  if (!s) return null;
  const ar = locale === 'ar';
  const L = (t: { ar: string; en: string }) => pick(t, locale);
  const head = 'mb-5 text-[13px] font-semibold text-[var(--site-gold)]';
  const quick = [
    { href: `/${locale}/book/${slug}`, label: ar ? 'احجزي ميعاد' : 'Book a visit' },
    { href: `/${locale}/track/${slug}`, label: ar ? 'تابعي دورك' : 'Follow your queue' },
    { href: `/${locale}/clinic/${slug}`, label: s.layout === 'aesthetic' ? (ar ? 'الرئيسية' : 'Home') : ar ? 'عن الطبيب' : 'About the doctor' },
    { href: `/${locale}/clinic/${slug}#care`, label: ar ? 'الخدمات' : 'Services' },
    { href: `/${locale}/clinic/${slug}#clinics`, label: ar ? 'العيادات والمواعيد' : 'Clinics and hours' },
    { href: `/${locale}/clinic/${slug}#faq`, label: ar ? 'أسئلة شائعة' : 'FAQ' },
  ];
  return (
    <>
      <footer className="bg-[var(--site-ink)] text-[var(--site-bg)]">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_0.8fr_1.2fr]">
          <div>
            <SiteMark site={s} className="h-16 w-auto text-[var(--site-bg)]" />
            <p className="mt-4 text-lg font-semibold">{L(s.name)}</p>
            <p className="text-[13px] font-medium text-[var(--site-gold)]">{L(s.tagline)}</p>
            <p className="mt-4 max-w-xs text-sm leading-7 opacity-75">{L(s.footerAbout)}</p>
            <SocialLinks slug={slug} className="mt-6" />
          </div>
          <div>
            <p className={head}>{ar ? 'الخدمات' : 'Services'}</p>
            <ul className="space-y-3 text-[15px] opacity-85">
              {s.areas.map((a) => <li key={a.title.en}><a href={`/${locale}/clinic/${slug}#care`} className="hover:opacity-100 hover:underline">{L(a.title)}</a></li>)}
            </ul>
          </div>
          <div>
            <p className={head}>{ar ? 'روابط سريعة' : 'Quick links'}</p>
            <ul className="space-y-3 text-[15px] opacity-85">
              {quick.map((q) => <li key={q.href}><Link href={q.href} className="hover:underline">{q.label}</Link></li>)}
            </ul>
          </div>
          <div>
            <p className={head}>{ar ? 'زيارة العيادات' : 'Visit the clinics'}</p>
            <ul className="space-y-4 text-sm">
              {(clinic.data?.branches ?? []).map((b) => (
                <li key={b.id}>
                  <p className="font-semibold">{pick(b.name, locale)}</p>
                  {b.address && <p className="mt-0.5 leading-6 opacity-75">{b.address}</p>}
                </li>
              ))}
            </ul>
            <div className="mt-5 space-y-1">
              {s.phones.map((ph) => (
                <a key={ph} href={`tel:${ph.replace(/\s/g, '')}`} dir="ltr" className="tabular block text-[17px] font-semibold text-[var(--site-gold)] hover:underline">{ph}</a>
              ))}
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-5 text-xs opacity-60 sm:flex-row sm:justify-between">
            <p>© {new Date().getFullYear()} {L(s.name)} · {ar ? 'جميع الحقوق محفوظة.' : 'All rights reserved.'} {ar ? 'الموقع لا يغني عن الكشف الطبي.' : 'This site does not replace a medical consultation.'}</p>
            {s.footerNote && <p dir="ltr">{s.footerNote}</p>}
          </div>
        </div>
      </footer>
      {s.links.whatsapp && <a
        href={s.links.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={ar ? 'كلمينا واتساب' : 'WhatsApp us'}
        className="fixed bottom-28 z-30 grid size-14 place-items-center rounded-full bg-[var(--site-gold)] text-[var(--site-ink)] shadow-lg transition hover:scale-105 ltr:right-5 rtl:left-5 md:bottom-6"
      >
        <MessageCircle className="size-6" aria-hidden />
      </a>}
    </>
  );
}
