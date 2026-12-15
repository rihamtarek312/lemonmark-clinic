'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { BranchForm, DoctorForm, HoursEditor, ServiceForm, StaffForm, useSubmit, type RoleRow } from '@/components/admin/forms';
import { Button, ErrorNote, Field, Input, Panel } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { cn, fmtMoney, pick } from '@/lib/utils';

const STEPS = ['clinic', 'branch', 'services', 'doctor', 'hours', 'staff', 'finish'] as const;
type Step = (typeof STEPS)[number];

/** First-time setup: everything the clinic needs before it can take bookings — nothing is hard-coded. */
export default function SetupWizard() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { api, catalog, reloadCatalog } = useSession();
  const [step, setStep] = useState<Step>('clinic');
  const [addingService, setAddingService] = useState(false);
  const s = useSubmit();
  const roles = useAsync(() => api<RoleRow[]>('/clinic/roles').catch(() => [] as RoleRow[]), []);
  const [nameAr, setNameAr] = useState<string | null>(null);
  const [nameEn, setNameEn] = useState<string | null>(null);
  const [staffAdded, setStaffAdded] = useState(0);
  if (!catalog) return null;

  const branch = catalog.branches[0];
  const doctor = catalog.doctors[0];
  const labels: Record<Step, string> = {
    clinic: t.admin.branding, branch: t.admin.branches, services: t.admin.services, doctor: t.admin.doctors,
    hours: t.admin.hours, staff: t.admin.staff, finish: t.admin.finishSetup,
  };
  const done: Record<Step, boolean> = {
    clinic: true, branch: !!branch, services: catalog.services.length > 0, doctor: !!doctor,
    hours: !!doctor?.schedule.length, staff: true, finish: catalog.tenant.setupCompleted,
  };
  const idx = STEPS.indexOf(step);
  const next = () => setStep(STEPS[Math.min(idx + 1, STEPS.length - 1)]);
  const n = { nameAr: nameAr ?? catalog.tenant.name.ar, nameEn: nameEn ?? catalog.tenant.name.en };

  return (
    <>
      <PageHeader title={t.admin.setup} sub={`${t.admin.stepOf} ${idx + 1} / ${STEPS.length}`} />
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <ol className="flex gap-1 overflow-x-auto lg:flex-col">
          {STEPS.map((k, i) => (
            <li key={k}>
              <button
                onClick={() => setStep(k)}
                aria-current={k === step ? 'step' : undefined}
                className={cn('flex w-full items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-start text-sm text-muted hover:bg-soft', k === step && 'bg-soft font-medium text-primary')}
              >
                <span className={cn('tabular flex size-5 items-center justify-center rounded-full border text-2xs', done[k] && i < idx ? 'border-primary bg-primary text-primary-fg' : 'border-line-strong')}>{i + 1}</span>
                {labels[k]}
              </button>
            </li>
          ))}
        </ol>

        <Panel className="p-5">
          <h2 className="mb-4 text-[15px] font-semibold">{labels[step]}</h2>

          {step === 'clinic' && (
            <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await s.run(() => api('/clinic/settings', { method: 'PATCH', body: n }))) { await reloadCatalog(); next(); } }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t.admin.clinicNameAr} htmlFor="wnar"><Input id="wnar" required value={n.nameAr} onChange={(e) => setNameAr(e.target.value)} /></Field>
                <Field label={t.admin.clinicNameEn} htmlFor="wnen"><Input id="wnen" required dir="ltr" value={n.nameEn} onChange={(e) => setNameEn(e.target.value)} /></Field>
              </div>
              {s.error && <ErrorNote message={s.error} />}
              <Button type="submit" loading={s.busy}>{t.common.next}</Button>
            </form>
          )}

          {step === 'branch' && (
            <div className="space-y-4">
              <BranchForm key={branch?.id ?? 'new'} initial={branch} onDone={next} />
            </div>
          )}

          {step === 'services' && (
            <div className="space-y-4">
              {catalog.services.length > 0 && (
                <ul className="divide-y divide-line rounded-md border border-line">
                  {catalog.services.map((x) => (
                    <li key={x.id} className="flex justify-between px-3 py-2.5 text-sm"><span>{pick(x.name, locale)}</span><span className="tabular text-muted">{fmtMoney(x.priceEgp, locale)}</span></li>
                  ))}
                </ul>
              )}
              {addingService || catalog.services.length === 0 ? (
                <ServiceForm onDone={() => setAddingService(false)} />
              ) : (
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setAddingService(true)}><Plus aria-hidden />{t.admin.add}</Button>
                  <Button onClick={next}>{t.common.next}</Button>
                </div>
              )}
            </div>
          )}

          {step === 'doctor' && <DoctorForm key={doctor?.id ?? 'new'} initial={doctor} onDone={() => next()} />}

          {step === 'hours' && (doctor && branch ? (
            <HoursEditor key={doctor.id} doctor={doctor} branchId={branch.id} onDone={next} />
          ) : <ErrorNote message={locale === 'ar' ? 'أضيفي فرعًا وطبيبًا أولًا' : 'Add a branch and a doctor first'} />)}

          {step === 'staff' && (
            <div className="space-y-4">
              {staffAdded > 0 && <p role="status" className="text-sm text-primary">{t.admin.saved} ({staffAdded})</p>}
              {roles.data && <StaffForm key={staffAdded} roles={roles.data.filter((r) => r.key !== 'CLINIC_OWNER')} onDone={() => setStaffAdded(staffAdded + 1)} />}
              <Button variant="secondary" onClick={next}>{t.common.next}</Button>
            </div>
          )}

          {step === 'finish' && (
            catalog.tenant.setupCompleted ? (
              <div className="py-6 text-center">
                <CheckCircle2 className="mx-auto size-10 text-primary" aria-hidden />
                <p className="mt-3 font-medium">{t.admin.setupDone}</p>
                <p className="mt-4 text-xs text-muted">{t.admin.clinicCode}</p>
                <p className="tabular text-2xl font-semibold tracking-[0.2em] text-primary" dir="ltr">{catalog.tenant.clinicCode}</p>
                <Button className="mt-6" onClick={() => router.push(`/${locale}/reception`)}>{t.nav.reception}</Button>
              </div>
            ) : (
              <div className="space-y-4">
                <ul className="space-y-1.5 text-sm">
                  {(['branch', 'services', 'doctor', 'hours'] as Step[]).map((k) => (
                    <li key={k} className="flex items-center gap-2">
                      <span className={cn('size-2 rounded-full', done[k] ? 'bg-primary' : 'bg-danger')} />{labels[k]}
                    </li>
                  ))}
                </ul>
                {s.error && <ErrorNote message={s.error} />}
                <Button size="lg" loading={s.busy} disabled={!(['branch', 'services', 'doctor', 'hours'] as Step[]).every((k) => done[k])}
                  onClick={async () => { if (await s.run(() => api('/clinic/setup/complete', { method: 'POST' }))) await reloadCatalog(); }}>
                  {t.admin.finishSetup}
                </Button>
              </div>
            )
          )}
        </Panel>
      </div>
    </>
  );
}
