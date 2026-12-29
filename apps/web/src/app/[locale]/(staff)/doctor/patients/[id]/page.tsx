'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Plus, Stethoscope } from 'lucide-react';
import { PERMISSIONS as P } from '@lm/shared';
import type { Chart, History } from '@/components/clinical/types';
import { PregnancyTab } from '@/components/clinical/pregnancy-tab';
import { IvfTab } from '@/components/clinical/ivf-tab';
import { SurgeriesTab, useSurgeryLabels } from '@/components/clinical/surgeries-tab';
import { hasModule } from '@/components/staff/shell';
import { useMaritalLabels } from '@/components/patients/marital';
import { Toggle, useSubmit } from '@/components/admin/forms';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, Panel, PanelHeader, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { ageOf, clinicLocalToIso, cn, pick, todayIn } from '@/lib/utils';

type Tab = 'overview' | 'visits' | 'rx' | 'labs' | 'us' | 'surg' | 'preg' | 'ivf';

const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={cn('min-h-20 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm focus:border-secondary focus:outline-none', p.className)} />
);

function HistoryForm({ patientId, current, onDone }: { patientId: string; current: History | null; onDone: () => void }) {
  const { t } = useI18n();
  const { api } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({
    bloodGroup: current?.bloodGroup ?? '', allergies: (current?.allergies ?? []).join('، '),
    chronicConditions: current?.chronicConditions ?? '', surgicalHistory: current?.surgicalHistory ?? '', familyHistory: current?.familyHistory ?? '',
    gynecologicHistory: current?.gynecologicHistory ?? '', obstetricSummary: current?.obstetricSummary ?? '',
    gravida: current?.gravida?.toString() ?? '', para: current?.para?.toString() ?? '', abortions: current?.abortions?.toString() ?? '',
    currentMedications: current?.currentMedications ?? '', notes: current?.notes ?? '',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const intOrNull = (v: string) => (v === '' ? null : Number(v));
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const body = {
        bloodGroup: f.bloodGroup || null, allergies: f.allergies.split(/[,،\n]/).map((x) => x.trim()).filter(Boolean),
        chronicConditions: f.chronicConditions || null, surgicalHistory: f.surgicalHistory || null, familyHistory: f.familyHistory || null,
        gynecologicHistory: f.gynecologicHistory || null, obstetricSummary: f.obstetricSummary || null,
        gravida: intOrNull(f.gravida), para: intOrNull(f.para), abortions: intOrNull(f.abortions), currentMedications: f.currentMedications || null, notes: f.notes || null,
      };
      if (await s.run(() => api(`/clinical/patients/${patientId}/history`, { method: 'PUT', body }))) onDone();
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.clinical.bloodGroup} htmlFor="bg"><Select id="bg" value={f.bloodGroup} onChange={set('bloodGroup')}><option value="">—</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => <option key={g}>{g}</option>)}</Select></Field>
        <Field label={t.clinical.allergies} htmlFor="al" hint="Penicillin، Latex"><Input id="al" value={f.allergies} onChange={set('allergies')} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="G" htmlFor="g"><Input id="g" inputMode="numeric" dir="ltr" value={f.gravida} onChange={set('gravida')} /></Field>
        <Field label="P" htmlFor="p"><Input id="p" inputMode="numeric" dir="ltr" value={f.para} onChange={set('para')} /></Field>
        <Field label="A" htmlFor="a"><Input id="a" inputMode="numeric" dir="ltr" value={f.abortions} onChange={set('abortions')} /></Field>
      </div>
      {([['gynecologicHistory', t.clinical.gyn], ['obstetricSummary', t.clinical.obstetric], ['chronicConditions', t.clinical.chronic], ['surgicalHistory', t.clinical.surgical], ['familyHistory', t.clinical.family], ['currentMedications', t.clinical.medications], ['notes', t.clinical.notes]] as const).map(([k, label]) => (
        <Field key={k} label={label} htmlFor={k}><Textarea id={k} value={f[k]} onChange={set(k)} /></Field>
      ))}
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.common.save}</Button>
    </form>
  );
}

function LabForm({ patientId, onDone }: { patientId: string; onDone: () => void }) {
  const { t } = useI18n();
  const { api } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({ testName: '', value: '', unit: '', referenceRange: '', flag: '', takenAt: `${todayIn()}T09:00`, visibleToPatient: false });
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (await s.run(() => api(`/clinical/patients/${patientId}/lab-results`, { method: 'POST', body: { ...f, unit: f.unit || null, referenceRange: f.referenceRange || null, flag: f.flag || null, takenAt: clinicLocalToIso(f.takenAt) } }))) onDone();
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.clinical.test} htmlFor="lt"><Input id="lt" required dir="auto" value={f.testName} onChange={(e) => setF({ ...f, testName: e.target.value })} /></Field>
        <Field label={t.clinical.value} htmlFor="lv"><Input id="lv" required dir="ltr" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
        <Field label={t.clinical.unit} htmlFor="lu"><Input id="lu" dir="ltr" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
        <Field label={t.clinical.refRange} htmlFor="lr"><Input id="lr" dir="ltr" value={f.referenceRange} onChange={(e) => setF({ ...f, referenceRange: e.target.value })} /></Field>
        <Field label={t.clinical.flag} htmlFor="lf"><Select id="lf" value={f.flag} onChange={(e) => setF({ ...f, flag: e.target.value })}><option value="">—</option>{['LOW', 'HIGH', 'ABNORMAL', 'CRITICAL'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
        <Field label={t.clinical.takenAt} htmlFor="ld"><Input id="ld" type="datetime-local" dir="ltr" value={f.takenAt} onChange={(e) => setF({ ...f, takenAt: e.target.value })} /></Field>
      </div>
      <Toggle checked={f.visibleToPatient} onChange={(v) => setF({ ...f, visibleToPatient: v })} label={t.clinical.shareWithPatient} />
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.common.save}</Button>
    </form>
  );
}

function UltrasoundForm({ patientId, onDone }: { patientId: string; onDone: () => void }) {
  const { t } = useI18n();
  const { api } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({ kind: 'PELVIC', findings: '', impression: '', performedAt: `${todayIn()}T09:00`, visibleToPatient: false });
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (await s.run(() => api(`/clinical/patients/${patientId}/ultrasounds`, { method: 'POST', body: { ...f, impression: f.impression || null, performedAt: clinicLocalToIso(f.performedAt) } }))) onDone();
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.clinical.kind} htmlFor="uk"><Select id="uk" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{['PELVIC', 'TRANSVAGINAL', 'OBSTETRIC', 'FOLLICULAR', 'BREAST', 'OTHER'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
        <Field label={t.clinical.takenAt} htmlFor="ud"><Input id="ud" type="datetime-local" dir="ltr" value={f.performedAt} onChange={(e) => setF({ ...f, performedAt: e.target.value })} /></Field>
      </div>
      <Field label={t.clinical.findings} htmlFor="uf"><Textarea id="uf" required className="min-h-32" value={f.findings} onChange={(e) => setF({ ...f, findings: e.target.value })} /></Field>
      <Field label={t.clinical.impression} htmlFor="ui"><Textarea id="ui" value={f.impression} onChange={(e) => setF({ ...f, impression: e.target.value })} /></Field>
      <Toggle checked={f.visibleToPatient} onChange={(v) => setF({ ...f, visibleToPatient: v })} label={t.clinical.shareWithPatient} />
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.common.save}</Button>
    </form>
  );
}

const Row = ({ label, value }: { label: string; value: React.ReactNode }) =>
  value ? <div className="border-b border-line px-4 py-3 last:border-0"><p className="text-xs text-muted">{label}</p><p className="mt-0.5 whitespace-pre-wrap text-sm">{value}</p></div> : null;

export default function PatientChart({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, locale } = useI18n();
  const router = useRouter();
  const { api, can, catalog } = useSession();
  const chart = useAsync(() => api<Chart>(`/clinical/patients/${id}/chart`), [id]);
  const [tab, setTab] = useState<Tab>('overview');
  const sl = useSurgeryLabels();
  const ml = useMaritalLabels();
  const [dialog, setDialog] = useState<'history' | 'lab' | 'us' | null>(null);
  const [busy, setBusy] = useState(false);
  const write = can(P.CLINICAL_WRITE);
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }).format(new Date(iso));

  if (chart.error) return <ErrorNote message={t.common.error} onRetry={chart.reload} retryLabel={t.common.retry} />;
  if (!chart.data) return <Skeleton className="h-96" />;
  const { patient, history, encounters, labResults, ultrasounds } = chart.data;
  const age = ageOf(patient.dateOfBirth);
  const share = async (kind: 'lab-results' | 'ultrasounds', rid: string, v: boolean) => {
    await api(`/clinical/${kind}/${rid}/share`, { method: 'PATCH', body: { visibleToPatient: v } });
    void chart.reload();
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold" dir="auto">{patient.fullName}</h1>
          <p className="mt-0.5 text-[13px] text-muted"><span dir="ltr">{patient.mrn}</span>{age !== null && ` · ${t.clinical.age} ${age}`}{history?.bloodGroup && ` · ${history.bloodGroup}`}{history?.gravida != null && ` · G${history.gravida} P${history.para ?? 0} A${history.abortions ?? 0}`}</p>
          {patient.maritalStatus && (
            <p className="mt-0.5 text-[13px] text-muted">
              {ml[patient.maritalStatus]}{patient.husbandName && ` · ${ml.husband}: ${patient.husbandName}`}{patient.marriageDate && ` · ${ml.marriageDate}: ${fmt(patient.marriageDate)}`}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {history?.allergies.length ? history.allergies.map((a) => <Badge key={a} tone="danger"><AlertTriangle className="size-3" aria-hidden />{a}</Badge>) : <Badge>{t.clinical.noAllergies}</Badge>}
          </div>
        </div>
        {write && (
          <Button loading={busy} onClick={async () => { setBusy(true); try { const e = await api<{ id: string }>('/clinical/encounters', { method: 'POST', body: { patientId: id } }); router.push(`/${locale}/doctor/visits/${e.id}`); } finally { setBusy(false); } }}>
            <Stethoscope aria-hidden />{t.clinical.newVisit}
          </Button>
        )}
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {([['overview', t.clinical.background], ['visits', t.clinical.visits], ['rx', t.clinical.prescriptions], ['labs', t.clinical.labs], ['us', t.clinical.ultrasound], ['surg', sl.tab], ['preg', t.preg.tab], ['ivf', t.ivf.tab]] as [Tab, string][])
          .filter(([k]) => hasModule(catalog, ({ surg: 'surgeries', preg: 'pregnancy', ivf: 'ivf' } as Record<string, string>)[k] ?? 'emr'))
          .map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('-mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm text-muted', tab === k && 'border-primary font-medium text-ink')}>{label}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <Panel>
          <PanelHeader title={t.clinical.background} sub={history ? `v${history.version} · ${fmt(history.createdAt)}` : undefined} actions={write && <Button size="sm" variant="secondary" onClick={() => setDialog('history')}>{t.clinical.editBackground}</Button>} />
          {!history ? <EmptyState title={t.common.empty} /> : (
            <div className="grid md:grid-cols-2">
              <div><Row label={t.clinical.gyn} value={history.gynecologicHistory} /><Row label={t.clinical.obstetric} value={history.obstetricSummary} /><Row label={t.clinical.medications} value={history.currentMedications} /></div>
              <div><Row label={t.clinical.chronic} value={history.chronicConditions} /><Row label={t.clinical.surgical} value={history.surgicalHistory} /><Row label={t.clinical.family} value={history.familyHistory} /><Row label={t.clinical.notes} value={history.notes} /></div>
            </div>
          )}
        </Panel>
      )}

      {tab === 'visits' && (
        <Panel>
          {!encounters.length ? <EmptyState title={t.common.empty} /> : (
            <ul className="divide-y divide-line">
              {encounters.map((e) => (
                <li key={e.id}>
                  <Link href={`/${locale}/doctor/visits/${e.id}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-canvas/60">
                    <div>
                      <p className="text-sm font-medium">{fmt(e.encounterDate)} · {e.doctor ? pick({ ar: e.doctor.nameAr, en: e.doctor.nameEn }, locale) : ''}</p>
                      <p className="mt-0.5 text-xs text-muted">{e.diagnoses.map((d) => d.description).join(' · ') || e.chiefComplaint || '—'}</p>
                      {e.amendmentReason && <p className="mt-0.5 text-xs text-warning">{t.clinical.amend}: {e.amendmentReason}</p>}
                    </div>
                    <Badge tone={e.status === 'DRAFT' ? 'warning' : e.status === 'AMENDED' ? 'neutral' : 'primary'}>{e.status === 'DRAFT' ? t.clinical.draft : e.status === 'AMENDED' ? t.clinical.amended : t.clinical.finalized}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'rx' && (
        <div className="space-y-4">
          {encounters.filter((e) => e.status === 'FINALIZED' && e.prescriptions.some((r) => r.status === 'FINAL')).length === 0 && <Panel><EmptyState title={t.common.empty} /></Panel>}
          {encounters.filter((e) => e.status === 'FINALIZED').flatMap((e) => e.prescriptions.filter((r) => r.status === 'FINAL').map((r) => (
            <Panel key={r.id}>
              <PanelHeader title={r.issuedAt ? fmt(r.issuedAt) : ''} actions={<Link className="text-xs text-primary hover:underline" href={`/${locale}/doctor/visits/${e.id}?print=1`}>{t.clinical.printRx}</Link>} />
              <ol className="divide-y divide-line">
                {r.items.map((it, i) => <li key={i} className="px-4 py-2.5 text-sm"><span className="font-medium" dir="auto">{it.drugName}</span>{it.strength && ` ${it.strength}`} — {it.dose}, {it.frequency}{it.duration && `, ${it.duration}`}</li>)}
              </ol>
            </Panel>
          )))}
        </div>
      )}

      {tab === 'labs' && (
        <Panel>
          <PanelHeader title={t.clinical.labs} actions={write && <Button size="sm" variant="secondary" onClick={() => setDialog('lab')}><Plus aria-hidden />{t.clinical.addResult}</Button>} />
          {!labResults.length ? <EmptyState title={t.common.empty} /> : (
            <Table>
              <thead><tr><Th>{t.clinical.takenAt}</Th><Th>{t.clinical.test}</Th><Th>{t.clinical.value}</Th><Th className="hidden md:table-cell">{t.clinical.refRange}</Th><Th>{t.clinical.shareWithPatient}</Th></tr></thead>
              <tbody>
                {labResults.map((r) => (
                  <tr key={r.id}>
                    <Td className="tabular text-muted">{fmt(r.takenAt)}</Td>
                    <Td dir="auto">{r.testName}</Td>
                    <Td className="tabular" dir="ltr">{r.value} {r.unit} {r.flag && <Badge tone="danger">{r.flag}</Badge>}</Td>
                    <Td className="hidden text-muted md:table-cell" dir="ltr">{r.referenceRange ?? '—'}</Td>
                    <Td>{write ? <Toggle checked={r.visibleToPatient} onChange={(v) => share('lab-results', r.id, v)} label="" /> : r.visibleToPatient ? '✓' : '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
      )}

      {tab === 'us' && (
        <div className="space-y-4">
          {write && <Button variant="secondary" onClick={() => setDialog('us')}><Plus aria-hidden />{t.clinical.addUltrasound}</Button>}
          {!ultrasounds.length && <Panel><EmptyState title={t.common.empty} /></Panel>}
          {ultrasounds.map((u) => (
            <Panel key={u.id}>
              <PanelHeader title={`${u.kind} · ${fmt(u.performedAt)}`} actions={write && <Toggle checked={u.visibleToPatient} onChange={(v) => share('ultrasounds', u.id, v)} label={t.clinical.shareWithPatient} />} />
              <Row label={t.clinical.findings} value={u.findings} />
              <Row label={t.clinical.impression} value={u.impression} />
            </Panel>
          ))}
        </div>
      )}

      {tab === 'surg' && <SurgeriesTab patientId={id} canWrite={write} />}
      {tab === 'preg' && <PregnancyTab patientId={id} canWrite={write} />}
      {tab === 'ivf' && <IvfTab patientId={id} />}

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog && (
          <DialogContent side className="max-w-xl" title={dialog === 'history' ? t.clinical.editBackground : dialog === 'lab' ? t.clinical.addResult : t.clinical.addUltrasound}>
            {dialog === 'history' && <HistoryForm patientId={id} current={history} onDone={() => { setDialog(null); void chart.reload(); }} />}
            {dialog === 'lab' && <LabForm patientId={id} onDone={() => { setDialog(null); void chart.reload(); }} />}
            {dialog === 'us' && <UltrasoundForm patientId={id} onDone={() => { setDialog(null); void chart.reload(); }} />}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
