'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import type { AppointmentView, Slot } from '@lm/shared';
import { PageHeader } from '@/components/staff/shell';
import { PatientPicker, type PatientLite } from '@/components/staff/patient-picker';
import { DateStrip, SlotGrid } from '@/components/booking/slot-grid';
import { Button, buttonVariants, ErrorNote, Field, Input, Panel, PanelHeader, Select } from '@/components/ui/primitives';
import { errorMessage, useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { ApiError } from '@/lib/api';
import { addDays, fmtDate, fmtMoney, fmtNumber, fmtTime, pick, todayIn } from '@/lib/utils';

export default function NewAppointmentPage() {
  const { t, locale } = useI18n();
  const { api, catalog } = useSession();
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const [branchId, setBranchId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [source, setSource] = useState<'RECEPTION' | 'CALL_CENTER'>('RECEPTION');
  const [date, setDate] = useState(todayIn());
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<AppointmentView | null>(null);

  const b = branchId || catalog?.branches[0]?.id || '';
  const doctors = catalog?.doctors.filter((d) => d.schedule.some((s) => s.branchId === b)) ?? [];
  const d = doctorId || doctors[0]?.id || '';
  const services = catalog?.services.filter((s) => s.isActive && doctors.find((x) => x.id === d)?.serviceIds.includes(s.id)) ?? [];
  const sv = serviceId || services[0]?.id || '';
  const service = services.find((s) => s.id === sv);
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(todayIn(), i)), []);

  const slots = useAsync(
    () => (b && d && sv ? api<{ slots: Slot[] }>('/appointments/slots', { query: { branchId: b, doctorId: d, serviceId: sv, date } }).then((r) => r.slots) : Promise.resolve([])),
    [b, d, sv, date],
  );

  async function submit() {
    if (!patient || !slot) return;
    setBusy(true);
    setErr(null);
    try {
      const a = await api<AppointmentView>('/appointments', { method: 'POST', body: { branchId: b, doctorId: d, serviceId: sv, patientId: patient.id, startAt: slot.startAt, source, notes: notes || undefined } });
      setDone(a);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      setErr(errorMessage(code, t));
      if (code === 'SLOT_TAKEN' || code === 'SLOT_UNAVAILABLE') {
        setSlot(null);
        void slots.reload();
      }
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="mx-auto max-w-md pt-10 text-center">
        <CheckCircle2 className="mx-auto size-10 text-primary" aria-hidden />
        <h1 className="mt-4 text-lg font-semibold">{t.booking.confirmed}</h1>
        <p className="mt-1 text-sm text-muted">{done.patient?.fullName}</p>
        <dl className="mt-6 divide-y divide-line rounded-lg border border-line bg-surface text-sm">
          <div className="flex justify-between px-4 py-3"><dt className="text-muted">{t.booking.reference}</dt><dd className="tabular font-semibold" dir="ltr">{done.reference}</dd></div>
          <div className="flex justify-between px-4 py-3"><dt className="text-muted">{t.booking.date}</dt><dd>{fmtDate(done.serviceDate, locale)}</dd></div>
          <div className="flex justify-between px-4 py-3"><dt className="text-muted">{t.booking.slot}</dt><dd className="tabular">{fmtTime(done.startAt, locale)}</dd></div>
        </dl>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="secondary" onClick={() => { setDone(null); setPatient(null); setSlot(null); }}>{t.nav.newAppointment}</Button>
          <Link href={`/${locale}/reception`} className={buttonVariants()}>{t.nav.reception}</Link>
        </div>
      </div>
    );

  return (
    <>
      <PageHeader title={t.nav.newAppointment} />
      <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title={t.patient.name} />
          <div className="p-4"><PatientPicker value={patient} onChange={setPatient} /></div>
        </Panel>
        <Panel>
          <PanelHeader title={locale === 'ar' ? 'تفاصيل الموعد' : 'Appointment details'} />
          <div className="space-y-5 p-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {(catalog?.branches.length ?? 0) > 1 && (
                <Field label={t.booking.branch} htmlFor="br">
                  <Select id="br" value={b} onChange={(e) => { setBranchId(e.target.value); setDoctorId(''); setSlot(null); }}>
                    {catalog?.branches.map((x) => <option key={x.id} value={x.id}>{pick(x.name, locale)}</option>)}
                  </Select>
                </Field>
              )}
              <Field label={t.booking.doctor} htmlFor="dr">
                <Select id="dr" value={d} onChange={(e) => { setDoctorId(e.target.value); setServiceId(''); setSlot(null); }}>
                  {doctors.map((x) => <option key={x.id} value={x.id}>{pick(x.name, locale)}</option>)}
                </Select>
              </Field>
              <Field label={t.booking.service} htmlFor="sv">
                <Select id="sv" value={sv} onChange={(e) => { setServiceId(e.target.value); setSlot(null); }}>
                  {services.map((x) => <option key={x.id} value={x.id}>{pick(x.name, locale)}</option>)}
                </Select>
              </Field>
              <Field label={t.booking.source} htmlFor="src">
                <Select id="src" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
                  <option value="RECEPTION">{t.nav.reception}</option>
                  <option value="CALL_CENTER">{locale === 'ar' ? 'كول سنتر' : 'Call center'}</option>
                </Select>
              </Field>
            </div>
            {service && (
              <p className="text-xs text-muted">
                {t.booking.duration}: <span className="tabular">{fmtNumber(service.durationMinutes, locale)}</span> {t.common.minutes} · {t.booking.price}: <span className="tabular">{fmtMoney(service.priceEgp, locale)}</span>
              </p>
            )}
            <div>
              <p className="mb-2 text-[13px] font-medium">{t.booking.date}</p>
              <DateStrip days={days} value={date} onChange={(x) => { setDate(x); setSlot(null); }} />
            </div>
            <div>
              <p className="mb-2 text-[13px] font-medium">{t.booking.slot}</p>
              <SlotGrid slots={slots.data} loading={slots.loading} error={!!slots.error} value={slot?.startAt ?? null} onChange={setSlot} onRetry={slots.reload} />
            </div>
            <Field label={t.booking.notes} htmlFor="notes">
              <Input id="notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            {err && <ErrorNote message={err} />}
            <div className="flex justify-end">
              <Button size="lg" disabled={!patient || !slot} loading={busy} onClick={submit}>{t.booking.confirmBooking}</Button>
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}
