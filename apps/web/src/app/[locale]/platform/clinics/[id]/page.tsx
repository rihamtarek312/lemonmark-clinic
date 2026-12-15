'use client';
import { use, useEffect, useState } from 'react';
import type { BilingualText } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { usePlatform } from '@/components/platform/shell';
import { MODULES, MODULE_LABELS, statusTone, type Plan } from '@/components/platform/types';
import { useSubmit } from '@/components/admin/forms';
import { Badge, Button, ErrorNote, Field, Input, Panel, PanelHeader, Select, Skeleton, Stat, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { cn, fmtDate, fmtMoney, fmtNumber, pick } from '@/lib/utils';

interface Detail {
  id: string; slug: string; clinicCode: string; name: BilingualText; status: string; brandPrimary: string; brandSecondary: string; createdAt: string; setupCompletedAt: string | null;
  owners: { email: string; fullName: string }[];
  subscriptions: { id: string; status: string; startsAt: string; endsAt: string; plan: { code: string; nameEn: string; nameAr: string; priceEgp: string } }[];
  modules: string[]; domains: { id: string; hostname: string; verified: boolean; isPrimary: boolean }[];
  branches: { id: string; nameEn: string; nameAr: string; isActive: boolean }[];
  counts: { doctors: number; staff: number; patients: number; appointments: number };
}

export default function ClinicDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const d = useAsync(() => api<Detail>(`/platform/tenants/${id}`), [id]);
  const plans = useAsync(() => api<Plan[]>('/platform/plans/all'), []);
  const s = useSubmit();
  const [renew, setRenew] = useState({ planCode: '', months: '1' });
  const [mods, setMods] = useState<string[]>([]);
  const [domain, setDomain] = useState('');
  useEffect(() => {
    if (d.data) {
      setMods(d.data.modules);
      setRenew((r) => ({ ...r, planCode: r.planCode || d.data!.subscriptions[0]?.plan.code || '' }));
    }
  }, [d.data]);
  if (!d.data) return <Skeleton className="h-96" />;
  const c = d.data;
  const act = async (fn: () => Promise<unknown>) => { if (await s.run(fn)) void d.reload(); };
  const fmt = (iso: string) => fmtDate(iso.slice(0, 10), locale, { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <>
      <PageHeader
        title={pick(c.name, locale)}
        sub={<span dir="ltr">{c.slug} · {c.clinicCode}</span>}
        actions={
          <Select aria-label={t.platform.status} className="w-44" value={c.status} onChange={(e) => act(() => api(`/platform/tenants/${id}/status`, { method: 'PATCH', body: { status: e.target.value } }))}>
            {(['ONBOARDING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'] as const).map((k) => <option key={k} value={k}>{t.platform[k]}</option>)}
          </Select>
        }
      />
      <div className="mb-3 flex items-center gap-2"><Badge tone={statusTone(c.status)}>{t.platform[c.status as 'ACTIVE']}</Badge><span className="text-xs text-muted">{t.platform.suspendNote}</span></div>
      {s.error && <div className="mb-4"><ErrorNote message={s.error} /></div>}

      <Panel className="mb-5 grid grid-cols-2 divide-line md:grid-cols-4 md:divide-x rtl:md:divide-x-reverse">
        <Stat label={t.admin.doctors} value={fmtNumber(c.counts.doctors, locale)} />
        <Stat label={t.admin.staff} value={fmtNumber(c.counts.staff, locale)} />
        <Stat label={t.nav.patients} value={fmtNumber(c.counts.patients, locale)} />
        <Stat label={t.nav.calendar} value={fmtNumber(c.counts.appointments, locale)} />
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHeader title={t.platform.renew} />
          <form className="flex flex-wrap items-end gap-3 p-4" onSubmit={(e) => { e.preventDefault(); void act(() => api(`/platform/tenants/${id}/subscription`, { method: 'POST', body: { planCode: renew.planCode, months: Number(renew.months) } })); }}>
            <div className="min-w-44 flex-1"><Field label={t.platform.plan} htmlFor="rp"><Select id="rp" value={renew.planCode} onChange={(e) => setRenew({ ...renew, planCode: e.target.value })}>{plans.data?.map((p) => <option key={p.id} value={p.code}>{locale === 'ar' ? p.nameAr : p.nameEn}</option>)}</Select></Field></div>
            <div className="w-28"><Field label={t.platform.months} htmlFor="rm"><Input id="rm" inputMode="numeric" dir="ltr" value={renew.months} onChange={(e) => setRenew({ ...renew, months: e.target.value.replace(/\D/g, '') })} /></Field></div>
            <Button type="submit" loading={s.busy}>{t.common.save}</Button>
          </form>
          <Table>
            <thead><tr><Th>{t.platform.plan}</Th><Th>{t.platform.status}</Th><Th>{t.admin.from}</Th><Th>{t.admin.to}</Th></tr></thead>
            <tbody>
              {c.subscriptions.map((x) => (
                <tr key={x.id}><Td>{locale === 'ar' ? x.plan.nameAr : x.plan.nameEn} <span className="text-xs text-muted">{fmtMoney(x.plan.priceEgp, locale)}</span></Td><Td><Badge>{x.status}</Badge></Td><Td className="tabular text-xs">{fmt(x.startsAt)}</Td><Td className="tabular text-xs">{fmt(x.endsAt)}</Td></tr>
              ))}
            </tbody>
          </Table>
        </Panel>

        <div className="space-y-5">
          <Panel>
            <PanelHeader title={t.platform.modules} actions={<Button size="sm" onClick={() => act(() => api(`/platform/tenants/${id}/modules`, { method: 'PATCH', body: { modules: mods } }))}>{t.common.save}</Button>} />
            <div className="flex flex-wrap gap-2 p-4">
              {MODULES.map((m) => (
                <button key={m} type="button" aria-pressed={mods.includes(m)} onClick={() => setMods(mods.includes(m) ? mods.filter((x) => x !== m) : [...mods, m])}
                  className={cn('h-8 rounded-md border px-3 text-[13px]', mods.includes(m) ? 'border-primary bg-soft text-primary' : 'border-line-strong text-muted')}>
                  {MODULE_LABELS[m][locale === 'ar' ? 0 : 1]}
                </button>
              ))}
            </div>
          </Panel>
          <Panel>
            <PanelHeader title={t.platform.owner} />
            <ul className="divide-y divide-line">{c.owners.map((o) => <li key={o.email} className="px-4 py-2.5 text-sm">{o.fullName} <span className="text-xs text-muted" dir="ltr">{o.email}</span></li>)}</ul>
          </Panel>
          <Panel>
            <PanelHeader title={t.platform.domains} />
            <ul className="divide-y divide-line">
              {c.domains.map((x) => (
                <li key={x.id} className="flex items-center justify-between px-4 py-2.5 text-sm"><span dir="ltr">{x.hostname}</span><span className="flex gap-1">{x.isPrimary && <Badge tone="primary">primary</Badge>}<Badge tone={x.verified ? 'primary' : 'warning'}>{x.verified ? 'verified' : 'pending DNS'}</Badge></span></li>
              ))}
            </ul>
            <form className="flex gap-2 p-4" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api(`/platform/tenants/${id}/domains`, { method: 'POST', body: { hostname: domain, isPrimary: c.domains.length === 0 } }); setDomain(''); }); }}>
              <Input aria-label={t.platform.addDomain} dir="ltr" placeholder="clinic.example.com" value={domain} onChange={(e) => setDomain(e.target.value)} />
              <Button type="submit" variant="secondary">{t.platform.addDomain}</Button>
            </form>
          </Panel>
        </div>
      </div>
    </>
  );
}
