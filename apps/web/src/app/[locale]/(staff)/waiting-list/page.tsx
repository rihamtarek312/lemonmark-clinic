'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/staff/shell';
import { EmptyState, ErrorNote, Input, Panel, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtDate, pick, todayIn } from '@/lib/utils';

interface Entry {
  id: string;
  desiredDate: string;
  doctorId: string;
  serviceId: string;
  createdAt: string;
  patient: { id: string; fullName: string; phone: string; mrn: string };
}

export default function WaitingListPage() {
  const { t, locale } = useI18n();
  const { api, catalog } = useSession();
  const [date, setDate] = useState(todayIn());
  const list = useAsync(() => api<Entry[]>('/appointments/waiting-list', { query: { date } }), [date]);
  const svc = (id: string) => catalog?.services.find((s) => s.id === id);
  const doc = (id: string) => catalog?.doctors.find((d) => d.id === id);

  return (
    <>
      <PageHeader title={t.nav.waitingList} sub={fmtDate(date, locale)} actions={<Input type="date" dir="ltr" className="w-44" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t.booking.date} />} />
      <Panel>
        {list.loading && !list.data ? (
          <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
        ) : list.error ? (
          <div className="p-4"><ErrorNote message={t.common.error} onRetry={list.reload} retryLabel={t.common.retry} /></div>
        ) : !list.data?.length ? (
          <EmptyState title={t.common.empty} hint={locale === 'ar' ? 'يمكن للمريضات الانضمام لقائمة الانتظار من التطبيق عند امتلاء اليوم.' : 'Patients can join the waiting list from the app when a day is full.'} />
        ) : (
          <Table>
            <thead><tr><Th>{t.patient.name}</Th><Th>{t.patient.phone}</Th><Th>{t.booking.doctor}</Th><Th>{t.booking.service}</Th></tr></thead>
            <tbody>
              {list.data.map((e) => (
                <tr key={e.id}>
                  <Td className="font-medium">{e.patient.fullName}</Td>
                  <Td className="tabular" dir="ltr">{e.patient.phone}</Td>
                  <Td className="text-muted">{pick(doc(e.doctorId)?.name, locale)}</Td>
                  <Td className="text-muted">{pick(svc(e.serviceId)?.name, locale)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </>
  );
}
