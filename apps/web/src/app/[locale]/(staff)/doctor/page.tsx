'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, Stethoscope } from 'lucide-react';
import { PERMISSIONS as P, type BilingualText, type StaffQueueView } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { NowServing } from '@/components/staff/queue-board';
import { LiveDot, StatusBadge } from '@/components/staff/status';
import { Badge, Button, EmptyState, ErrorNote, Panel, PanelHeader, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useStaffQueue } from '@/lib/queue-socket';
import { ApiError } from '@/lib/api';
import { ageOf, fmtDate, fmtTime, pick, todayIn } from '@/lib/utils';

interface Item {
  appointmentId: string | null;
  startAt: string;
  patient: { id: string; fullName: string; mrn: string; dateOfBirth: string | null };
  service: BilingualText;
  status: string;
  ticket: { label: string; state: string } | null;
  encounter: { id: string; status: 'DRAFT' | 'FINALIZED' | 'AMENDED' } | null;
}

export default function DoctorWorklist() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { api, can, catalog } = useSession();
  const date = todayIn();
  const list = useAsync(() => api<{ doctorId: string | null; items: Item[] }>('/clinical/worklist', { query: { date } }), [date]);
  const doctorId = list.data?.doctorId ?? null;
  const canQueue = can(P.QUEUE_READ);
  const q0 = useAsync(() => (doctorId && canQueue ? api<StaffQueueView>(`/queue/doctors/${doctorId}`) : Promise.resolve(null)), [doctorId, canQueue]);
  const { view, status } = useStaffQueue(catalog?.tenant.id ?? '', canQueue ? doctorId : null, date, q0.data);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const start = async (it: Item) => {
    if (it.encounter) return router.push(`/${locale}/doctor/visits/${it.encounter.id}`);
    setBusy(it.patient.id);
    setErr(null);
    try {
      const e = await api<{ id: string }>('/clinical/encounters', { method: 'POST', body: { patientId: it.patient.id, appointmentId: it.appointmentId ?? undefined, doctorId: doctorId ?? undefined } });
      router.push(`/${locale}/doctor/visits/${e.id}`);
    } catch (e) {
      setErr(e instanceof ApiError && e.code === 'DOCTOR_REQUIRED' ? t.clinical.noDoctorLink : t.common.error);
      setBusy(null);
    }
  };

  const items = (list.data?.items ?? []).sort((a, b) => (a.ticket && !b.ticket ? -1 : !a.ticket && b.ticket ? 1 : a.startAt.localeCompare(b.startAt)));

  return (
    <>
      <PageHeader title={t.clinical.worklist} sub={<span className="inline-flex items-center gap-3">{fmtDate(date, locale)} {canQueue && <LiveDot status={status} />}</span>} />
      {err && <div className="mb-4"><ErrorNote message={err} /></div>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel>
          <PanelHeader title={t.clinical.worklist} />
          {list.loading && !list.data ? <div className="space-y-2 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10" />)}</div> : !items.length ? <EmptyState title={t.common.empty} /> : (
            <Table>
              <thead><tr><Th className="w-20">{t.booking.slot}</Th><Th>{t.patient.name}</Th><Th className="hidden md:table-cell">{t.booking.service}</Th><Th>{t.platform.status}</Th><Th /></tr></thead>
              <tbody>
                {items.map((it) => {
                  const age = ageOf(it.patient.dateOfBirth);
                  return (
                    <tr key={`${it.patient.id}-${it.appointmentId}`} className="hover:bg-canvas/60">
                      <Td className="tabular">{fmtTime(it.startAt, locale)}{it.ticket && <p className="text-xs font-semibold text-primary">#{it.ticket.label}</p>}</Td>
                      <Td>
                        <p className="font-medium" dir="auto">{it.patient.fullName}</p>
                        <p className="text-xs text-muted"><span dir="ltr">{it.patient.mrn}</span>{age !== null && ` · ${age} ${t.clinical.years}`}</p>
                      </Td>
                      <Td className="hidden text-muted md:table-cell">{pick(it.service, locale)}</Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          <StatusBadge status={it.ticket?.state ?? it.status} />
                          {it.encounter && <Badge tone={it.encounter.status === 'DRAFT' ? 'warning' : 'primary'}>{it.encounter.status === 'DRAFT' ? t.clinical.draft : t.clinical.finalized}</Badge>}
                        </div>
                      </Td>
                      <Td>
                        <div className="flex justify-end gap-1">
                          <Link href={`/${locale}/doctor/patients/${it.patient.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted hover:bg-soft"><FileText className="size-4" aria-hidden />{t.clinical.openChart}</Link>
                          {can(P.CLINICAL_WRITE) && (
                            <Button size="sm" variant={it.encounter ? 'secondary' : 'primary'} loading={busy === it.patient.id} onClick={() => start(it)}>
                              <Stethoscope aria-hidden />{it.encounter ? (it.encounter.status === 'DRAFT' ? t.clinical.continueVisit : t.clinical.viewVisit) : t.clinical.startVisit}
                            </Button>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Panel>
        {canQueue && doctorId && view && <div><NowServing view={view} doctorId={doctorId} compact /></div>}
      </div>
      <p className="mt-6 text-xs text-muted">{t.clinical.safety}</p>
    </>
  );
}
