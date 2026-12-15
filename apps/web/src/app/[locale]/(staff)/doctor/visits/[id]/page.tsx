'use client';
import { Suspense, use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, FileSignature, PenLine, Plus, Printer, Trash2 } from 'lucide-react';
import { PERMISSIONS as P } from '@lm/shared';
import type { Encounter, History, RxItem } from '@/components/clinical/types';
import { Badge, Button, ErrorNote, Field, Input, Panel, PanelHeader, Skeleton } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { ApiError } from '@/lib/api';
import { ageOf, cn, pick } from '@/lib/utils';

interface Form {
  chiefComplaint: string; examination: string; assessment: string; plan: string;
  bpSystolic: string; bpDiastolic: string; pulse: string; temperatureC: string; weightKg: string; heightCm: string; followUpDate: string;
  diagnoses: { code: string; description: string; isPrimary: boolean }[];
  rxNotes: string; items: RxItem[]; labTests: string[];
}
const emptyItem: RxItem = { drugName: '', strength: '', dose: '', route: '', frequency: '', duration: '', instructions: '' };
const toForm = (e: Encounter): Form => ({
  chiefComplaint: e.chiefComplaint ?? '', examination: e.examination ?? '', assessment: e.assessment ?? '', plan: e.plan ?? '',
  bpSystolic: e.bpSystolic?.toString() ?? '', bpDiastolic: e.bpDiastolic?.toString() ?? '', pulse: e.pulse?.toString() ?? '',
  temperatureC: e.temperatureC ?? '', weightKg: e.weightKg ?? '', heightCm: e.heightCm ?? '', followUpDate: e.followUpDate?.slice(0, 10) ?? '',
  diagnoses: e.diagnoses.map((d) => ({ code: d.code ?? '', description: d.description, isPrimary: d.isPrimary })),
  rxNotes: e.prescriptions[0]?.notes ?? '', items: e.prescriptions[0]?.items.map((i) => ({ ...i })) ?? [],
  labTests: e.labOrders?.[0]?.tests ?? [],
});
const num = (v: string) => (v.trim() === '' ? null : Number(v));
const opt = (v: string | null) => (v && v.trim() ? v.trim() : null);
const toBody = (f: Form) => ({
  chiefComplaint: opt(f.chiefComplaint), examination: opt(f.examination), assessment: opt(f.assessment), plan: opt(f.plan),
  bpSystolic: num(f.bpSystolic), bpDiastolic: num(f.bpDiastolic), pulse: num(f.pulse), temperatureC: num(f.temperatureC), weightKg: num(f.weightKg), heightCm: num(f.heightCm),
  followUpDate: f.followUpDate || null,
  diagnoses: f.diagnoses.filter((d) => d.description.trim()).map((d) => ({ code: opt(d.code), description: d.description.trim(), isPrimary: d.isPrimary })),
  prescription: { notes: opt(f.rxNotes), items: f.items.filter((i) => i.drugName.trim() && i.dose.trim() && i.frequency.trim()).map((i) => ({ drugName: i.drugName.trim(), strength: opt(i.strength), dose: i.dose.trim(), route: opt(i.route), frequency: i.frequency.trim(), duration: opt(i.duration), instructions: opt(i.instructions) })) },
  labTests: f.labTests.map((x) => x.trim()).filter(Boolean),
});

const Area = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={cn('min-h-20 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm focus:border-secondary focus:outline-none disabled:bg-canvas', p.className)} />
);

function Workspace({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const search = useSearchParams();
  const { api, can, catalog } = useSession();
  const [enc, setEnc] = useState<Encounter | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [state, setState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const [confirm, setConfirm] = useState<'finalize' | 'amend' | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const e = await api<Encounter>(`/clinical/encounters/${id}`);
    setEnc(e);
    setF(toForm(e));
    const v = await api<History[]>(`/clinical/patients/${e.patientId}/history/versions`).catch(() => []);
    setHistory(v[0] ?? null);
  }, [api, id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (search.get('print') && enc) setTimeout(() => window.print(), 400);
  }, [search, enc]);

  const editable = enc?.status === 'DRAFT' && can(P.CLINICAL_WRITE);
  const save = useCallback(async (form: Form) => {
    setState('saving');
    try {
      const e = await api<Encounter>(`/clinical/encounters/${id}`, { method: 'PATCH', body: toBody(form) });
      // The update response omits the patient header; keep the one already loaded.
      setEnc((prev) => ({ ...e, patient: prev?.patient ?? e.patient }));
      setState('saved');
    } catch {
      setState('error');
    }
  }, [api, id]);
  const update = (patch: Partial<Form>) => {
    if (!f || !editable) return;
    const next = { ...f, ...patch };
    setF(next);
    setState('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(next), 1500);
  };
  // Flush pending changes when leaving the page.
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  if (!enc || !f) return <Skeleton className="h-96" />;
  const p = enc.patient!;
  const age = ageOf(p.dateOfBirth);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update({ [k]: e.target.value } as Partial<Form>);
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'long', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  const rx = enc.prescriptions[0];

  return (
    <>
      {/* Printable prescription (shown only when printing). */}
      <div className="hidden print:block print:p-8">
        <div className="flex items-start justify-between border-b border-ink pb-4">
          <div><p className="text-xl font-semibold">{pick(catalog?.tenant.name, locale)}</p><p className="text-sm">{enc.doctor ? pick({ ar: enc.doctor.nameAr, en: enc.doctor.nameEn }, locale) : ''}</p></div>
          <p className="text-sm">{fmt(rx?.issuedAt ?? enc.encounterDate)}</p>
        </div>
        <p className="mt-4 text-sm">{t.patient.name}: <b>{p.fullName}</b> · {p.mrn}{age !== null && ` · ${age} ${t.clinical.years}`}</p>
        <p className="mt-6 text-2xl font-semibold">℞</p>
        <ol className="mt-2 list-decimal space-y-3 ps-6">
          {(rx?.items ?? []).map((i, k) => <li key={k}><b dir="auto">{i.drugName}</b>{i.strength && ` ${i.strength}`}<br />{i.dose} — {i.frequency}{i.duration && ` — ${i.duration}`}{i.route && ` (${i.route})`}{i.instructions && <><br /><span className="text-sm">{i.instructions}</span></>}</li>)}
        </ol>
        {rx?.notes && <p className="mt-6 text-sm">{rx.notes}</p>}
        {enc.status !== 'FINALIZED' && <p className="mt-10 text-sm font-semibold">{t.clinical.draft}</p>}
      </div>

      <div className="print:hidden">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href={`/${locale}/doctor/patients/${p.id}`} className="text-lg font-semibold hover:underline" dir="auto">{p.fullName}</Link>
            <p className="mt-0.5 text-[13px] text-muted"><span dir="ltr">{p.mrn}</span>{age !== null && ` · ${age} ${t.clinical.years}`} · {fmt(enc.encounterDate)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge tone={enc.status === 'DRAFT' ? 'warning' : enc.status === 'AMENDED' ? 'neutral' : 'primary'}>{enc.status === 'DRAFT' ? t.clinical.draft : enc.status === 'AMENDED' ? t.clinical.amended : t.clinical.finalized}</Badge>
              {history?.allergies.map((a) => <Badge key={a} tone="danger"><AlertTriangle className="size-3" aria-hidden />{a}</Badge>)}
              {enc.amendmentReason && <span className="text-xs text-warning">{t.clinical.amend}: {enc.amendmentReason}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editable && <span className="text-xs text-muted" role="status">{state === 'saving' ? t.clinical.saving : state === 'saved' ? t.clinical.savedAt : state === 'error' ? t.common.error : ''}</span>}
            {editable && <Button variant="secondary" onClick={() => save(f)} loading={state === 'saving'}>{t.clinical.saveDraft}</Button>}
            {(rx?.items.length ?? 0) > 0 && <Button variant="secondary" onClick={() => window.print()}><Printer aria-hidden />{t.clinical.printRx}</Button>}
            {editable && <Button onClick={() => setConfirm('finalize')}><FileSignature aria-hidden />{t.clinical.finalize}</Button>}
            {enc.status === 'FINALIZED' && can(P.CLINICAL_WRITE) && <Button variant="secondary" onClick={() => setConfirm('amend')}><PenLine aria-hidden />{t.clinical.amend}</Button>}
          </div>
        </div>
        {err && <div className="mb-4"><ErrorNote message={err} /></div>}

        <div className="grid gap-5 xl:grid-cols-2">
          <div className="space-y-5">
            <Panel>
              <PanelHeader title={t.clinical.complaint} />
              <div className="p-4"><Area aria-label={t.clinical.complaint} disabled={!editable} value={f.chiefComplaint} onChange={set('chiefComplaint')} /></div>
            </Panel>
            <Panel>
              <PanelHeader title={t.clinical.vitals} />
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
                <Field label={t.clinical.bp} htmlFor="bp">
                  <div className="flex items-center gap-1" dir="ltr">
                    <Input id="bp" inputMode="numeric" disabled={!editable} value={f.bpSystolic} onChange={set('bpSystolic')} aria-label="Systolic" />
                    <span className="text-muted">/</span>
                    <Input inputMode="numeric" disabled={!editable} value={f.bpDiastolic} onChange={set('bpDiastolic')} aria-label="Diastolic" />
                  </div>
                </Field>
                {([['pulse', t.clinical.pulse], ['temperatureC', t.clinical.temp], ['weightKg', t.clinical.weight], ['heightCm', t.clinical.height]] as const).map(([k, label]) => (
                  <Field key={k} label={label} htmlFor={k}><Input id={k} inputMode="decimal" dir="ltr" disabled={!editable} value={f[k]} onChange={set(k)} /></Field>
                ))}
              </div>
            </Panel>
            <Panel>
              <PanelHeader title={t.clinical.exam} />
              <div className="p-4"><Area aria-label={t.clinical.exam} className="min-h-32" disabled={!editable} value={f.examination} onChange={set('examination')} /></div>
            </Panel>
            <Panel>
              <PanelHeader title={t.clinical.diagnoses} actions={editable && <Button size="sm" variant="ghost" onClick={() => update({ diagnoses: [...f.diagnoses, { code: '', description: '', isPrimary: f.diagnoses.length === 0 }] })}><Plus aria-hidden />{t.clinical.addDiagnosis}</Button>} />
              <div className="space-y-2 p-4">
                {f.diagnoses.length === 0 && <p className="text-sm text-subtle">—</p>}
                {f.diagnoses.map((d, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input className="w-28" dir="ltr" placeholder="ICD-10" aria-label={t.clinical.code} disabled={!editable} value={d.code} onChange={(e) => update({ diagnoses: f.diagnoses.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)) })} />
                    <Input dir="auto" placeholder={t.clinical.description} aria-label={t.clinical.description} disabled={!editable} value={d.description} onChange={(e) => update({ diagnoses: f.diagnoses.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} />
                    <label className="flex items-center gap-1 whitespace-nowrap text-xs text-muted"><input type="radio" name="primary" disabled={!editable} checked={d.isPrimary} onChange={() => update({ diagnoses: f.diagnoses.map((x, j) => ({ ...x, isPrimary: j === i })) })} />{t.clinical.primary}</label>
                    {editable && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => update({ diagnoses: f.diagnoses.filter((_, j) => j !== i) })}><Trash2 /></Button>}
                  </div>
                ))}
              </div>
            </Panel>
            <Panel>
              <PanelHeader title={t.clinical.assessment} />
              <div className="p-4"><Area aria-label={t.clinical.assessment} disabled={!editable} value={f.assessment} onChange={set('assessment')} /></div>
            </Panel>
          </div>

          <div className="space-y-5">
            <Panel>
              <PanelHeader title={t.clinical.rx} actions={editable && <Button size="sm" variant="ghost" onClick={() => update({ items: [...f.items, { ...emptyItem }] })}><Plus aria-hidden />{t.clinical.addDrug}</Button>} />
              <div className="space-y-3 p-4">
                {f.items.length === 0 && <p className="text-sm text-subtle">—</p>}
                {f.items.map((it, i) => {
                  const upd = (k: keyof RxItem) => (e: React.ChangeEvent<HTMLInputElement>) => update({ items: f.items.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) });
                  return (
                    <div key={i} className="space-y-2 rounded-md border border-line p-3">
                      <div className="flex gap-2">
                        <Input dir="auto" placeholder={t.clinical.drug} aria-label={t.clinical.drug} disabled={!editable} value={it.drugName} onChange={upd('drugName')} />
                        <Input className="w-32" dir="auto" placeholder={t.clinical.strength} aria-label={t.clinical.strength} disabled={!editable} value={it.strength ?? ''} onChange={upd('strength')} />
                        {editable && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => update({ items: f.items.filter((_, j) => j !== i) })}><Trash2 /></Button>}
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Input dir="auto" placeholder={t.clinical.dose} aria-label={t.clinical.dose} disabled={!editable} value={it.dose} onChange={upd('dose')} />
                        <Input dir="auto" placeholder={t.clinical.frequency} aria-label={t.clinical.frequency} disabled={!editable} value={it.frequency} onChange={upd('frequency')} />
                        <Input dir="auto" placeholder={t.clinical.duration} aria-label={t.clinical.duration} disabled={!editable} value={it.duration ?? ''} onChange={upd('duration')} />
                        <Input dir="auto" placeholder={t.clinical.route} aria-label={t.clinical.route} disabled={!editable} value={it.route ?? ''} onChange={upd('route')} />
                      </div>
                      <Input dir="auto" placeholder={t.clinical.instructions} aria-label={t.clinical.instructions} disabled={!editable} value={it.instructions ?? ''} onChange={upd('instructions')} />
                    </div>
                  );
                })}
                <Area aria-label={t.clinical.notes} placeholder={t.clinical.notes} className="min-h-14" disabled={!editable} value={f.rxNotes} onChange={set('rxNotes')} />
              </div>
            </Panel>
            <Panel>
              <PanelHeader title={t.clinical.labRequests} actions={editable && <Button size="sm" variant="ghost" onClick={() => update({ labTests: [...f.labTests, ''] })}><Plus aria-hidden />{t.clinical.addTest}</Button>} />
              <div className="flex flex-wrap gap-2 p-4">
                {f.labTests.length === 0 && <p className="text-sm text-subtle">—</p>}
                {f.labTests.map((x, i) => (
                  <div key={i} className="flex items-center gap-1">
                    <Input className="w-44" dir="auto" aria-label={t.clinical.test} disabled={!editable} value={x} onChange={(e) => update({ labTests: f.labTests.map((y, j) => (j === i ? e.target.value : y)) })} />
                    {editable && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => update({ labTests: f.labTests.filter((_, j) => j !== i) })}><Trash2 /></Button>}
                  </div>
                ))}
              </div>
            </Panel>
            <Panel>
              <PanelHeader title={t.clinical.plan} />
              <div className="space-y-3 p-4">
                <Area aria-label={t.clinical.plan} disabled={!editable} value={f.plan} onChange={set('plan')} />
                <Field label={t.clinical.followUp} htmlFor="fu"><Input id="fu" type="date" dir="ltr" className="w-48" disabled={!editable} value={f.followUpDate} onChange={set('followUpDate')} /></Field>
              </div>
            </Panel>
          </div>
        </div>
        <p className="mt-6 text-xs text-muted">{t.clinical.safety}</p>
      </div>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        {confirm && (
          <DialogContent title={confirm === 'finalize' ? t.clinical.finalize : t.clinical.amend} description={confirm === 'finalize' ? t.clinical.finalizeConfirm : undefined}>
            {confirm === 'amend' && <Field label={t.clinical.amendReason} htmlFor="reason"><Input id="reason" required minLength={5} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirm(null)}>{t.common.back}</Button>
              <Button
                loading={busy}
                disabled={confirm === 'amend' && reason.trim().length < 5}
                onClick={async () => {
                  setBusy(true);
                  setErr(null);
                  try {
                    if (confirm === 'finalize') {
                      if (timer.current) clearTimeout(timer.current);
                      await api(`/clinical/encounters/${id}`, { method: 'PATCH', body: toBody(f) });
                      await api(`/clinical/encounters/${id}/finalize`, { method: 'POST' });
                      setConfirm(null);
                      await load();
                    } else {
                      const n = await api<{ id: string }>(`/clinical/encounters/${id}/amend`, { method: 'POST', body: { reason } });
                      setConfirm(null);
                      router.push(`/${locale}/doctor/visits/${n.id}`);
                    }
                  } catch (e) {
                    setErr(e instanceof ApiError ? e.message : t.common.error);
                    setConfirm(null);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t.common.confirm}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

export default function VisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><Workspace id={id} /></Suspense>;
}
