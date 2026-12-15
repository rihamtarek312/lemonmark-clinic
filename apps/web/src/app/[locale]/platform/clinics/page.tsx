'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Plus } from 'lucide-react';
import type { BilingualText } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { usePlatform } from '@/components/platform/shell';
import { statusTone, type Plan } from '@/components/platform/types';
import { useSubmit } from '@/components/admin/forms';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { fmtDate, fmtNumber, pick } from '@/lib/utils';

interface TenantRow {
  id: string; slug: string; clinicCode: string; name: BilingualText; status: string; createdAt: string;
  subscription: { status: string; endsAt: string; plan: { code: string; nameEn: string; nameAr: string } } | null;
  counts: { branches: number; doctors: number; staff: number };
}

function CreateClinic({ plans, onDone }: { plans: Plan[]; onDone: (r: { slug: string; clinicCode: string }) => void }) {
  const { t } = useI18n();
  const { api } = usePlatform();
  const s = useSubmit();
  const [f, setF] = useState({ nameAr: '', nameEn: '', slug: '', planCode: plans[0]?.code ?? '', trialDays: '14', ownerName: '', ownerEmail: '', password: '', branchAr: 'الفرع الرئيسي', branchEn: 'Main branch' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        let r: { slug: string; clinicCode: string } | null = null;
        const ok = await s.run(async () => {
          r = await api('/platform/tenants', { method: 'POST', body: {
            slug: f.slug, nameAr: f.nameAr, nameEn: f.nameEn, planCode: f.planCode, trialDays: Number(f.trialDays),
            owner: { email: f.ownerEmail, fullName: f.ownerName, temporaryPassword: f.password },
            firstBranch: { nameAr: f.branchAr, nameEn: f.branchEn },
          } });
        });
        if (ok && r) onDone(r);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.admin.clinicNameAr} htmlFor="cnar"><Input id="cnar" required value={f.nameAr} onChange={set('nameAr')} /></Field>
        <Field label={t.admin.clinicNameEn} htmlFor="cnen"><Input id="cnen" required dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value, slug: f.slug || '' })} /></Field>
      </div>
      <Field label={t.platform.slug} htmlFor="cslug" hint="dr-hala-clinic"><Input id="cslug" required dir="ltr" pattern="[a-z0-9][a-z0-9-]{1,38}[a-z0-9]" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.platform.plan} htmlFor="cplan"><Select id="cplan" value={f.planCode} onChange={set('planCode')}>{plans.filter((p) => p.active).map((p) => <option key={p.id} value={p.code}>{p.nameAr} / {p.nameEn}</option>)}</Select></Field>
        <Field label={t.platform.trialDays} htmlFor="ctrial"><Input id="ctrial" inputMode="numeric" dir="ltr" value={f.trialDays} onChange={(e) => setF({ ...f, trialDays: e.target.value.replace(/\D/g, '') })} /></Field>
      </div>
      <fieldset className="space-y-4 rounded-md border border-line p-3">
        <legend className="px-1 text-[13px] font-medium">{t.platform.owner}</legend>
        <Field label={t.platform.ownerName} htmlFor="oname"><Input id="oname" required value={f.ownerName} onChange={set('ownerName')} /></Field>
        <Field label={t.platform.ownerEmail} htmlFor="oemail"><Input id="oemail" type="email" required dir="ltr" value={f.ownerEmail} onChange={set('ownerEmail')} /></Field>
        <Field label={t.admin.tempPassword} htmlFor="opw"><Input id="opw" required minLength={12} dir="ltr" autoComplete="new-password" value={f.password} onChange={set('password')} /></Field>
      </fieldset>
      <fieldset className="grid gap-4 rounded-md border border-line p-3 sm:grid-cols-2">
        <legend className="px-1 text-[13px] font-medium">{t.platform.firstBranch}</legend>
        <Field label={t.admin.nameAr} htmlFor="fbar"><Input id="fbar" required value={f.branchAr} onChange={set('branchAr')} /></Field>
        <Field label={t.admin.nameEn} htmlFor="fben"><Input id="fben" required dir="ltr" value={f.branchEn} onChange={set('branchEn')} /></Field>
      </fieldset>
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.platform.create}</Button>
    </form>
  );
}

export default function ClinicsPage() {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const list = useAsync(() => api<TenantRow[]>('/platform/tenants'), []);
  const plans = useAsync(() => api<Plan[]>('/platform/plans/all'), []);
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ slug: string; clinicCode: string } | null>(null);

  return (
    <>
      <PageHeader title={t.platform.clinics} actions={<Button onClick={() => { setCreated(null); setOpen(true); }} disabled={!plans.data?.length}><Plus aria-hidden />{t.platform.newClinic}</Button>} />
      <Panel>
        {!list.data ? <Skeleton className="m-4 h-40" /> : !list.data.length ? <EmptyState title={t.common.empty} /> : (
          <Table>
            <thead><tr><Th>{t.platform.clinics}</Th><Th>{t.platform.status}</Th><Th>{t.platform.plan}</Th><Th className="hidden md:table-cell">{t.platform.counts}</Th><Th className="hidden lg:table-cell">{t.admin.clinicCode}</Th></tr></thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id} className="hover:bg-canvas/60">
                  <Td><Link className="font-medium hover:underline" href={`/${locale}/platform/clinics/${c.id}`}>{pick(c.name, locale)}</Link><p className="text-xs text-muted" dir="ltr">{c.slug}</p></Td>
                  <Td><Badge tone={statusTone(c.status)}>{t.platform[c.status as 'ACTIVE']}</Badge></Td>
                  <Td>
                    {c.subscription ? (
                      <>
                        <p className="text-sm">{locale === 'ar' ? c.subscription.plan.nameAr : c.subscription.plan.nameEn} <span className="text-xs text-muted">· {c.subscription.status}</span></p>
                        <p className="text-xs text-muted">{fmtDate(c.subscription.endsAt.slice(0, 10), locale, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                      </>
                    ) : '—'}
                  </Td>
                  <Td className="hidden text-xs text-muted md:table-cell">{fmtNumber(c.counts.doctors, locale)} {t.admin.doctors} · {fmtNumber(c.counts.staff, locale)} {t.admin.staff}</Td>
                  <Td className="tabular hidden lg:table-cell" dir="ltr">{c.clinicCode}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent side className="max-w-lg" title={t.platform.newClinic}>
          {created ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto size-10 text-primary" aria-hidden />
              <p className="mt-3 font-medium">{t.platform.created}</p>
              <p className="mt-4 text-xs text-muted">{t.admin.clinicCode}</p>
              <p className="tabular text-2xl font-semibold tracking-[0.2em] text-primary" dir="ltr">{created.clinicCode}</p>
              <p className="mt-4 text-xs text-muted">{locale === 'ar' ? 'يدخل المالك بالبريد وكلمة المرور المؤقتة ثم يكمّل معالج الإعداد.' : 'The owner signs in with the email and temporary password, then completes the setup wizard.'}</p>
            </div>
          ) : plans.data && <CreateClinic plans={plans.data} onDone={(r) => { setCreated(r); void list.reload(); }} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
