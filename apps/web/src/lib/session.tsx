'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { BilingualText } from '@lm/shared';
import { apiFetch, refreshAccess, setAccessToken, getAccessToken } from './api';

export interface Membership {
  tenantId: string;
  tenant: { slug: string; name: BilingualText; brandPrimary: string; brandSecondary?: string; background?: string | null; setupCompleted: boolean };
  role: { key: string; name: BilingualText };
  permissions: string[];
  branchIds: string[];
  doctorId: string | null;
}
export interface StaffProfile {
  id: string;
  email: string;
  fullName: string;
  platformRole: string;
  mfaEnabled?: boolean;
  memberships: Membership[];
}
export interface Catalog {
  tenant: { id: string; slug: string; clinicCode: string; name: BilingualText; timezone: string; brandPrimary: string; brandSecondary: string; background: string; status: string; setupCompleted: boolean; modules?: string[] };
  settings: { bookingWindowDays: number; minBookingNoticeMinutes: number; cancellationNoticeHours: number; queueNotifyAhead: number; slotIntervalMinutes: number; onlinePaymentEnabled: boolean; publicBookingRequests?: boolean; showPricesOnline?: boolean } | null;
  branches: { id: string; name: BilingualText; address: string | null; phone: string | null; isActive: boolean; isPublic: boolean }[];
  doctors: { id: string; name: BilingualText; title: BilingualText; bio: BilingualText; membershipId: string | null; isBookable: boolean; serviceIds: string[]; schedule: { branchId: string; weekday: number; startTime: string; endTime: string }[] }[];
  services: { id: string; name: BilingualText; durationMinutes: number; priceEgp: string; isActive: boolean; isPublic: boolean; categoryAr?: string | null; categoryEn?: string | null; sortOrder?: number }[];
}

interface SessionValue {
  profile: StaffProfile;
  membership: Membership;
  tenantId: string;
  catalog: Catalog | null;
  reloadCatalog: () => Promise<void>;
  can: (perm: string) => boolean;
  switchTenant: (id: string) => void;
  logout: () => Promise<void>;
  api: <T>(path: string, opts?: { method?: string; body?: unknown; query?: Record<string, string | undefined> }) => Promise<T>;
}

const Ctx = createContext<SessionValue | null>(null);
const TENANT_KEY = 'lm_selected_tenant';

export function StaffSessionProvider({ locale, children, fallback }: { locale: string; children: React.ReactNode; fallback: React.ReactNode }) {
  const router = useRouter();
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = getAccessToken('staff') ?? (await refreshAccess('staff'));
      if (!token) return router.replace(`/${locale}/login`);
      try {
        const me = await apiFetch<StaffProfile>('/auth/me');
        if (cancelled) return;
        if (!me.memberships.length) return router.replace(me.platformRole === 'SAAS_OWNER' ? `/${locale}/platform` : `/${locale}/login?error=no-clinic`);
        const saved = typeof window !== 'undefined' ? window.localStorage.getItem(TENANT_KEY) : null;
        setProfile(me);
        setTenantId(me.memberships.some((m) => m.tenantId === saved) ? saved : me.memberships[0].tenantId);
      } catch {
        router.replace(`/${locale}/login`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locale, router]);

  const reloadCatalog = useCallback(async () => {
    if (!tenantId) return;
    await apiFetch<Catalog>('/clinic/catalog', { tenantId }).then(setCatalog).catch(() => setCatalog(null));
  }, [tenantId]);
  useEffect(() => {
    void reloadCatalog();
  }, [reloadCatalog]);

  const membership = profile?.memberships.find((m) => m.tenantId === tenantId) ?? null;

  // Tenant branding via design tokens.
  const brand = catalog?.tenant ?? membership?.tenant;
  useEffect(() => {
    const root = document.documentElement.style;
    if (brand?.brandPrimary) root.setProperty('--brand-primary', brand.brandPrimary);
    if (brand?.brandSecondary) root.setProperty('--brand-secondary', brand.brandSecondary);
    if (brand?.background) root.setProperty('--brand-canvas', brand.background);
  }, [brand?.brandPrimary, brand?.brandSecondary, brand?.background]);

  const switchTenant = useCallback((id: string) => {
    window.localStorage.setItem(TENANT_KEY, id);
    setCatalog(null);
    setTenantId(id);
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/session/staff/logout', { method: 'POST' });
    setAccessToken('staff', null);
    router.replace(`/${locale}/login`);
  }, [locale, router]);

  const value = useMemo<SessionValue | null>(() => {
    if (!profile || !membership || !tenantId) return null;
    const perms = new Set(membership.permissions);
    return {
      profile, membership, tenantId, catalog, reloadCatalog, switchTenant, logout,
      can: (p) => perms.has(p),
      api: (path, opts = {}) => apiFetch(path, { ...opts, tenantId, kind: 'staff' }),
    };
  }, [profile, membership, tenantId, catalog, reloadCatalog, switchTenant, logout]);

  if (!value) return <>{fallback}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside StaffSessionProvider');
  return v;
}
