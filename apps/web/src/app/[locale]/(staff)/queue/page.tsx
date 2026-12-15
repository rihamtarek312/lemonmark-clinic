'use client';
import { useState } from 'react';
import { MonitorPlay, UserPlus } from 'lucide-react';
import { PERMISSIONS as P, type StaffQueueView } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { DoneList, LineTable, NowServing, QueueControls } from '@/components/staff/queue-board';
import { LiveDot } from '@/components/staff/status';
import { PatientPicker, type PatientLite } from '@/components/staff/patient-picker';
import { Button, ErrorNote, Field, Panel, PanelHeader, Select, Skeleton } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useStaffQueue } from '@/lib/queue-socket';
import { fmtDate, pick, todayIn } from '@/lib/utils';
import { DoctorSelect, useDoctorChoice } from '@/components/staff/doctor';

function WalkInDialog({ doctorId }: { doctorId: string }) {
  const { t, locale } = useI18n();
  const { api, catalog } = useSession();
  const [open, setOpen] = useState(false);
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const doctor = catalog?.doctors.find((d) => d.id === doctorId);
  const services = catalog?.services.filter((s) => s.isActive && doctor?.serviceIds.includes(s.id)) ?? [];
  const [serviceId, setServiceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const branchId = catalog?.branches[0]?.id;

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setPatient(null); setErr(null); } }}>
      <Button variant="secondary" onClick={() => setOpen(true)}><UserPlus aria-hidden />{t.booking.walkIn}</Button>
      <DialogContent side title={t.booking.walkIn}>
        <div className="space-y-4">
          <PatientPicker value={patient} onChange={setPatient} />
          <Field label={t.booking.service} htmlFor="wsvc">
            <Select id="wsvc" value={serviceId || services[0]?.id || ''} onChange={(e) => setServiceId(e.target.value)}>
              {services.map((s) => <option key={s.id} value={s.id}>{pick(s.name, locale)}</option>)}
            </Select>
          </Field>
          {err && <ErrorNote message={err} />}
          <Button
            className="w-full"
            disabled={!patient || !branchId}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await api('/queue/walk-in', { method: 'POST', body: { patientId: patient!.id, doctorId, branchId, serviceId: serviceId || services[0]?.id } });
                setOpen(false);
                setPatient(null);
              } catch {
                setErr(t.common.error);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t.queue.checkIn}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function QueuePage() {
  const { t, locale } = useI18n();
  const { api, can, catalog } = useSession();
  const { doctorId, setDoctorId } = useDoctorChoice();
  const date = todayIn();
  const initial = useAsync(() => (doctorId ? api<StaffQueueView>(`/queue/doctors/${doctorId}`) : Promise.resolve(null)), [doctorId]);
  const { view, status } = useStaffQueue(catalog?.tenant.id ?? '', doctorId, date, initial.data);

  return (
    <>
      <PageHeader
        title={t.queue.title}
        sub={<span className="inline-flex items-center gap-3">{fmtDate(date, locale)} <LiveDot status={status} /></span>}
        actions={
          <>
            <DoctorSelect value={doctorId} onChange={setDoctorId} />
            {doctorId && can(P.QUEUE_OPERATE) && can(P.PATIENT_REGISTER) && <WalkInDialog doctorId={doctorId} />}
            {doctorId && catalog && (
              <a className="inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm text-muted hover:bg-soft" href={`/${locale}/display/${catalog.tenant.slug}/${doctorId}`} target="_blank" rel="noopener">
                <MonitorPlay className="size-4" aria-hidden />{locale === 'ar' ? 'شاشة الانتظار' : 'Waiting-room screen'}
              </a>
            )}
          </>
        }
      />
      {initial.error && <ErrorNote message={t.common.error} onRetry={initial.reload} retryLabel={t.common.retry} />}
      {!view || !doctorId ? (
        <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-72" /></div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-5">
            <NowServing view={view} doctorId={doctorId} />
            <Panel>
              <PanelHeader title={t.queue.inLine} />
              <LineTable view={view} doctorId={doctorId} />
            </Panel>
          </div>
          <div className="space-y-5">
            <QueueControls view={view} doctorId={doctorId} />
            <Panel>
              <PanelHeader title={t.queue.done} />
              <DoneList view={view} doctorId={doctorId} />
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
