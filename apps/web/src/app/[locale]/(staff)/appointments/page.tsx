'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, ChevronLeft, ChevronRight, XCircle, CalendarClock } from 'lucide-react';
import { PERMISSIONS as P, type AppointmentView, type Slot } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { DoctorSelect, useDoctorChoice } from '@/components/staff/doctor';
import { StatusBadge } from '@/components/staff/status';
import { SlotGrid } from '@/components/booking/slot-grid';
import { Badge, Button, buttonVariants, EmptyState, ErrorNote, Input, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { errorMessage, useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { ApiError } from '@/lib/api';
import { addDays, fmtDate, fmtTime, pick, todayIn } from '@/lib/utils';

type StatusFilter = 'active' | 'CANCELLED' | 'NO_SHOW' | 'all';

function Reschedule({ appt, onDone }: { appt: AppointmentView; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { api } = useSession();
  const [date, setDate] = useState(appt.serviceDate);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const slots = useAsync(
    () => api<{ slots: Slot[] }>('/appointments/slots', { query: { branchId: appt.branch.id, doctorId: appt.doctor.id, serviceId: appt.service.id, date } }).then((r) => r.slots),
    [date],
  );
  return (
    <div className="space-y-4">
      <Input type="date" dir="ltr" value={date} min={todayIn()} onChange={(e) => { setDate(e.target.value); setSlot(null); }} aria-label={t.booking.date} />
      <SlotGrid slots={slots.data} loading={slots.loading} error={!!slots.error} value={slot?.startAt ?? null} onChange={setSlot} onRetry={slots.reload} />
      {err && <ErrorNote message={err} />}
      <Button
        className="w-full"
        disabled={!slot}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await api(`/appointments/${appt.id}/reschedule`, { method: 'POST', body: { startAt: slot!.startAt } });
            onDone();
          } catch (e) {
            setErr(e instanceof ApiError ? errorMessage(e.code, t) : t.common.error);
            void slots.reload();
          } finally {
            setBusy(false);
          }
        }}
      >
        {t.booking.reschedule} {slot && `· ${fmtTime(slot.startAt, locale)}`}
      </Button>
    </div>
  );
}

export default function AppointmentsPage() {
  const { t, locale } = useI18n();
  const { api, can } = useSession();
  const { doctorId, setDoctorId } = useDoctorChoice();
  const [date, setDate] = useState(todayIn());
  const [status, setStatus] = useState<StatusFilter>('active');
  const [resched, setResched] = useState<AppointmentView | null>(null);
  const [cancelling, setCancelling] = useState<AppointmentView | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useAsync(() => api<AppointmentView[]>('/appointments', { query: { date, doctorId: doctorId ?? undefined } }), [date, doctorId]);

  const rows = (list.data ?? []).filter((a) =>
    status === 'all' ? true : status === 'active' ? !['CANCELLED', 'NO_SHOW', 'RESCHEDULED'].includes(a.status) : a.status === status,
  );
  const manage = can(P.APPOINTMENT_MANAGE);

  return (
    <>
      <PageHeader
        title={t.nav.calendar}
        actions={manage && <Link href={`/${locale}/appointments/new`} className={buttonVariants()}><CalendarPlus aria-hidden />{t.nav.newAppointment}</Link>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-md border border-line-strong bg-surface">
          <Button variant="ghost" size="icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft className="rtl:rotate-180" /></Button>
          <Input type="date" dir="ltr" className="w-40 border-0" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t.booking.date} />
          <Button variant="ghost" size="icon" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight className="rtl:rotate-180" /></Button>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setDate(todayIn())}>{t.common.today}</Button>
        <span className="text-sm text-muted">{fmtDate(date, locale)}</span>
        <div className="ms-auto flex gap-2">
          <DoctorSelect value={doctorId} onChange={setDoctorId} />
          <Select aria-label="Status" className="w-44" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="active">{locale === 'ar' ? 'النشطة' : 'Active'}</option>
            <option value="CANCELLED">{t.nav.cancelled}</option>
            <option value="NO_SHOW">{t.state.NO_SHOW}</option>
            <option value="all">{locale === 'ar' ? 'الكل' : 'All'}</option>
          </Select>
        </div>
      </div>

      <Panel>
        {list.loading && !list.data ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : list.error ? (
          <div className="p-4"><ErrorNote message={t.common.error} onRetry={list.reload} retryLabel={t.common.retry} /></div>
        ) : rows.length === 0 ? (
          <EmptyState title={t.common.empty} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th className="w-24">{t.booking.slot}</Th>
                <Th>{t.patient.name}</Th>
                <Th className="hidden md:table-cell">{t.booking.service}</Th>
                <Th className="hidden lg:table-cell">{t.booking.reference}</Th>
                <Th>{locale === 'ar' ? 'الحالة' : 'Status'}</Th>
                {manage && <Th className="text-end"><span className="sr-only">Actions</span></Th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="hover:bg-canvas/60">
                  <Td className="tabular font-medium">{fmtTime(a.startAt, locale)}</Td>
                  <Td>
                    <p className="font-medium">{a.patient?.fullName}</p>
                    <p className="text-xs text-muted" dir="ltr">{a.patient?.phone}</p>
                  </Td>
                  <Td className="hidden text-muted md:table-cell">{pick(a.service.name, locale)}</Td>
                  <Td className="hidden lg:table-cell"><span className="tabular text-xs" dir="ltr">{a.reference}</span> <Badge className="ms-1">{a.source.replace('_', ' ').toLowerCase()}</Badge></Td>
                  <Td><StatusBadge status={a.status} /></Td>
                  {manage && (
                    <Td>
                      {['BOOKED', 'CONFIRMED'].includes(a.status) && (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setResched(a)}><CalendarClock aria-hidden />{t.booking.reschedule}</Button>
                          <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => setCancelling(a)}><XCircle aria-hidden />{t.common.cancel}</Button>
                        </div>
                      )}
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>

      <Dialog open={!!resched} onOpenChange={(o) => !o && setResched(null)}>
        {resched && (
          <DialogContent side title={t.booking.reschedule} description={`${resched.patient?.fullName} · ${resched.reference}`}>
            <Reschedule appt={resched} onDone={() => { setResched(null); void list.reload(); }} />
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={!!cancelling} onOpenChange={(o) => !o && setCancelling(null)}>
        {cancelling && (
          <DialogContent title={t.booking.cancelBooking} description={`${cancelling.patient?.fullName} · ${fmtTime(cancelling.startAt, locale)}`}>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCancelling(null)}>{t.common.back}</Button>
              <Button
                variant="danger"
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api(`/appointments/${cancelling.id}/cancel`, { method: 'POST', body: {} });
                    setCancelling(null);
                    void list.reload();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t.booking.cancelBooking}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
