'use client';
import { useState } from 'react';
import { CalendarOff, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { DoctorForm, HoursEditor, useSubmit } from '@/components/admin/forms';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, Panel, Select, Skeleton } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession, type Catalog } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { clinicLocalToIso, pick } from '@/lib/utils';

type Doctor = Catalog['doctors'][number];
interface Ex { id: string; type: 'VACATION' | 'BREAK' | 'CLOSED'; startsAt: string; endsAt: string; reason: string | null }


function Exceptions({ doctor }: { doctor: Doctor }) {
  const { t, locale } = useI18n();
  const { api } = useSession();
  const list = useAsync(() => api<Ex[]>(`/clinic/doctors/${doctor.id}/exceptions`), [doctor.id]);
  const s = useSubmit();
  const [f, setF] = useState({ type: 'VACATION', startsAt: '', endsAt: '', reason: '' });
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  return (
    <div className="space-y-5">
      {list.data?.length ? (
        <ul className="divide-y divide-line rounded-md border border-line">
          {list.data.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div>
                <Badge tone="warning">{t.admin[e.type]}</Badge>
                <p className="mt-1 text-sm">{fmt(e.startsAt)} → {fmt(e.endsAt)}</p>
                {e.reason && <p className="text-xs text-muted">{e.reason}</p>}
              </div>
              <Button size="icon" variant="ghost" aria-label={t.common.cancel} onClick={async () => { await s.run(() => api(`/clinic/doctors/${doctor.id}/exceptions/${e.id}`, { method: 'DELETE' })); void list.reload(); }}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">{t.common.empty}</p>}
      <form
        className="space-y-3 rounded-md border border-line p-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await s.run(() => api(`/clinic/doctors/${doctor.id}/exceptions`, { method: 'POST', body: { type: f.type, startsAt: clinicLocalToIso(f.startsAt), endsAt: clinicLocalToIso(f.endsAt), reason: f.reason || undefined } }))) {
            setF({ type: 'VACATION', startsAt: '', endsAt: '', reason: '' });
            void list.reload();
          }
        }}
      >
        <p className="text-sm font-medium">{t.admin.addException}</p>
        <Field label={t.admin.type} htmlFor="ext"><Select id="ext" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{(['VACATION', 'BREAK', 'CLOSED'] as const).map((k) => <option key={k} value={k}>{t.admin[k]}</option>)}</Select></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.admin.from} htmlFor="exs"><Input id="exs" type="datetime-local" required dir="ltr" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
          <Field label={t.admin.to} htmlFor="exe"><Input id="exe" type="datetime-local" required dir="ltr" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        </div>
        <Field label={t.admin.reason} htmlFor="exr"><Input id="exr" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        {s.error && <ErrorNote message={s.error} />}
        <Button type="submit" variant="secondary" loading={s.busy}><Plus aria-hidden />{t.admin.add}</Button>
      </form>
    </div>
  );
}

export default function DoctorsPage() {
  const { t, locale } = useI18n();
  const { catalog } = useSession();
  const [panel, setPanel] = useState<{ kind: 'edit' | 'hours' | 'off' | 'new'; doctor?: Doctor } | null>(null);
  const [branchId, setBranchId] = useState('');
  const b = branchId || catalog?.branches[0]?.id || '';
  const doctor = panel?.doctor ? catalog?.doctors.find((d) => d.id === panel.doctor!.id) : undefined;

  return (
    <>
      <PageHeader title={t.admin.doctors} actions={<Button onClick={() => setPanel({ kind: 'new' })}><Plus aria-hidden />{t.admin.add}</Button>} />
      {!catalog ? <Skeleton className="h-40" /> : !catalog.doctors.length ? <Panel><EmptyState title={t.common.empty} /></Panel> : (
        <div className="grid gap-4 md:grid-cols-2">
          {catalog.doctors.map((d) => (
            <Panel key={d.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{pick(d.name, locale)}</p>
                  <p className="text-xs text-muted">{pick(d.title, locale)}</p>
                </div>
                <Badge tone={d.isBookable ? 'primary' : 'neutral'}>{d.isBookable ? t.admin.bookable : t.admin.inactive}</Badge>
              </div>
              <p className="mt-3 text-xs text-muted">{d.serviceIds.map((id) => pick(catalog.services.find((s) => s.id === id)?.name, locale)).join(' · ') || '—'}</p>
              <div className="mt-4 flex flex-wrap gap-1">
                <Button size="sm" variant="secondary" onClick={() => setPanel({ kind: 'edit', doctor: d })}><Pencil aria-hidden />{t.admin.edit}</Button>
                <Button size="sm" variant="secondary" onClick={() => setPanel({ kind: 'hours', doctor: d })}><Clock aria-hidden />{t.admin.hours}</Button>
                <Button size="sm" variant="secondary" onClick={() => setPanel({ kind: 'off', doctor: d })}><CalendarOff aria-hidden />{t.admin.exceptions}</Button>
              </div>
            </Panel>
          ))}
        </div>
      )}
      <Dialog open={!!panel} onOpenChange={(o) => !o && setPanel(null)}>
        {panel && (
          <DialogContent side className="max-w-xl" title={panel.kind === 'new' ? t.admin.add : `${pick(doctor?.name, locale)} — ${panel.kind === 'hours' ? t.admin.hours : panel.kind === 'off' ? t.admin.exceptions : t.admin.edit}`}>
            {panel.kind === 'new' && <DoctorForm onDone={() => setPanel(null)} />}
            {panel.kind === 'edit' && doctor && <DoctorForm initial={doctor} onDone={() => setPanel(null)} />}
            {panel.kind === 'hours' && doctor && (
              <div className="space-y-4">
                {(catalog?.branches.length ?? 0) > 1 && (
                  <Select aria-label={t.booking.branch} value={b} onChange={(e) => setBranchId(e.target.value)}>
                    {catalog?.branches.map((x) => <option key={x.id} value={x.id}>{pick(x.name, locale)}</option>)}
                  </Select>
                )}
                <HoursEditor key={`${doctor.id}-${b}`} doctor={doctor} branchId={b} />
              </div>
            )}
            {panel.kind === 'off' && doctor && <Exceptions doctor={doctor} />}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
