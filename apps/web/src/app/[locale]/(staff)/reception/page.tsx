'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, LogIn, MessageCircle, PhoneCall, Receipt } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { PERMISSIONS as P, type AppointmentView, type StaffQueueView } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { DoctorSelect, useDoctorChoice } from '@/components/staff/doctor';
import { LineTable, NowServing } from '@/components/staff/queue-board';
import { LiveDot, StatusBadge } from '@/components/staff/status';
import { Badge, Button, buttonVariants, EmptyState, ErrorNote, Panel, PanelHeader, Skeleton, Stat, Table, Td, Th } from '@/components/ui/primitives';
import { errorMessage, useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useStaffQueue } from '@/lib/queue-socket';
import { ApiError } from '@/lib/api';
import { cn, fmtDate, fmtNumber, fmtTime, pick, todayIn } from '@/lib/utils';

type Filter = 'all' | 'expected' | 'arrived';

export default function ReceptionPage() {
  const { t, locale } = useI18n();
  const { api, can, catalog } = useSession();
  const router = useRouter();
  const { doctorId, setDoctorId } = useDoctorChoice();
  const date = todayIn();
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const appts = useAsync(() => api<AppointmentView[]>('/appointments', { query: { date, doctorId: doctorId ?? undefined } }), [date, doctorId]);
  const canQueue = can(P.QUEUE_READ);
  const initialQueue = useAsync(() => (doctorId && canQueue ? api<StaffQueueView>(`/queue/doctors/${doctorId}`) : Promise.resolve(null)), [doctorId, canQueue]);
  const { view, status } = useStaffQueue(catalog?.tenant.id ?? '', canQueue ? doctorId : null, date, initialQueue.data);

  // Keep appointment statuses in step with live queue changes.
  const queueVersion = view?.tickets.map((x) => `${x.id}:${x.state}`).join('|');
  useEffect(() => {
    if (queueVersion) void appts.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueVersion]);

  const list = useMemo(() => appts.data ?? [], [appts.data]);
  const active = useMemo(() => list.filter((a) => !['CANCELLED', 'RESCHEDULED'].includes(a.status)), [list]);
  const stats = useMemo(() => {
    const tickets = view?.tickets ?? [];
    return {
      expected: active.length,
      arrived: active.filter((a) => a.status === 'CHECKED_IN' || a.status === 'COMPLETED').length,
      waiting: tickets.filter((x) => x.state === 'WAITING').length,
      inConsult: tickets.filter((x) => x.state === 'IN_CONSULTATION' || x.state === 'CALLED').length,
      completed: active.filter((a) => a.status === 'COMPLETED').length,
      noShow: list.filter((a) => a.status === 'NO_SHOW').length,
      cancelled: list.filter((a) => a.status === 'CANCELLED').length,
    };
  }, [active, list, view]);

  const shown = active.filter((a) =>
    filter === 'expected' ? ['BOOKED', 'CONFIRMED'].includes(a.status) : filter === 'arrived' ? ['CHECKED_IN', 'COMPLETED'].includes(a.status) : true,
  );

  async function checkIn(a: AppointmentView) {
    setBusy(a.id);
    setActionError(null);
    try {
      await api(`/queue/check-in/${a.id}`, { method: 'POST' });
      await appts.reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? errorMessage(e.code, t) : t.common.error);
    } finally {
      setBusy(null);
    }
  }

  async function confirmBooking(a: AppointmentView) {
    setBusy(a.id);
    setActionError(null);
    try {
      await api(`/appointments/${a.id}/confirm`, { method: 'POST' });
      await appts.reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? errorMessage(e.code, t) : t.common.error);
    } finally {
      setBusy(null);
    }
  }

  async function invoice(a: AppointmentView) {
    setBusy(a.id);
    setActionError(null);
    try {
      const inv = await api<{ id: string }>(`/finance/invoices/from-appointment/${a.id}`, { method: 'POST' });
      router.push(`/${locale}/finance/invoices/${inv.id}`);
    } catch (e) {
      setActionError(e instanceof ApiError ? errorMessage(e.code, t) : t.common.error);
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title={t.nav.reception}
        sub={<span className="inline-flex items-center gap-3">{fmtDate(date, locale)} {canQueue && <LiveDot status={status} />}</span>}
        actions={
          <>
            <DoctorSelect value={doctorId} onChange={setDoctorId} />
            {can(P.APPOINTMENT_MANAGE) && (
              <Link href={`/${locale}/appointments/new`} className={buttonVariants()}>
                <CalendarPlus aria-hidden />{t.nav.newAppointment}
              </Link>
            )}
          </>
        }
      />

      <Panel className="mb-5 grid grid-cols-2 divide-line sm:grid-cols-3 lg:grid-cols-6 lg:divide-x rtl:lg:divide-x-reverse">
        <Stat label={t.queue.expected} value={fmtNumber(stats.expected, locale)} />
        <Stat label={t.queue.checkedIn} value={fmtNumber(stats.arrived, locale)} />
        <Stat label={t.queue.waiting} value={fmtNumber(stats.waiting, locale)} tone="primary" />
        <Stat label={t.state.IN_CONSULTATION} value={fmtNumber(stats.inConsult, locale)} />
        <Stat label={t.state.COMPLETED} value={fmtNumber(stats.completed, locale)} />
        <Stat label={t.state.NO_SHOW} value={fmtNumber(stats.noShow, locale)} tone={stats.noShow ? 'danger' : 'default'} />
      </Panel>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel>
          <PanelHeader
            title={t.nav.calendar}
            actions={
              <div className="flex gap-1 rounded-md bg-canvas p-0.5" role="tablist" aria-label="Filter">
                {(['all', 'expected', 'arrived'] as Filter[]).map((f) => (
                  <button
                    key={f}
                    role="tab"
                    aria-selected={filter === f}
                    onClick={() => setFilter(f)}
                    className={cn('h-7 rounded-sm px-2.5 text-xs text-muted', filter === f && 'bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]')}
                  >
                    {f === 'all' ? (locale === 'ar' ? 'الكل' : 'All') : f === 'expected' ? (locale === 'ar' ? 'لم يصل' : 'Not arrived') : (locale === 'ar' ? 'وصل' : 'Arrived')}
                  </button>
                ))}
              </div>
            }
          />
          {actionError && <div className="p-3"><ErrorNote message={actionError} /></div>}
          {appts.loading && !appts.data ? (
            <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : appts.error ? (
            <div className="p-4"><ErrorNote message={t.common.error} onRetry={appts.reload} retryLabel={t.common.retry} /></div>
          ) : shown.length === 0 ? (
            <EmptyState title={t.common.empty} />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th className="w-24">{t.booking.slot}</Th>
                  <Th>{t.patient.name}</Th>
                  <Th className="hidden md:table-cell">{t.booking.service}</Th>
                  <Th>{locale === 'ar' ? 'الحالة' : 'Status'}</Th>
                  <Th className="text-end"><span className="sr-only">Actions</span></Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id} className="hover:bg-canvas/60">
                    <Td className="tabular font-medium">{fmtTime(a.startAt, locale)}</Td>
                    <Td>
                      <p className="font-medium" dir="auto">{a.patient?.fullName}</p>
                      <p className="text-xs text-muted" dir="ltr">{a.patient?.phone}</p>
                    </Td>
                    <Td className="hidden text-muted md:table-cell">
                      {pick(a.service.name, locale)}
                      {['PATIENT_APP', 'WEBSITE'].includes(a.source) && <Badge className="ms-2">{a.source === 'WEBSITE' ? 'Web' : 'App'}</Badge>}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={a.queue?.state ?? a.status} />
                        {a.queue && <span className="tabular text-xs text-muted">#{a.queue.ticketLabel}</span>}
                      </div>
                    </Td>
                    <Td className="text-end">
                      {['BOOKED', 'CONFIRMED'].includes(a.status) && can(P.QUEUE_OPERATE) && (
                        <Button size="sm" variant="secondary" onClick={() => checkIn(a)} loading={busy === a.id}>
                          <LogIn className="rtl:rotate-180" aria-hidden />{t.queue.checkIn}
                        </Button>
                      )}
                      {a.status === 'BOOKED' && a.source === 'WEBSITE' && can(P.APPOINTMENT_MANAGE) && (
                        <Button size="sm" variant="soft" onClick={() => confirmBooking(a)} loading={busy === a.id}>
                          <PhoneCall aria-hidden />{locale === 'ar' ? 'تأكيد بعد الاتصال' : 'Confirm after call'}
                        </Button>
                      )}
                      {a.trackToken && a.patient?.phone && ['BOOKED', 'CONFIRMED', 'CHECKED_IN'].includes(a.status) && (
                        <a
                          className={buttonVariants({ size: 'sm', variant: 'ghost' })}
                          target="_blank" rel="noopener noreferrer"
                          title={locale === 'ar' ? 'يفتح واتساب برسالة فيها لينك متابعة الحجز والدور' : 'Opens WhatsApp with the booking-tracking link'}
                          href={`https://wa.me/${a.patient.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                            (locale === 'ar' ? 'تقدري تتابعي حجزك ودورك يوم الكشف من هنا: ' : 'Follow your booking and queue here: ') + `${window.location.origin}/ar/t/${a.trackToken}`,
                          )}`}
                        >
                          <MessageCircle aria-hidden />{locale === 'ar' ? 'ابعتي لينك المتابعة' : 'Send tracking link'}
                        </a>
                      )}
                      {['CHECKED_IN', 'COMPLETED'].includes(a.status) && can(P.BILLING_COLLECT) && (
                        <Button size="sm" variant="ghost" onClick={() => invoice(a)} loading={busy === a.id}>
                          <Receipt aria-hidden />{locale === 'ar' ? 'فاتورة' : 'Invoice'}
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>

        {canQueue && doctorId && (
          <div className="space-y-5">
            {view ? (
              <>
                <NowServing view={view} doctorId={doctorId} compact />
                <Panel>
                  <PanelHeader title={t.queue.inLine} actions={<Link href={`/${locale}/queue`} className="text-xs text-primary hover:underline">{t.queue.title}</Link>} />
                  <LineTable view={view} doctorId={doctorId} limit={6} />
                </Panel>
              </>
            ) : (
              <Skeleton className="h-64" />
            )}
          </div>
        )}
      </div>
    </>
  );
}
