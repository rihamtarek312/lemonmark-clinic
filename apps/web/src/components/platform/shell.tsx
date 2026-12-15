'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Building2, Gauge, LogOut, Package, ShieldAlert } from 'lucide-react';
import { apiFetch, getAccessToken, refreshAccess, setAccessToken } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LocaleSwitch } from '@/components/locale-switch';
import { Skeleton } from '@/components/ui/primitives';

interface Me { id: string; email: string; fullName: string; platformRole: string }
const Ctx = createContext<{ me: Me; api: <T>(path: string, o?: { method?: string; body?: unknown; query?: Record<string, string | undefined> }) => Promise<T> } | null>(null);
export const usePlatform = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlatform outside provider');
  return v;
};

/** SaaS owner console. Separate from clinic screens; no clinic or patient data is reachable from here. */
export function PlatformShell({ children }: { children: React.ReactNode }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    (async () => {
      const token = getAccessToken('staff') ?? (await refreshAccess('staff'));
      if (!token) return router.replace(`/${locale}/login`);
      const m = await apiFetch<Me>('/auth/me').catch(() => null);
      if (!m || m.platformRole !== 'SAAS_OWNER') return router.replace(`/${locale}/reception`);
      setMe(m);
    })();
  }, [locale, router]);

  if (!me) return <div className="space-y-4 p-8"><Skeleton className="h-6 w-48" /><Skeleton className="h-64" /></div>;

  const items = [
    { href: 'platform', label: t.platform.overview, icon: Gauge },
    { href: 'platform/clinics', label: t.platform.clinics, icon: Building2 },
    { href: 'platform/plans', label: t.platform.plans, icon: Package },
    { href: 'platform/audit', label: t.platform.audit, icon: ShieldAlert },
  ];
  const active = (h: string) => (h === 'platform' ? pathname === `/${locale}/platform` : pathname.startsWith(`/${locale}/${h}`));

  return (
    <Ctx.Provider value={{ me, api: (path, o = {}) => apiFetch(path, { ...o, kind: 'staff' }) }}>
      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
            <p className="text-sm font-semibold">{t.platform.title}</p>
            <nav className="flex flex-1 gap-1 overflow-x-auto" aria-label="Platform">
              {items.map((i) => (
                <Link key={i.href} href={`/${locale}/${i.href}`} aria-current={active(i.href) ? 'page' : undefined}
                  className={cn('inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px] text-muted hover:bg-soft', active(i.href) && 'bg-soft font-medium text-primary')}>
                  <i.icon className="size-4" aria-hidden />{i.label}
                </Link>
              ))}
            </nav>
            <LocaleSwitch />
            <button
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted hover:bg-soft"
              onClick={async () => { await fetch('/api/session/staff/logout', { method: 'POST' }); setAccessToken('staff', null); router.replace(`/${locale}/login`); }}
            >
              <LogOut className="size-4" aria-hidden />{t.common.logout}
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      </div>
    </Ctx.Provider>
  );
}
