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

type Row = PatientLite & { dateOfBirth: string | null; createdAt: string };

export default function PatientsPage() {
  const { t, locale } = useI18n();
  const { api, can } = useSession();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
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
              </tr>
            </thead>
            <tbody>
              {list.data.map((p) => (
                <tr key={p.id} className="hover:bg-canvas/60">
                  <Td className="tabular text-muted" dir="ltr">{p.mrn}</Td>
                  <Td className="font-medium">{p.fullName}</Td>
                  <Td className="tabular" dir="ltr">{p.phone}</Td>
                  <Td className="hidden text-muted md:table-cell">{p.dateOfBirth ? fmtDate(p.dateOfBirth.slice(0, 10), locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</Td>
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
    </>
  );
}
