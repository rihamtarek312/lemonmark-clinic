'use client';
import { useEffect, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import { PERMISSIONS as P } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { PatientPicker, type PatientLite } from '@/components/staff/patient-picker';
import { Button, EmptyState, Input, Panel, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtDate } from '@/lib/utils';
import { ApiError } from '@/lib/api';
import { MaritalFields, maritalBody, useMaritalLabels, type MaritalStatus, type MaritalValue } from '@/components/patients/marital';
import { ErrorNote, Field } from '@/components/ui/primitives';

type Row = PatientLite & { dateOfBirth: string | null; createdAt: string; emergencyContact: string | null; maritalStatus: MaritalStatus | null; husbandName: string | null; marriageDate: string | null };

export default function PatientsPage() {
  const { t, locale } = useI18n();
  const { api, can } = useSession();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const ml = useMaritalLabels();
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const list = useAsync(() => api<Row[]>('/patients', { query: { q: debounced || undefined } }), [debounced]);

  return (
    <>
      <PageHeader
        title={t.nav.patients}
        sub={locale === 'ar' ? 'بيانات التعريف فقط — السجل الطبي متاح للفريق الطبي.' : 'Identification only — medical records are limited to clinical staff.'}
        actions={can(P.PATIENT_REGISTER) && <Button onClick={() => setOpen(true)}><UserPlus aria-hidden />{t.patient.register}</Button>}
      />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
        <Input className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={locale === 'ar' ? 'الاسم أو الموبايل أو رقم الملف' : 'Name, mobile or file no.'} aria-label={t.common.search} />
      </div>
      <Panel>
        {list.loading && !list.data ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : !list.data?.length ? (
          <EmptyState title={t.common.empty} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t.patient.mrn}</Th>
                <Th>{t.patient.name}</Th>
                <Th>{t.patient.phone}</Th>
                <Th className="hidden md:table-cell">{t.booking.dob}</Th>
                <Th className="hidden lg:table-cell">{ml.status}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((p) => (
                <tr key={p.id} className="hover:bg-canvas/60">
                  <Td className="tabular text-muted" dir="ltr">{p.mrn}</Td>
                  <Td className="font-medium">{p.fullName}</Td>
                  <Td className="tabular" dir="ltr">{p.phone}</Td>
                  <Td className="hidden text-muted md:table-cell">{p.dateOfBirth ? fmtDate(p.dateOfBirth.slice(0, 10), locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</Td>
                  <Td className="hidden text-muted lg:table-cell">{p.maritalStatus ? ml[p.maritalStatus] : '—'}{p.husbandName ? ` · ${p.husbandName}` : ''}</Td>
                  <Td className="text-end">{can(P.PATIENT_REGISTER) && <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>{locale === 'ar' ? 'تعديل' : 'Edit'}</Button>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent side title={t.patient.register}>
          <PatientPicker value={null} onChange={() => { setOpen(false); void list.reload(); }} />
        </DialogContent>
      </Dialog>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <DialogContent side title={editing.fullName}><EditPatient p={editing} onDone={() => { setEditing(null); void list.reload(); }} /></DialogContent>}
      </Dialog>
    </>
  );
}

function EditPatient({ p, onDone }: { p: Row; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { api } = useSession();
  const [f, setF] = useState({ fullName: p.fullName, phone: p.phone, dateOfBirth: p.dateOfBirth?.slice(0, 10) ?? '', emergencyContact: p.emergencyContact ?? '' });
  const [m, setM] = useState<MaritalValue>({ maritalStatus: p.maritalStatus ?? '', husbandName: p.husbandName ?? '', marriageDate: p.marriageDate?.slice(0, 10) ?? '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setErr(null);
      try {
        await api(`/patients/${p.id}`, { method: 'PATCH', body: { fullName: f.fullName, phone: f.phone, dateOfBirth: f.dateOfBirth || null, emergencyContact: f.emergencyContact || null, ...maritalBody(m) } });
        onDone();
      } catch (e) {
        setErr(e instanceof ApiError && e.code === 'VALIDATION_FAILED' ? (locale === 'ar' ? 'تأكدي من البيانات ورقم الموبايل' : 'Check the details and mobile number') : t.common.error);
      } finally {
        setBusy(false);
      }
    }}>
      <Field label={t.patient.name} htmlFor="ename"><Input id="ename" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
      <Field label={t.patient.phone} htmlFor="ephone"><Input id="ephone" required dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label={t.booking.dob} htmlFor="edob"><Input id="edob" type="date" dir="ltr" value={f.dateOfBirth} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} /></Field>
      <Field label={locale === 'ar' ? 'رقم للطوارئ' : 'Emergency contact'} htmlFor="eemg"><Input id="eemg" value={f.emergencyContact} onChange={(e) => setF({ ...f, emergencyContact: e.target.value })} /></Field>
      <MaritalFields value={m} onChange={setM} idPrefix="ep" />
      {err && <ErrorNote message={err} />}
      <Button type="submit" className="w-full" loading={busy}>{t.common.save}</Button>
    </form>
  );
}
