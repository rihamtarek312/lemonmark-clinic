'use client';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/staff/shell';
import { Badge, EmptyState, Field, Input, Panel, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { pick, todayIn, addDays } from '@/lib/utils';
import { PERMISSIONS as P } from '@lm/shared';
import { statusTone, useSurgeryLabels } from '@/components/clinical/surgeries-tab';

interface Row { id: string; procedure: string; facility: string | null; scheduledAt: string | null; status: string; anesthesia: string | null; doctorId: string; patient: { id: string; fullName: string; mrn: string; phone: string } }

/** Operating list: date, patient, procedure and place only — clinical notes stay in the chart. */
export default function SurgeriesPage() {
  const { locale } = useI18n();
  const l = useSurgeryLabels();
  const { api, catalog, can } = useSession();
  const [from, setFrom] = useState(todayIn());
  const [to, setTo] = useState(addDays(todayIn(), 30));
  const list = useAsync(() => api<Row[]>('/surgeries/schedule', { query: { from, to } }), [from, to]);
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  const L = (key: string) => (l as Record<string, string>)[key] ?? key;
  return (
    <>
      <PageHeader title={locale === 'ar' ? 'جدول العمليات' : 'Operating list'} sub={locale === 'ar' ? 'العمليات بتتسجل من ملف المريضة في بوابة الطبيب.' : 'Surgeries are added from the patient chart in the doctor portal.'} />
      <Panel className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <Field label={locale === 'ar' ? 'من' : 'From'} htmlFor="f"><Input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={locale === 'ar' ? 'إلى' : 'To'} htmlFor="t"><Input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </Panel>
      <Panel>
        {!list.data ? <Skeleton className="m-4 h-40" /> : !list.data.length ? <EmptyState title={l.none} /> : (
          <Table>
            <thead><tr><Th>{l.date}</Th><Th>{locale === 'ar' ? 'المريضة' : 'Patient'}</Th><Th>{l.procedure}</Th><Th>{l.facility}</Th><Th className="hidden md:table-cell">{locale === 'ar' ? 'الطبيب' : 'Doctor'}</Th><Th>{l.status}</Th></tr></thead>
            <tbody>
              {list.data.map((s) => (
                <tr key={s.id}>
                  <Td className="tabular whitespace-nowrap">{s.scheduledAt ? fmt(s.scheduledAt) : <span className="text-muted">{l.notScheduled}</span>}</Td>
                  <Td>
                    {can(P.CLINICAL_READ) ? <Link className="text-primary hover:underline" href={`/${locale}/doctor/patients/${s.patient.id}`}>{s.patient.fullName}</Link> : s.patient.fullName}
                    <span className="block text-xs text-muted" dir="ltr">{s.patient.phone}</span>
                  </Td>
                  <Td>{s.procedure}{s.anesthesia ? <span className="block text-xs text-muted">{l.anesthesia}: {L(`a_${s.anesthesia}`)}</span> : null}</Td>
                  <Td className="text-muted">{s.facility ?? '—'}</Td>
                  <Td className="hidden text-muted md:table-cell">{pick(catalog?.doctors.find((d) => d.id === s.doctorId)?.name, locale)}</Td>
                  <Td><Badge tone={statusTone(s.status)}>{L(`s_${s.status}`)}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </>
  );
}
