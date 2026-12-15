'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Languages } from 'lucide-react';
import { switchLocalePath, useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export function LocaleSwitch({ className }: { className?: string }) {
  const { locale, t } = useI18n();
  const pathname = usePathname();
  const search = useSearchParams();
  const to = locale === 'ar' ? 'en' : 'ar';
  const qs = search.toString();
  return (
    <Link
      href={switchLocalePath(pathname, to) + (qs ? `?${qs}` : '')}
      lang={to}
      className={cn('inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted hover:bg-soft hover:text-ink', className)}
    >
      <Languages className="size-4" aria-hidden />
      {t.common.language}
    </Link>
  );
}
