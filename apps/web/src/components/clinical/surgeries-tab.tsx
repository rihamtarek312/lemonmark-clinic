'use client';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Field, Input, Panel, Select, Skeleton } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtMoney } from '@/lib/utils';
import { useAction } from '@/components/finance/common';

export interface Surgery {
  id: string; procedure: string; facility: string | null; scheduledAt: string | null; status: 'PLANNED' | 'SCHEDULED' | 'DONE' | 'CANCELLED';
  anesthesia: string | null; indication: string | null; preOpNotes: string | null; operativeNotes: string | null; postOpNotes: string | null;
  complications: string | null; dischargedAt: string | null; priceEgp: string | null; cancelReason: string | null;
}

const L = {
  ar: {
    tab: 'العمليات', add: 'عملية جديدة', procedure: 'العملية', facility: 'المستشفى / المكان', date: 'الموعد', anesthesia: 'التخدير', indication: 'سبب العملية',
    pre: 'ملاحظات قبل العملية', op: 'تقرير العملية', post: 'ملاحظات بعد العملية', complications: 'مضاعفات', discharged: 'تاريخ الخروج', price: 'التكلفة', status: 'الحالة',
    cancelReason: 'سبب الإلغاء', save: 'حفظ', none: 'لا توجد عمليات مسجلة', notScheduled: 'لم يحدد موعد',
    s_PLANNED: 'مقترحة', s_SCHEDULED: 'محدد موعدها', s_DONE: 'تمت', s_CANCELLED: 'ملغاة',
    a_GENERAL: 'كلي', a_SPINAL: 'نصفي (شوكي)', a_EPIDURAL: 'فوق الجافية', a_LOCAL: 'موضعي', a_SEDATION: 'مهدئ', a_NONE: 'بدون',
    OPERATIVE_NOTES_REQUIRED: 'اكتبي تقرير العملية قبل تحديدها "تمت".', REASON_REQUIRED: 'اكتبي سبب الإلغاء.',
  },
  en: {
    tab: 'Surgeries', add: 'New surgery', procedure: 'Procedure', facility: 'Hospital / facility', date: 'Date & time', anesthesia: 'Anesthesia', indication: 'Indication',
    pre: 'Pre-op notes', op: 'Operative report', post: 'Post-op notes', complications: 'Complications', discharged: 'Discharged', price: 'Cost', status: 'Status',
    cancelReason: 'Cancellation reason', save: 'Save', none: 'No surgeries recorded', notScheduled: 'Not scheduled',
    s_PLANNED: 'Planned', s_SCHEDULED: 'Scheduled', s_DONE: 'Done', s_CANCELLED: 'Cancelled',
    a_GENERAL: 'General', a_SPINAL: 'Spinal', a_EPIDURAL: 'Epidural', a_LOCAL: 'Local', a_SEDATION: 'Sedation', a_NONE: 'None',
    OPERATIVE_NOTES_REQUIRED: 'Write the operative report before marking it done.', REASON_REQUIRED: 'Enter a cancellation reason.',
  },
};
export const useSurgeryLabels = () => L[useI18n().locale];
const k = (l: typeof L.ar, key: string) => (l as Record<string, string>)[key] ?? key;
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
export const statusTone = (s: string) => (s === 'DONE' ? 'primary' : s === 'CANCELLED' ? 'neutral' : s === 'SCHEDULED' ? 'info' : 'warning');

export function SurgeriesTab({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const { locale } = useI18n();
  const l = useSurgeryLabels();
  const { api } = useSession();
  const list = useAsync(() => api<Surgery[]>(`/surgeries/patients/${patientId}`), [patientId]);
  const [edit, setEdit] = useState<Surgery | 'new' | null>(null);
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  return (
    <div className="space-y-3">
      {canWrite && <Button onClick={() => setEdit('new')}><Plus aria-hidden />{l.add}</Button>}
      {!list.data ? <Skeleton className="h-32" /> : !list.data.length ? <Panel><EmptyState title={l.none} /></Panel> : list.data.map((s) => (
        <Panel key={s.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-medium">{s.procedure}</p>
              <p className="text-sm text-muted">{s.scheduledAt ? fmt(s.scheduledAt) : l.notScheduled}{s.facility ? ` · ${s.facility}` : ''}{s.anesthesia ? ` · ${l.anesthesia}: ${k(l, `a_${s.anesthesia}`)}` : ''}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={statusTone(s.status)}>{k(l, `s_${s.status}`)}</Badge>
              {canWrite && <Button size="sm" variant="ghost" aria-label="edit" onClick={() => setEdit(s)}><Pencil aria-hidden /></Button>}
            </div>
          </div>
          <dl className="mt-3 grid gap-2 text-sm md:grid-cols-2">
            {([['indication', l.indication], ['preOpNotes', l.pre], ['operativeNotes', l.op], ['postOpNotes', l.post], ['complications', l.complications], ['cancelReason', l.cancelReason]] as const).map(([f, label]) => s[f] ? (
              <div key={f}><dt className="text-xs text-muted">{label}</dt><dd className="whitespace-pre-wrap">{s[f]}</dd></div>
            ) : null)}
            {s.priceEgp && <div><dt className="text-xs text-muted">{l.price}</dt><dd className="tabular">{fmtMoney(s.priceEgp, locale)}</dd></div>}
            {s.dischargedAt && <div><dt className="text-xs text-muted">{l.discharged}</dt><dd>{fmt(s.dischargedAt)}</dd></div>}
          </dl>
        </Panel>
      ))}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        {edit && <DialogContent side title={edit === 'new' ? l.add : edit.procedure}><SurgeryForm patientId={patientId} initial={edit === 'new' ? undefined : edit} onDone={() => { setEdit(null); void list.reload(); }} /></DialogContent>}
      </Dialog>
    </div>
  );
}

function SurgeryForm({ patientId, initial, onDone }: { patientId: string; initial?: Surgery; onDone: () => void }) {
  const l = useSurgeryLabels();
  const { locale } = useI18n();
  const { api } = useSession();
  const a = useAction();
  const [f, setF] = useState({
    procedure: initial?.procedure ?? '', facility: initial?.facility ?? '', scheduledAt: toLocalInput(initial?.scheduledAt ?? null), anesthesia: initial?.anesthesia ?? '',
    indication: initial?.indication ?? '', preOpNotes: initial?.preOpNotes ?? '', operativeNotes: initial?.operativeNotes ?? '', postOpNotes: initial?.postOpNotes ?? '',
    complications: initial?.complications ?? '', dischargedAt: toLocalInput(initial?.dischargedAt ?? null), priceEgp: initial?.priceEgp ?? '', status: initial?.status ?? '', cancelReason: initial?.cancelReason ?? '',
  });
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const area = (key: keyof typeof f, label: string) => (
    <Field label={label} htmlFor={`s-${key}`}>
      <textarea id={`s-${key}`} rows={3} className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm" value={f[key]} onChange={set(key)} />
    </Field>
  );
  const body = () => {
    const nul = (v: string) => (v.trim() ? v.trim() : null);
    const b: Record<string, unknown> = {
      procedure: f.procedure.trim(), facility: nul(f.facility), scheduledAt: f.scheduledAt ? new Date(f.scheduledAt).toISOString() : null,
      anesthesia: f.anesthesia || null, indication: nul(f.indication), preOpNotes: nul(f.preOpNotes), priceEgp: f.priceEgp ? Number(f.priceEgp) : null,
    };
    if (initial) Object.assign(b, {
      operativeNotes: nul(f.operativeNotes), postOpNotes: nul(f.postOpNotes), complications: nul(f.complications),
      dischargedAt: f.dischargedAt ? new Date(f.dischargedAt).toISOString() : null, cancelReason: nul(f.cancelReason), ...(f.status && f.status !== initial.status ? { status: f.status } : {}),
    });
    return b;
  };
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      if (await a.run(() => api(initial ? `/surgeries/${initial.id}` : `/surgeries/patients/${patientId}`, { method: initial ? 'PATCH' : 'POST', body: body() }))) onDone();
    }}>
      <Field label={l.procedure} htmlFor="s-proc"><Input id="s-proc" required minLength={2} value={f.procedure} onChange={set('procedure')} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={l.facility} htmlFor="s-fac"><Input id="s-fac" value={f.facility} onChange={set('facility')} /></Field>
        <Field label={l.date} htmlFor="s-date"><Input id="s-date" type="datetime-local" dir="ltr" value={f.scheduledAt} onChange={set('scheduledAt')} /></Field>
        <Field label={l.anesthesia} htmlFor="s-an">
          <Select id="s-an" value={f.anesthesia} onChange={set('anesthesia')}>
            <option value="">—</option>
            {['GENERAL', 'SPINAL', 'EPIDURAL', 'LOCAL', 'SEDATION', 'NONE'].map((x) => <option key={x} value={x}>{k(l, `a_${x}`)}</option>)}
          </Select>
        </Field>
        <Field label={l.price} htmlFor="s-price"><Input id="s-price" type="number" min={0} step="0.01" dir="ltr" value={f.priceEgp} onChange={set('priceEgp')} /></Field>
      </div>
      {area('indication', l.indication)}
      {area('preOpNotes', l.pre)}
      {initial && (
        <>
          <Field label={l.status} htmlFor="s-status">
            <Select id="s-status" value={f.status} onChange={set('status')}>
              {['PLANNED', 'SCHEDULED', 'DONE', 'CANCELLED'].map((x) => <option key={x} value={x}>{k(l, `s_${x}`)}</option>)}
            </Select>
          </Field>
          {area('operativeNotes', l.op)}
          {area('postOpNotes', l.post)}
          {area('complications', l.complications)}
          <Field label={l.discharged} htmlFor="s-dis"><Input id="s-dis" type="datetime-local" dir="ltr" value={f.dischargedAt} onChange={set('dischargedAt')} /></Field>
          {f.status === 'CANCELLED' && <Field label={l.cancelReason} htmlFor="s-cr"><Input id="s-cr" required value={f.cancelReason} onChange={set('cancelReason')} /></Field>}
        </>
      )}
      {a.error && <p role="alert" className="text-sm text-danger">{(l as Record<string, string>)[a.error] ?? a.error}</p>}
      <Button type="submit" className="w-full" loading={a.busy}>{l.save}</Button>
      <p className="text-xs text-muted">{locale === 'ar' ? 'كل تعديل بيتسجل في سجل النشاط.' : 'Every change is recorded in the activity log.'}</p>
    </form>
  );
}
