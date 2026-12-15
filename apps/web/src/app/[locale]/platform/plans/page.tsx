'use client';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { usePlatform } from '@/components/platform/shell';
import { MODULES, MODULE_LABELS, type Plan } from '@/components/platform/types';
import { Toggle, useSubmit } from '@/components/admin/forms';
import { Badge, Button, ErrorNote, Field, Input, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { cn, fmtMoney, fmtNumber } from '@/lib/utils';

function PlanForm({ plan, onDone }: { plan?: Plan; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const s = useSubmit();
  const [f, setF] = useState({
    code: plan?.code ?? '', nameAr: plan?.nameAr ?? '', nameEn: plan?.nameEn ?? '', priceEgp: plan?.priceEgp ?? '0', billingPeriod: plan?.billingPeriod ?? 'MONTHLY',
    maxDoctors: String(plan?.maxDoctors ?? 1), maxBranches: String(plan?.maxBranches ?? 1), maxStaff: String(plan?.maxStaff ?? 10), modules: plan?.modules ?? ['booking', 'queue'], active: plan?.active ?? true,
  });
  const n = (k: 'maxDoctors' | 'maxBranches' | 'maxStaff') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') });
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const body = { nameAr: f.nameAr, nameEn: f.nameEn, priceEgp: Number(f.priceEgp), billingPeriod: f.billingPeriod, maxDoctors: Number(f.maxDoctors), maxBranches: Number(f.maxBranches), maxStaff: Number(f.maxStaff), modules: f.modules };
      if (await s.run(() => (plan ? api(`/platform/plans/${plan.id}`, { method: 'PATCH', body: { ...body, active: f.active } }) : api('/platform/plans', { method: 'POST', body: { ...body, code: f.code } })))) onDone();
    }}>
      {!plan && <Field label="Code" htmlFor="pc"><Input id="pc" required dir="ltr" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></Field>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.admin.nameAr} htmlFor="pnar"><Input id="pnar" required value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
        <Field label={t.admin.nameEn} htmlFor="pnen"><Input id="pnen" required dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
        <Field label={t.admin.priceEgp} htmlFor="pp"><Input id="pp" required inputMode="decimal" dir="ltr" value={f.priceEgp} onChange={(e) => setF({ ...f, priceEgp: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
        <Field label={t.platform.period} htmlFor="pper"><Select id="pper" value={f.billingPeriod} onChange={(e) => setF({ ...f, billingPeriod: e.target.value })}><option value="MONTHLY">{t.platform.MONTHLY}</option><option value="YEARLY">{t.platform.YEARLY}</option></Select></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t.admin.doctors} htmlFor="pd"><Input id="pd" dir="ltr" value={f.maxDoctors} onChange={n('maxDoctors')} /></Field>
        <Field label={t.admin.branches} htmlFor="pb"><Input id="pb" dir="ltr" value={f.maxBranches} onChange={n('maxBranches')} /></Field>
        <Field label={t.admin.staff} htmlFor="ps"><Input id="ps" dir="ltr" value={f.maxStaff} onChange={n('maxStaff')} /></Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">{t.platform.modules}</legend>
        <div className="flex flex-wrap gap-2">
          {MODULES.map((m) => (
            <button key={m} type="button" aria-pressed={f.modules.includes(m)} onClick={() => setF({ ...f, modules: f.modules.includes(m) ? f.modules.filter((x) => x !== m) : [...f.modules, m] })}
              className={cn('h-8 rounded-md border px-3 text-[13px]', f.modules.includes(m) ? 'border-primary bg-soft text-primary' : 'border-line-strong text-muted')}>
              {MODULE_LABELS[m][locale === 'ar' ? 0 : 1]}
            </button>
          ))}
        </div>
      </fieldset>
      {plan && <Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label={t.admin.active} />}
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.common.save}</Button>
    </form>
  );
}

export default function PlansPage() {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const plans = useAsync(() => api<Plan[]>('/platform/plans/all'), []);
  const [open, setOpen] = useState<Plan | 'new' | null>(null);
  return (
    <>
      <PageHeader title={t.platform.plans} actions={<Button onClick={() => setOpen('new')}><Plus aria-hidden />{t.admin.add}</Button>} />
      <Panel>
        {!plans.data ? <Skeleton className="m-4 h-40" /> : (
          <Table>
            <thead><tr><Th>{t.platform.plan}</Th><Th>{t.platform.price}</Th><Th>{t.platform.limits}</Th><Th className="hidden md:table-cell">{t.platform.modules}</Th><Th /></tr></thead>
            <tbody>
              {plans.data.map((p) => (
                <tr key={p.id}>
                  <Td><p className="font-medium">{locale === 'ar' ? p.nameAr : p.nameEn} {!p.active && <Badge>{t.admin.inactive}</Badge>}</p><p className="text-xs text-muted" dir="ltr">{p.code}</p></Td>
                  <Td className="tabular">{fmtMoney(p.priceEgp, locale)} <span className="text-xs text-muted">/ {t.platform[p.billingPeriod as 'MONTHLY']}</span></Td>
                  <Td className="text-xs text-muted">{fmtNumber(p.maxDoctors, locale)} {t.admin.doctors} · {fmtNumber(p.maxBranches, locale)} {t.admin.branches} · {fmtNumber(p.maxStaff, locale)} {t.admin.staff}</Td>
                  <Td className="hidden text-xs text-muted md:table-cell">{p.modules.map((m) => MODULE_LABELS[m]?.[locale === 'ar' ? 0 : 1] ?? m).join(' · ')}</Td>
                  <Td className="text-end"><Button size="sm" variant="ghost" onClick={() => setOpen(p)}><Pencil aria-hidden />{t.admin.edit}</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open && <DialogContent side className="max-w-lg" title={open === 'new' ? t.admin.add : locale === 'ar' ? open.nameAr : open.nameEn}><PlanForm plan={open === 'new' ? undefined : open} onDone={() => { setOpen(null); void plans.reload(); }} /></DialogContent>}
      </Dialog>
    </>
  );
}
