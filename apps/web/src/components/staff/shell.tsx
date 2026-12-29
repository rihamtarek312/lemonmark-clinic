'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { HeartPulse, Building2, CalendarDays, CalendarPlus, ClipboardList, History, LayoutGrid, ListOrdered, LogOut, Menu, Settings, ShieldCheck, Stethoscope, Tags, UserCog, Users, Wand2, X, Receipt, Scissors, Wallet, TrendingDown, BarChart3, Megaphone, ListTodo, Target, PieChart, Star } from 'lucide-react';
import { useFin } from '@/components/finance/i18n';
import { PERMISSIONS as P } from '@lm/shared';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { cn, pick } from '@/lib/utils';
import { LocaleSwitch } from '@/components/locale-switch';

export function StaffShell({ children }: { children: React.ReactNode }) {
  const { t, locale } = useI18n();
  const s = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const fin = useFin();

  const items = [
    { href: 'reception', label: t.nav.reception, icon: LayoutGrid, perm: P.APPOINTMENT_READ },
    { href: 'doctor', label: t.clinical.doctorPortal, icon: HeartPulse, perm: P.CLINICAL_READ },
    { href: 'queue', label: t.nav.queue, icon: ListOrdered, perm: P.QUEUE_READ },
    { href: 'appointments', label: t.nav.calendar, icon: CalendarDays, perm: P.APPOINTMENT_READ },
    { href: 'appointments/new', label: t.nav.newAppointment, icon: CalendarPlus, perm: P.APPOINTMENT_MANAGE },
    { href: 'patients', label: t.nav.patients, icon: Users, perm: P.PATIENT_DEMOGRAPHICS_READ },
    { href: 'waiting-list', label: t.nav.waitingList, icon: ClipboardList, perm: P.APPOINTMENT_READ },
    { href: 'surgeries', label: locale === 'ar' ? 'جدول العمليات' : 'Operating list', icon: Scissors, perm: P.APPOINTMENT_READ, module: 'surgeries' },
  ].filter((i) => s.can(i.perm) && (!('module' in i) || hasModule(s.catalog, i.module as string)));
  const finNav = [
    { href: 'finance/invoices', label: fin.invoices, icon: Receipt, perm: P.BILLING_COLLECT },
    { href: 'finance/cashier', label: fin.cashier, icon: Wallet, perm: P.BILLING_COLLECT },
    { href: 'finance/expenses', label: fin.expenses, icon: TrendingDown, perm: P.FINANCE_READ },
    { href: 'finance/reports', label: fin.reports, icon: BarChart3, perm: P.FINANCE_READ },
    { href: 'crm', label: fin.pipeline, icon: Megaphone, perm: P.CRM_MANAGE },
    { href: 'crm/tasks', label: fin.tasks, icon: ListTodo, perm: P.CRM_MANAGE },
    { href: 'crm/campaigns', label: fin.campaigns, icon: Target, perm: P.CRM_MANAGE },
    { href: 'crm/reports', label: fin.crmReports, icon: PieChart, perm: P.CRM_MANAGE },
    { href: 'crm/feedback', label: fin.feedback, icon: Star, perm: P.CRM_MANAGE },
  ].filter((i) => s.can(i.perm));
  const adminItems = [
    ...(!s.catalog?.tenant.setupCompleted ? [{ href: 'admin/setup', label: t.admin.setup, icon: Wand2, perm: P.TENANT_SETTINGS_MANAGE }] : []),
    { href: 'admin', label: t.admin.settings, icon: Settings, perm: P.TENANT_SETTINGS_MANAGE },
    { href: 'admin/branches', label: t.admin.branches, icon: Building2, perm: P.BRANCH_MANAGE },
    { href: 'admin/services', label: t.admin.services, icon: Tags, perm: P.SERVICE_MANAGE },
    { href: 'admin/doctors', label: t.admin.doctors, icon: Stethoscope, perm: P.DOCTOR_MANAGE },
    { href: 'admin/staff', label: t.admin.staff, icon: UserCog, perm: P.STAFF_MANAGE },
    { href: 'admin/roles', label: t.admin.roles, icon: ShieldCheck, perm: P.ROLE_MANAGE },
    { href: 'admin/audit', label: t.admin.audit, icon: History, perm: P.AUDIT_READ },
  ].filter((i) => s.can(i.perm));

  const isActive = (href: string) => {
    const full = `/${locale}/${href}`;
    return href === 'appointments' || href === 'admin' || href === 'crm' ? pathname === full : pathname === full || pathname.startsWith(full + '/');
  };

  const link = (i: { href: string; label: string; icon: React.ComponentType<{ className?: string }> }) => (
        <Link
          key={i.href}
          href={`/${locale}/${i.href}`}
          onClick={() => setOpen(false)}
          aria-current={isActive(i.href) ? 'page' : undefined}
          className={cn(
            'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] text-muted hover:bg-soft hover:text-ink',
            isActive(i.href) && 'bg-soft font-medium text-primary',
          )}
        >
          <i.icon className="size-4 shrink-0" aria-hidden />
          {i.label}
        </Link>
  );
  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-0.5 p-3">
      {items.map(link)}
      {finNav.filter((i) => i.href.startsWith('finance')).length > 0 && <p className="mt-4 px-2.5 pb-1 text-2xs font-medium uppercase tracking-wide text-subtle">{fin.finance}</p>}
      {finNav.filter((i) => i.href.startsWith('finance')).map(link)}
      {finNav.filter((i) => i.href.startsWith('crm')).length > 0 && <p className="mt-4 px-2.5 pb-1 text-2xs font-medium uppercase tracking-wide text-subtle">{fin.crm}</p>}
      {finNav.filter((i) => i.href.startsWith('crm')).map(link)}
      {adminItems.length > 0 && <p className="mt-4 px-2.5 pb-1 text-2xs font-medium uppercase tracking-wide text-subtle">{t.admin.settings}</p>}
      {adminItems.map(link)}
    </nav>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 print:!hidden shrink-0 flex-col border-e border-line bg-surface lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-fg" aria-hidden>{pick(s.membership.tenant.name, locale).replace(/^(عيادة|مركز)\s+/, '').trim().charAt(0)}</div>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold">{pick(s.membership.tenant.name, locale)}</p>
            <p className="truncate text-2xs text-muted">{pick(s.membership.role.name, locale)}</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <div className="border-t border-line p-3">
          {s.profile.memberships.length > 1 && (
            <select
              aria-label={t.auth.chooseClinic}
              className="mb-2 h-8 w-full rounded-md border border-line bg-surface px-2 text-xs"
              value={s.tenantId}
              onChange={(e) => s.switchTenant(e.target.value)}
            >
              {s.profile.memberships.map((m) => (
                <option key={m.tenantId} value={m.tenantId}>{pick(m.tenant.name, locale)}</option>
              ))}
            </select>
          )}
          <Link href={`/${locale}/account`} className="block truncate rounded px-1 text-xs text-muted hover:text-ink" title={s.profile.email}>{s.profile.fullName} · {locale === 'ar' ? 'أمان الحساب' : 'Security'}</Link>
          <div className="mt-2 flex items-center justify-between">
            <LocaleSwitch className="px-1.5" />
            <button onClick={s.logout} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted hover:bg-soft hover:text-ink">
              <LogOut className="size-4" aria-hidden />
              {t.common.logout}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface px-4 lg:hidden print:hidden">
          <button onClick={() => setOpen(true)} className="rounded-md p-2 text-muted hover:bg-soft" aria-label="Menu" aria-expanded={open}>
            <Menu className="size-5" />
          </button>
          <p className="truncate text-sm font-semibold">{pick(s.membership.tenant.name, locale)}</p>
          <LocaleSwitch />
        </header>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
            <div className="absolute inset-0 bg-ink/25" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 start-0 w-72 bg-surface">
              <div className="flex h-14 items-center justify-between border-b border-line px-4">
                <p className="text-sm font-semibold">{pick(s.membership.tenant.name, locale)}</p>
                <button onClick={() => setOpen(false)} className="rounded-md p-1.5 text-muted hover:bg-soft" aria-label="Close">
                  <X className="size-4" />
                </button>
              </div>
              {nav}
              <div className="border-t border-line p-3">
                <button onClick={s.logout} className="inline-flex h-9 items-center gap-2 rounded-md px-2.5 text-sm text-muted hover:bg-soft">
                  <LogOut className="size-4" />
                  {t.common.logout}
                </button>
              </div>
            </div>
          </div>
        )}
        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 print:p-0">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Whether the clinic's plan includes a module (e.g. "surgeries"). Until the catalog loads, assume yes. */
export function hasModule(catalog: { tenant: { modules?: string[] } } | null | undefined, key: string) {
  return !catalog?.tenant.modules || catalog.tenant.modules.includes(key);
}
