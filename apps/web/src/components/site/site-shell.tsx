'use client';
import Link from 'next/link';
import { CalendarPlus, MessageCircle, Phone, Radio, UserRound } from 'lucide-react';
import type { PublicClinic } from '@lm/shared';
import { OmarMark } from '@/content/sites/dromaraboali-mark';
import { SITES, type SiteContent } from '@/content/sites/dromaraboali';
import { LocaleSwitch } from '@/components/locale-switch';
import { useI18n } from '@/lib/i18n';
import { cn, pick } from '@/lib/utils';

export const siteFor = (slug: string): SiteContent | null => SITES[slug] ?? null;

/** Colors for a clinic's public pages: its own site theme if it has one, else its brand settings. */
export function siteStyle(slug: string, clinic?: Pick<PublicClinic, 'brandPrimary' | 'publicBackground'> | null): React.CSSProperties {
  const s = siteFor(slug);
  const ink = s?.theme.ink ?? clinic?.brandPrimary ?? '#183e38';
  return {
    ['--brand-primary' as string]: ink,
    ['--site-ink' as string]: ink,
    ['--site-bg' as string]: s?.theme.bg ?? clinic?.publicBackground ?? '#f8f7f4',
    ['--site-soft' as string]: s?.theme.soft ?? '#eeece6',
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
    ...(s ? [{ key: 'about', href: `/${locale}/clinic/${slug}`, label: ar ? 'عن الدكتور' : 'About', Icon: UserRound }] : []),
  ] as const;
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-[color-mix(in_srgb,var(--site-ink)_10%,transparent)] bg-[var(--site-bg)]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-5">
          <Link href={`/${locale}/book/${slug}`} className="flex items-center gap-2.5">
            {s && <OmarMark className="h-9 w-auto text-[var(--site-ink)]" />}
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
      {items.map(({ href, label, Icon }) => (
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
  if (!s) return null;
  const ar = locale === 'ar';
  return (
    <footer className="bg-[var(--site-ink)] text-[var(--site-bg)]">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 md:grid-cols-3 md:items-center">
        <div className="flex items-center gap-3">
          <OmarMark className="h-12 w-auto text-[var(--site-bg)]" />
          <div>
            <p className="font-semibold">{pick(s.name, locale)}</p>
            <p className="text-sm opacity-70">MRCOG London · Oxford · Harvard</p>
          </div>
        </div>
        <a href={s.links.whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm md:justify-self-center">
          <Phone className="size-4" aria-hidden /><span dir="ltr">{s.phone}</span>
        </a>
        <SocialLinks slug={slug} className="md:justify-self-end" />
      </div>
      <p className="border-t border-white/10 py-4 text-center text-xs opacity-60">
        {ar ? 'الموقع لا يغني عن الكشف الطبي.' : 'This site does not replace a medical consultation.'}
      </p>
    </footer>
  );
}
