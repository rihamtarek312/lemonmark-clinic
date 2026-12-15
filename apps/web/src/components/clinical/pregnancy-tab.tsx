'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Toggle, useSubmit } from '@/components/admin/forms';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, Panel, PanelHeader, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { ApiError } from '@/lib/api';
import { clinicLocalToIso, fmtDate, todayIn } from '@/lib/utils';

interface Visit { id: string; phase: string; visitDate: string; gaWeeks: number | null; gaDays: number | null; bpSystolic: number | null; bpDiastolic: number | null; weightKg: string | null; fundalHeightCm: string | null; fetalHeartRate: number | null; presentation: string | null; notes: string | null }
interface Preg {
  id: string; status: 'ACTIVE' | 'DELIVERED' | 'ENDED'; lmp: string | null; eddConfirmed: string | null; eddSource: string | null; eddSuggestedFromLmp: string | null;
  gestationalAge: { weeks: number; days: number } | null; riskNotes: string | null; outcome: string | null; visibleToPatient: boolean;
  visits: Visit[]; schedule: { id: string; title: string; dueDate: string; done: boolean }[];
  delivery: { deliveryDate: string; mode: string; gestationWeeks: number | null; babies: { sex: string; weightGrams: number | null; apgar1: number | null; apgar5: number | null }[] } | null;
}

export function PregnancyTab({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const { t, locale } = useI18n();
  const { api } = useSession();
  const list = useAsync(() => api<Preg[]>(`/clinical/patients/${patientId}/pregnancies`), [patientId]);
  const s = useSubmit();
  const [dialog, setDialog] = useState<'start' | 'visit' | 'delivery' | 'end' | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const n = (k: string) => (f[k] ? Number(f[k]) : null);
  const d = (iso: string) => fmtDate(iso.slice(0, 10), locale, { day: 'numeric', month: 'short', year: 'numeric' });

  if (list.error instanceof ApiError && list.error.code === 'MODULE_DISABLED') return <Panel><EmptyState title={t.preg.disabled} /></Panel>;
  if (!list.data) return <Skeleton className="h-40" />;
  const active = list.data.find((p) => p.status === 'ACTIVE');
  const run = async (fn: () => Promise<unknown>) => { if (await s.run(fn)) { setDialog(null); setF({}); void list.reload(); } };
  const patch = (body: object) => run(() => api(`/clinical/pregnancies/${active!.id}`, { method: 'PATCH', body }));
  const ga = (w: number | null, dd: number | null) => (w == null ? '—' : `${w}${t.preg.weeksShort} ${dd ?? 0}${t.preg.daysShort}`);

  return (
    <div className="space-y-4">
      {s.error && <ErrorNote message={s.error} />}
      {!active && canWrite && <Button onClick={() => setDialog('start')}><Plus aria-hidden />{t.preg.start}</Button>}
      {!active && !list.data.length && <Panel><EmptyState title={t.common.empty} /></Panel>}

      {active && (
        <>
          <Panel>
            <PanelHeader title={t.preg.tab} actions={canWrite && <Toggle checked={active.visibleToPatient} onChange={(v) => patch({ visibleToPatient: v })} label={t.preg.shareTracker} />} />
            <div className="grid gap-4 p-4 sm:grid-cols-3">
              <div><p className="text-xs text-muted">{t.preg.ga}</p><p className="tabular text-2xl font-semibold text-primary">{active.gestationalAge ? ga(active.gestationalAge.weeks, active.gestationalAge.days) : '—'}</p></div>
              <div>
                <p className="text-xs text-muted">{t.preg.eddConfirmed}</p>
                <p className="text-sm font-medium">{active.eddConfirmed ? d(active.eddConfirmed) : '—'} {active.eddSource && <Badge>{active.eddSource}</Badge>}</p>
                {!active.eddConfirmed && active.eddSuggestedFromLmp && <p className="mt-1 text-xs text-warning">{t.preg.eddSuggested}: {d(active.eddSuggestedFromLmp)}</p>}
              </div>
              <div><p className="text-xs text-muted">{t.preg.lmp}</p><p className="text-sm">{active.lmp ? d(active.lmp) : '—'}</p></div>
            </div>
            {canWrite && (
              <form className="flex flex-wrap items-end gap-3 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); void patch({ eddConfirmed: f.edd || active.eddSuggestedFromLmp, eddSource: f.eddSource || 'LMP', ...(f.lmp ? { lmp: f.lmp } : {}) }); }}>
                <Field label={t.preg.lmp} htmlFor="plmp"><Input id="plmp" type="date" dir="ltr" defaultValue={active.lmp ?? ''} onChange={set('lmp')} /></Field>
                <Field label={t.preg.eddConfirmed} htmlFor="pedd"><Input id="pedd" type="date" dir="ltr" defaultValue={active.eddConfirmed ?? active.eddSuggestedFromLmp ?? ''} onChange={set('edd')} /></Field>
                <Field label={t.preg.eddSource} htmlFor="psrc"><Select id="psrc" defaultValue={active.eddSource ?? 'LMP'} onChange={set('eddSource')}>{['LMP', 'ULTRASOUND', 'IVF_TRANSFER', 'OTHER'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
                <Button type="submit" variant="secondary" loading={s.busy}>{t.preg.confirmEdd}</Button>
              </form>
            )}
            <p className="border-t border-line px-4 py-2 text-xs text-muted">{t.preg.calcNote}</p>
          </Panel>

          <Panel>
            <PanelHeader title={t.preg.visits} actions={canWrite && <Button size="sm" variant="secondary" onClick={() => { setF({ visitDate: todayIn(), phase: 'ANTENATAL' }); setDialog('visit'); }}><Plus aria-hidden />{t.preg.addVisit}</Button>} />
            {!active.visits.length ? <EmptyState title={t.common.empty} /> : (
              <Table>
                <thead><tr><Th>{t.clinical.takenAt}</Th><Th>{t.preg.ga}</Th><Th>{t.clinical.bp}</Th><Th>{t.clinical.weight}</Th><Th className="hidden md:table-cell">{t.preg.fhr}</Th><Th className="hidden lg:table-cell">{t.clinical.notes}</Th></tr></thead>
                <tbody>
                  {active.visits.map((v) => (
                    <tr key={v.id}>
                      <Td className="tabular">{d(v.visitDate)} {v.phase === 'POSTPARTUM' && <Badge>{t.preg.postpartum}</Badge>}</Td>
                      <Td className="tabular">{ga(v.gaWeeks, v.gaDays)}</Td>
                      <Td className="tabular" dir="ltr">{v.bpSystolic ? `${v.bpSystolic}/${v.bpDiastolic}` : '—'}</Td>
                      <Td className="tabular">{v.weightKg ?? '—'}</Td>
                      <Td className="tabular hidden md:table-cell">{v.fetalHeartRate ?? '—'}</Td>
                      <Td className="hidden text-muted lg:table-cell">{v.notes ?? ''}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Panel>

          <Panel>
            <PanelHeader title={t.preg.schedule} />
            <ul className="divide-y divide-line">
              {active.schedule.map((it) => (
                <li key={it.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" disabled={!canWrite} checked={it.done} className="accent-[var(--brand-primary)]" onChange={(e) => run(() => api(`/clinical/pregnancy-schedule/${it.id}`, { method: 'PATCH', body: { done: e.target.checked } }))} /><span className={it.done ? 'text-subtle line-through' : ''}>{it.title}</span></label>
                  <span className="flex items-center gap-2"><span className="tabular text-xs text-muted">{d(it.dueDate)}</span>{canWrite && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => run(() => api(`/clinical/pregnancy-schedule/${it.id}`, { method: 'DELETE' }))}><Trash2 /></Button>}</span>
                </li>
              ))}
            </ul>
            {canWrite && (
              <form className="flex flex-wrap items-end gap-2 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/clinical/pregnancies/${active.id}/schedule`, { method: 'POST', body: { title: f.sTitle, dueDate: f.sDate } })); }}>
                <Input className="w-64" required placeholder={t.clinical.description} aria-label={t.clinical.description} value={f.sTitle ?? ''} onChange={set('sTitle')} />
                <Input className="w-44" type="date" required dir="ltr" aria-label={t.booking.date} value={f.sDate ?? ''} onChange={set('sDate')} />
                <Button type="submit" variant="secondary"><Plus aria-hidden />{t.preg.addItem}</Button>
              </form>
            )}
          </Panel>

          {canWrite && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => { setF({ mode: 'SVD', sex: 'F', when: `${todayIn()}T09:00` }); setDialog('delivery'); }}>{t.preg.recordDelivery}</Button>
              <Button variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => { setF({ endedAt: todayIn() }); setDialog('end'); }}>{t.preg.end}</Button>
            </div>
          )}
        </>
      )}

      {list.data.filter((p) => p.status !== 'ACTIVE').map((p) => (
        <Panel key={p.id}>
          <PanelHeader title={`${p.status === 'DELIVERED' ? t.preg.delivery : t.preg.outcome} · ${p.eddConfirmed ? d(p.eddConfirmed) : ''}`} />
          <div className="p-4 text-sm">
            {p.delivery ? <>{p.delivery.mode} · {d(p.delivery.deliveryDate)}{p.delivery.gestationWeeks && ` · ${p.delivery.gestationWeeks}${t.preg.weeksShort}`} · {p.delivery.babies.map((b) => `${b.sex}${b.weightGrams ? ` ${b.weightGrams}g` : ''}`).join(', ')}</> : p.outcome}
          </div>
        </Panel>
      ))}

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog && (
          <DialogContent side className="max-w-lg" title={dialog === 'start' ? t.preg.start : dialog === 'visit' ? t.preg.addVisit : dialog === 'delivery' ? t.preg.recordDelivery : t.preg.end}>
            {dialog === 'start' && (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/clinical/patients/${patientId}/pregnancies`, { method: 'POST', body: { lmp: f.lmp || null, riskNotes: f.risk || null } })); }}>
                <Field label={t.preg.lmp} htmlFor="slmp"><Input id="slmp" type="date" dir="ltr" value={f.lmp ?? ''} onChange={set('lmp')} /></Field>
                <Field label={t.preg.risk} htmlFor="srisk"><Input id="srisk" value={f.risk ?? ''} onChange={set('risk')} /></Field>
                {s.error && <ErrorNote message={s.error} />}
                <Button type="submit" loading={s.busy}>{t.common.save}</Button>
              </form>
            )}
            {dialog === 'visit' && active && (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/clinical/pregnancies/${active.id}/visits`, { method: 'POST', body: {
                phase: f.phase, visitDate: f.visitDate, gaWeeks: n('gaWeeks'), gaDays: n('gaDays'), bpSystolic: n('sys'), bpDiastolic: n('dia'), weightKg: n('weight'),
                fundalHeightCm: n('fundal'), fetalHeartRate: n('fhr'), presentation: f.presentation || null, urineProtein: f.urine || null, notes: f.notes || null,
              } })); }}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t.booking.date} htmlFor="vd"><Input id="vd" type="date" required dir="ltr" value={f.visitDate} onChange={set('visitDate')} /></Field>
                  <Field label={t.platform.status} htmlFor="vp"><Select id="vp" value={f.phase} onChange={set('phase')}><option value="ANTENATAL">ANC</option><option value="POSTPARTUM">{t.preg.postpartum}</option></Select></Field>
                  <Field label={`${t.preg.ga} (${t.preg.weeksShort})`} htmlFor="vgw" hint={t.preg.calcNote}><Input id="vgw" inputMode="numeric" dir="ltr" value={f.gaWeeks ?? ''} onChange={set('gaWeeks')} /></Field>
                  <Field label={`${t.preg.ga} (${t.preg.daysShort})`} htmlFor="vgd"><Input id="vgd" inputMode="numeric" dir="ltr" value={f.gaDays ?? ''} onChange={set('gaDays')} /></Field>
                  <Field label={t.clinical.bp} htmlFor="vs"><div className="flex items-center gap-1" dir="ltr"><Input id="vs" inputMode="numeric" value={f.sys ?? ''} onChange={set('sys')} /><span>/</span><Input aria-label="Diastolic" inputMode="numeric" value={f.dia ?? ''} onChange={set('dia')} /></div></Field>
                  <Field label={t.clinical.weight} htmlFor="vw"><Input id="vw" inputMode="decimal" dir="ltr" value={f.weight ?? ''} onChange={set('weight')} /></Field>
                  <Field label={t.preg.fundal} htmlFor="vf"><Input id="vf" inputMode="decimal" dir="ltr" value={f.fundal ?? ''} onChange={set('fundal')} /></Field>
                  <Field label={t.preg.fhr} htmlFor="vh"><Input id="vh" inputMode="numeric" dir="ltr" value={f.fhr ?? ''} onChange={set('fhr')} /></Field>
                  <Field label={t.preg.presentation} htmlFor="vpr"><Input id="vpr" value={f.presentation ?? ''} onChange={set('presentation')} /></Field>
                  <Field label={t.preg.urine} htmlFor="vu"><Input id="vu" value={f.urine ?? ''} onChange={set('urine')} /></Field>
                </div>
                <Field label={t.clinical.notes} htmlFor="vn"><Input id="vn" value={f.notes ?? ''} onChange={set('notes')} /></Field>
                {s.error && <ErrorNote message={s.error} />}
                <Button type="submit" loading={s.busy}>{t.common.save}</Button>
              </form>
            )}
            {dialog === 'delivery' && active && (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/clinical/pregnancies/${active.id}/delivery`, { method: 'POST', body: {
                deliveryDate: clinicLocalToIso(f.when), mode: f.mode, gestationWeeks: n('gw'), babies: [{ sex: f.sex, weightGrams: n('bw'), apgar1: n('a1'), apgar5: n('a5') }], complications: f.comp || null,
              } })); }}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t.booking.date} htmlFor="dd"><Input id="dd" type="datetime-local" required dir="ltr" value={f.when} onChange={set('when')} /></Field>
                  <Field label={t.preg.mode} htmlFor="dm"><Select id="dm" value={f.mode} onChange={set('mode')}>{['SVD', 'CS', 'ASSISTED', 'OTHER'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
                  <Field label={`${t.preg.ga} (${t.preg.weeksShort})`} htmlFor="dg"><Input id="dg" inputMode="numeric" dir="ltr" value={f.gw ?? ''} onChange={set('gw')} /></Field>
                  <Field label={t.preg.sex} htmlFor="ds"><Select id="ds" value={f.sex} onChange={set('sex')}><option value="F">F</option><option value="M">M</option><option value="U">—</option></Select></Field>
                  <Field label={t.preg.weightGrams} htmlFor="dw"><Input id="dw" inputMode="numeric" dir="ltr" value={f.bw ?? ''} onChange={set('bw')} /></Field>
                  <Field label="Apgar 1 / 5" htmlFor="da1"><div className="flex gap-1" dir="ltr"><Input id="da1" inputMode="numeric" value={f.a1 ?? ''} onChange={set('a1')} /><Input aria-label="Apgar 5" inputMode="numeric" value={f.a5 ?? ''} onChange={set('a5')} /></div></Field>
                </div>
                <Field label={t.clinical.notes} htmlFor="dc"><Input id="dc" value={f.comp ?? ''} onChange={set('comp')} /></Field>
                {s.error && <ErrorNote message={s.error} />}
                <Button type="submit" loading={s.busy}>{t.common.save}</Button>
              </form>
            )}
            {dialog === 'end' && active && (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/clinical/pregnancies/${active.id}/end`, { method: 'POST', body: { outcome: f.outcome, endedAt: f.endedAt } })); }}>
                <Field label={t.preg.outcome} htmlFor="eo"><Input id="eo" required minLength={2} value={f.outcome ?? ''} onChange={set('outcome')} /></Field>
                <Field label={t.booking.date} htmlFor="ed"><Input id="ed" type="date" required dir="ltr" value={f.endedAt} onChange={set('endedAt')} /></Field>
                {s.error && <ErrorNote message={s.error} />}
                <Button type="submit" variant="danger" loading={s.busy}>{t.preg.end}</Button>
              </form>
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
