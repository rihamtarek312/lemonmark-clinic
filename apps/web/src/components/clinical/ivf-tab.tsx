'use client';
import { useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { PERMISSIONS as P } from '@lm/shared';
import { Toggle, useSubmit } from '@/components/admin/forms';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, Panel, PanelHeader, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { ApiError } from '@/lib/api';
import { clinicLocalToIso, cn, fmtDate, pick, todayIn } from '@/lib/utils';

interface Cycle {
  id: string; cycleNumber: number; treatmentType: string; status: string; startDate: string | null; partnerName: string | null; partnerConsentOnFile: boolean;
  protocolName: string | null; protocolNotes: string | null; protocolApprovedAt: string | null; triggerAt: string | null; triggerDrug: string | null; triggerDose: string | null;
  betaHcgDate: string | null; betaHcgValue: string | null; outcome: string | null; visibleToPatient: boolean;
  medications: { id: string; drugName: string; dose: string; route: string | null; timeOfDay: string | null; startDate: string; endDate: string | null; active: boolean }[];
  scans: { id: string; scanDate: string; cycleDay: number | null; endometriumMm: string | null; rightFollicles: string[]; leftFollicles: string[]; e2: string | null; notes: string | null }[];
  retrieval: { retrievedAt: string; oocytesTotal: number; mii: number | null; mi: number | null; gv: number | null } | null;
  embryos: { id: string; label: string; day: number | null; grade: string | null; status: string; fertilizationMethod: string | null }[];
  transfers: { id: string; transferAt: string; embryoIds: string[] }[];
  cryo: { id: string; specimen: string; frozenAt: string; tank: string; straw: string; status: string }[];
}
const STAGES = ['PLANNED', 'STIMULATION', 'TRIGGERED', 'RETRIEVED', 'FERTILIZATION', 'TRANSFERRED', 'FREEZE_ALL', 'PREGNANCY_TEST'];

export function IvfTab({ patientId }: { patientId: string }) {
  const { t, locale } = useI18n();
  const { api, can } = useSession();
  const write = can(P.CLINICAL_WRITE);
  const lab = can(P.IVF_LAB_WRITE);
  const list = useAsync(() => api<Cycle[]>(`/ivf/patients/${patientId}/cycles`), [patientId]);
  const witnesses = useAsync(() => api<{ userId: string; fullName: string; role: { ar: string; en: string } }[]>('/ivf/witnesses').catch(() => []), []);
  const [sel, setSel] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const s = useSubmit();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const d = (iso: string) => fmtDate(iso.slice(0, 10), locale, { day: 'numeric', month: 'short' });

  if (list.error instanceof ApiError && list.error.code === 'MODULE_DISABLED') return <Panel><EmptyState title={t.preg.disabled} /></Panel>;
  if (!list.data) return <Skeleton className="h-40" />;
  const c = list.data.find((x) => x.id === sel) ?? list.data[0];
  const run = async (fn: () => Promise<unknown>) => { if (await s.run(fn)) { setF({}); setPicked([]); void list.reload(); } };
  const patch = (body: object) => run(() => api(`/ivf/cycles/${c.id}`, { method: 'PATCH', body }));
  const closed = c && ['COMPLETED', 'CANCELLED'].includes(c.status);
  const mm = (v: string) => v.split(/[\s,،]+/).map(Number).filter((x) => !Number.isNaN(x) && x > 0);
  const WitnessSelect = ({ id }: { id: string }) => (
    <Field label={t.ivf.witness} htmlFor={id}>
      <Select id={id} required value={f.witness ?? ''} onChange={set('witness')}>
        <option value="">—</option>
        {witnesses.data?.map((w) => <option key={w.userId} value={w.userId}>{w.fullName} · {pick(w.role, locale)}</option>)}
      </Select>
    </Field>
  );

  return (
    <div className="space-y-4">
      {s.error && <ErrorNote message={s.error} />}
      <div className="flex flex-wrap items-center gap-2">
        {list.data.map((x) => (
          <button key={x.id} onClick={() => setSel(x.id)} className={cn('h-8 rounded-md border px-3 text-[13px]', c?.id === x.id ? 'border-primary bg-soft text-primary' : 'border-line-strong text-muted')}>
            {t.ivf.cycle} {x.cycleNumber} · {x.treatmentType}
          </button>
        ))}
        {write && (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/patients/${patientId}/cycles`, { method: 'POST', body: { treatmentType: f.newType || 'ICSI' } })); }}>
            <Select aria-label={t.ivf.type} className="w-28" value={f.newType ?? 'ICSI'} onChange={set('newType')}>{['ICSI', 'IVF', 'FET', 'IUI'].map((x) => <option key={x}>{x}</option>)}</Select>
            <Button type="submit" size="sm"><Plus aria-hidden />{t.ivf.newCycle}</Button>
          </form>
        )}
      </div>
      {!c ? <Panel><EmptyState title={t.common.empty} /></Panel> : (
        <>
          <Panel>
            <PanelHeader title={`${t.ivf.cycle} ${c.cycleNumber} · ${c.treatmentType}`} sub={c.outcome ?? undefined}
              actions={write && !closed && <Toggle checked={c.visibleToPatient} onChange={(v) => patch({ visibleToPatient: v })} label={t.ivf.shareJourney} />} />
            <div className="flex flex-wrap gap-1 px-4 pt-4" aria-label={t.ivf.status}>
              {STAGES.map((st) => (
                <button key={st} disabled={!write || closed} onClick={() => patch({ status: st })}
                  className={cn('h-7 rounded-sm px-2 text-2xs font-medium', c.status === st ? 'bg-primary text-primary-fg' : 'bg-canvas text-muted hover:bg-soft disabled:hover:bg-canvas')}>{st}</button>
              ))}
              {closed && <Badge tone="neutral">{c.status}</Badge>}
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-3">
              <Field label={t.ivf.partner} htmlFor="ip"><Input id="ip" disabled={!write || closed} defaultValue={c.partnerName ?? ''} onBlur={(e) => e.target.value !== (c.partnerName ?? '') && patch({ partnerName: e.target.value || null })} /></Field>
              <div className="pt-6"><Toggle checked={c.partnerConsentOnFile} onChange={(v) => write && !closed && patch({ partnerConsentOnFile: v })} label={t.ivf.consent} /></div>
              <Field label={t.booking.date} htmlFor="isd"><Input id="isd" type="date" dir="ltr" disabled={!write || closed} defaultValue={c.startDate?.slice(0, 10) ?? ''} onBlur={(e) => patch({ startDate: e.target.value || null })} /></Field>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title={t.ivf.protocol} actions={c.protocolApprovedAt ? <Badge tone="primary"><CheckCircle2 className="size-3" />{t.ivf.approved}</Badge> : <Badge tone="warning">{t.ivf.notApproved}</Badge>} />
            <div className="grid gap-3 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
              <Field label={t.ivf.protocol} htmlFor="ipn"><Input id="ipn" disabled={!write || closed} value={f.pn ?? c.protocolName ?? ''} onChange={set('pn')} /></Field>
              <Field label={t.clinical.notes} htmlFor="ipo"><Input id="ipo" disabled={!write || closed} value={f.po ?? c.protocolNotes ?? ''} onChange={set('po')} /></Field>
              {write && !closed && (
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => patch({ protocolName: f.pn ?? c.protocolName, protocolNotes: f.po ?? c.protocolNotes })}>{t.common.save}</Button>
                  <Button onClick={() => patch({ protocolName: f.pn ?? c.protocolName, protocolNotes: f.po ?? c.protocolNotes, approveProtocol: true })}>{t.ivf.approve}</Button>
                </div>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title={t.ivf.meds} />
            {c.medications.length > 0 && (
              <Table>
                <thead><tr><Th>{t.clinical.drug}</Th><Th>{t.clinical.dose}</Th><Th>{t.ivf.time}</Th><Th>{t.ivf.start}</Th><Th>{t.ivf.end}</Th><Th /></tr></thead>
                <tbody>
                  {c.medications.map((m) => (
                    <tr key={m.id} className={m.active ? '' : 'opacity-50'}>
                      <Td dir="auto">{m.drugName}</Td><Td dir="auto">{m.dose}{m.route && ` · ${m.route}`}</Td><Td>{m.timeOfDay ?? '—'}</Td>
                      <Td className="tabular">{d(m.startDate)}</Td><Td className="tabular">{m.endDate ? d(m.endDate) : '—'}</Td>
                      <Td className="text-end">{write && m.active && <Button size="sm" variant="ghost" onClick={() => run(() => api(`/ivf/medications/${m.id}`, { method: 'PATCH', body: { active: false } }))}>{t.ivf.stop}</Button>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
            {write && !closed && (
              <form className="grid gap-2 border-t border-line p-4 sm:grid-cols-6" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/cycles/${c.id}/medications`, { method: 'POST', body: { drugName: f.md, dose: f.mdose, route: f.mroute || null, timeOfDay: f.mtime || null, startDate: f.mstart || todayIn(), endDate: f.mend || null } })); }}>
                <Input required dir="auto" placeholder={t.clinical.drug} aria-label={t.clinical.drug} value={f.md ?? ''} onChange={set('md')} className="sm:col-span-2" />
                <Input required dir="auto" placeholder={t.clinical.dose} aria-label={t.clinical.dose} value={f.mdose ?? ''} onChange={set('mdose')} />
                <Input dir="auto" placeholder={t.ivf.time} aria-label={t.ivf.time} value={f.mtime ?? ''} onChange={set('mtime')} />
                <Input type="date" dir="ltr" aria-label={t.ivf.start} value={f.mstart ?? todayIn()} onChange={set('mstart')} />
                <Button type="submit" variant="secondary"><Plus aria-hidden />{t.ivf.addMed}</Button>
              </form>
            )}
          </Panel>

          <Panel>
            <PanelHeader title={t.ivf.scans} />
            {c.scans.length > 0 && (
              <Table>
                <thead><tr><Th>{t.booking.date}</Th><Th>{t.ivf.cycleDay}</Th><Th>{t.ivf.endometrium}</Th><Th>{t.ivf.right}</Th><Th>{t.ivf.left}</Th><Th>E2</Th></tr></thead>
                <tbody>
                  {c.scans.map((sc) => (
                    <tr key={sc.id}><Td className="tabular">{d(sc.scanDate)}</Td><Td className="tabular">{sc.cycleDay ?? '—'}</Td><Td className="tabular">{sc.endometriumMm ?? '—'}</Td>
                      <Td className="tabular" dir="ltr">{sc.rightFollicles.join(', ') || '—'}</Td><Td className="tabular" dir="ltr">{sc.leftFollicles.join(', ') || '—'}</Td><Td className="tabular">{sc.e2 ?? '—'}</Td></tr>
                  ))}
                </tbody>
              </Table>
            )}
            {write && !closed && (
              <form className="grid gap-2 border-t border-line p-4 sm:grid-cols-6" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/cycles/${c.id}/scans`, { method: 'POST', body: { scanDate: f.sd || todayIn(), cycleDay: f.cd ? Number(f.cd) : null, endometriumMm: f.en ? Number(f.en) : null, rightFollicles: mm(f.rf ?? ''), leftFollicles: mm(f.lf ?? ''), e2: f.e2 || null } })); }}>
                <Input type="date" dir="ltr" aria-label={t.booking.date} value={f.sd ?? todayIn()} onChange={set('sd')} />
                <Input inputMode="numeric" dir="ltr" placeholder={t.ivf.cycleDay} aria-label={t.ivf.cycleDay} value={f.cd ?? ''} onChange={set('cd')} />
                <Input inputMode="decimal" dir="ltr" placeholder={t.ivf.endometrium} aria-label={t.ivf.endometrium} value={f.en ?? ''} onChange={set('en')} />
                <Input dir="ltr" placeholder="R: 12, 14, 16" aria-label={t.ivf.right} value={f.rf ?? ''} onChange={set('rf')} />
                <Input dir="ltr" placeholder="L: 11, 13" aria-label={t.ivf.left} value={f.lf ?? ''} onChange={set('lf')} />
                <Button type="submit" variant="secondary"><Plus aria-hidden />{t.ivf.addScan}</Button>
              </form>
            )}
          </Panel>

          <Panel>
            <PanelHeader title={t.ivf.trigger} />
            <form className="grid gap-3 p-4 sm:grid-cols-4 sm:items-end" onSubmit={(e) => { e.preventDefault(); void patch({ triggerAt: f.ta ? clinicLocalToIso(f.ta) : c.triggerAt, triggerDrug: f.tdrug ?? c.triggerDrug, triggerDose: f.tdose ?? c.triggerDose }); }}>
              <Field label={t.booking.slot} htmlFor="ita"><Input id="ita" type="datetime-local" dir="ltr" disabled={!write || closed} onChange={set('ta')} /></Field>
              <Field label={t.clinical.drug} htmlFor="itd"><Input id="itd" dir="auto" disabled={!write || closed} defaultValue={c.triggerDrug ?? ''} onChange={set('tdrug')} /></Field>
              <Field label={t.clinical.dose} htmlFor="itdo"><Input id="itdo" dir="auto" disabled={!write || closed} defaultValue={c.triggerDose ?? ''} onChange={set('tdose')} /></Field>
              {write && !closed && <Button type="submit" variant="secondary">{t.common.save}</Button>}
            </form>
            {c.triggerAt && <p className="px-4 pb-3 text-xs text-muted">{new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(c.triggerAt))}</p>}
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={t.ivf.retrieval} />
              {c.retrieval ? (
                <p className="p-4 text-sm">{d(c.retrieval.retrievedAt)} · {t.ivf.oocytes}: <b className="tabular">{c.retrieval.oocytesTotal}</b> (MII {c.retrieval.mii ?? '—'} · MI {c.retrieval.mi ?? '—'} · GV {c.retrieval.gv ?? '—'})</p>
              ) : lab && !closed ? (
                <form className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/cycles/${c.id}/retrieval`, { method: 'POST', body: { retrievedAt: clinicLocalToIso(f.ra || `${todayIn()}T09:00`), oocytesTotal: Number(f.ot), mii: f.mii ? Number(f.mii) : null, mi: f.mi ? Number(f.mi) : null, gv: f.gv ? Number(f.gv) : null, witnessedByUserId: f.witness } })); }}>
                  <Field label={t.booking.slot} htmlFor="ira"><Input id="ira" type="datetime-local" dir="ltr" value={f.ra ?? `${todayIn()}T09:00`} onChange={set('ra')} /></Field>
                  <Field label={t.ivf.oocytes} htmlFor="iot"><Input id="iot" required inputMode="numeric" dir="ltr" value={f.ot ?? ''} onChange={set('ot')} /></Field>
                  <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                    <Input inputMode="numeric" dir="ltr" placeholder="MII" aria-label="MII" value={f.mii ?? ''} onChange={set('mii')} />
                    <Input inputMode="numeric" dir="ltr" placeholder="MI" aria-label="MI" value={f.mi ?? ''} onChange={set('mi')} />
                    <Input inputMode="numeric" dir="ltr" placeholder="GV" aria-label="GV" value={f.gv ?? ''} onChange={set('gv')} />
                  </div>
                  <WitnessSelect id="irw" />
                  <div className="pt-6"><Button type="submit" variant="secondary">{t.common.save}</Button></div>
                </form>
              ) : <EmptyState title={t.common.empty} />}
            </Panel>

            <Panel>
              <PanelHeader title={t.ivf.embryos} />
              {c.embryos.length > 0 && (
                <ul className="divide-y divide-line">
                  {c.embryos.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                      <label className="flex items-center gap-2">
                        {write && ['DEVELOPING', 'FROZEN'].includes(e.status) && <input type="checkbox" className="accent-[var(--brand-primary)]" checked={picked.includes(e.id)} onChange={(ev) => setPicked(ev.target.checked ? [...picked, e.id] : picked.filter((x) => x !== e.id))} aria-label={e.label} />}
                        <b className="tabular">{e.label}</b> <span className="text-muted">D{e.day ?? '—'} · {e.grade ?? '—'}</span>
                      </label>
                      <Badge tone={e.status === 'TRANSFERRED' ? 'primary' : e.status === 'FROZEN' ? 'info' : e.status === 'DEVELOPING' ? 'neutral' : 'danger'}>{e.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
              {lab && !closed && (
                <form className="grid grid-cols-4 gap-2 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/cycles/${c.id}/embryos`, { method: 'POST', body: { label: f.el, day: f.eday ? Number(f.eday) : null, grade: f.eg || null, fertilizationMethod: c.treatmentType === 'IVF' ? 'IVF' : 'ICSI' } })); }}>
                  <Input required dir="ltr" placeholder={t.ivf.label} aria-label={t.ivf.label} value={f.el ?? ''} onChange={set('el')} />
                  <Input inputMode="numeric" dir="ltr" placeholder={t.ivf.day} aria-label={t.ivf.day} value={f.eday ?? ''} onChange={set('eday')} />
                  <Input dir="ltr" placeholder={t.ivf.grade} aria-label={t.ivf.grade} value={f.eg ?? ''} onChange={set('eg')} />
                  <Button type="submit" variant="secondary"><Plus aria-hidden />{t.ivf.addEmbryo}</Button>
                </form>
              )}
              {write && !closed && picked.length > 0 && (
                <form className="grid gap-3 border-t border-line p-4 sm:grid-cols-2 sm:items-end" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/cycles/${c.id}/transfers`, { method: 'POST', body: { transferAt: new Date().toISOString(), embryoIds: picked, witnessedByUserId: f.witness } })); }}>
                  <WitnessSelect id="itw" />
                  <Button type="submit">{t.ivf.transfer} ({picked.length})</Button>
                </form>
              )}
            </Panel>
          </div>

          <Panel>
            <PanelHeader title={t.ivf.cryo} />
            {c.cryo.length > 0 && (
              <Table>
                <thead><tr><Th>{t.booking.date}</Th><Th>{t.ivf.type}</Th><Th>{t.ivf.tank}</Th><Th>{t.ivf.straw}</Th><Th>{t.ivf.status}</Th></tr></thead>
                <tbody>{c.cryo.map((r) => <tr key={r.id}><Td className="tabular">{d(r.frozenAt)}</Td><Td>{r.specimen}</Td><Td dir="ltr">{r.tank}</Td><Td dir="ltr">{r.straw}</Td><Td><Badge>{r.status}</Badge></Td></tr>)}</tbody>
              </Table>
            )}
            {lab && !closed && (
              <form className="grid gap-2 border-t border-line p-4 sm:grid-cols-6 sm:items-end" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/cycles/${c.id}/cryo`, { method: 'POST', body: { specimen: f.csp || 'EMBRYO', embryoId: f.cemb || null, frozenAt: new Date().toISOString(), tank: f.ct, straw: f.cs, witnessedByUserId: f.witness } })); }}>
                <Select aria-label={t.ivf.type} value={f.csp ?? 'EMBRYO'} onChange={set('csp')}>{['EMBRYO', 'OOCYTE', 'SPERM'].map((x) => <option key={x}>{x}</option>)}</Select>
                <Select aria-label={t.ivf.embryos} value={f.cemb ?? ''} onChange={set('cemb')}><option value="">—</option>{c.embryos.filter((e) => e.status === 'DEVELOPING').map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</Select>
                <Input required dir="ltr" placeholder={t.ivf.tank} aria-label={t.ivf.tank} value={f.ct ?? ''} onChange={set('ct')} />
                <Input required dir="ltr" placeholder={t.ivf.straw} aria-label={t.ivf.straw} value={f.cs ?? ''} onChange={set('cs')} />
                <WitnessSelect id="icw" />
                <Button type="submit" variant="secondary">{t.common.save}</Button>
              </form>
            )}
          </Panel>

          <Panel>
            <PanelHeader title={t.ivf.betaHcg} />
            <form className="grid gap-3 p-4 sm:grid-cols-4 sm:items-end" onSubmit={(e) => { e.preventDefault(); void patch({ betaHcgDate: f.bd ?? c.betaHcgDate?.slice(0, 10) ?? null, betaHcgValue: f.bv ?? c.betaHcgValue }); }}>
              <Field label={t.booking.date} htmlFor="ibd"><Input id="ibd" type="date" dir="ltr" disabled={!write || closed} defaultValue={c.betaHcgDate?.slice(0, 10) ?? ''} onChange={set('bd')} /></Field>
              <Field label={t.clinical.value} htmlFor="ibv"><Input id="ibv" dir="ltr" disabled={!write || closed} defaultValue={c.betaHcgValue ?? ''} onChange={set('bv')} /></Field>
              {write && !closed && <Button type="submit" variant="secondary">{t.common.save}</Button>}
            </form>
            {write && !closed && (
              <form className="flex flex-wrap items-end gap-2 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/ivf/cycles/${c.id}/close`, { method: 'POST', body: { status: f.cst || 'COMPLETED', outcome: f.cout } })); }}>
                <Select aria-label={t.ivf.status} className="w-40" value={f.cst ?? 'COMPLETED'} onChange={set('cst')}><option value="COMPLETED">COMPLETED</option><option value="CANCELLED">CANCELLED</option></Select>
                <Input required className="w-72" placeholder={t.preg.outcome} aria-label={t.preg.outcome} value={f.cout ?? ''} onChange={set('cout')} />
                <Button type="submit" variant="danger">{t.ivf.close}</Button>
              </form>
            )}
          </Panel>
          <p className="text-xs text-muted">{t.ivf.labNote}</p>
        </>
      )}
    </div>
  );
}
