'use client';
import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronLeft, Radio } from 'lucide-react';
import type { AppointmentView, PublicClinic, PublicDoctor, PublicService, Slot } from '@lm/shared';
import { DateStrip, SlotGrid } from '@/components/booking/slot-grid';
import { SiteFooter, SiteHeader, siteFor, siteStyle } from '@/components/site/site-shell';
import { Button, EmptyState, ErrorNote, Field, Input, Skeleton } from '@/components/ui/primitives';
import { apiFetch, ApiError, setAccessToken } from '@/lib/api';
import { errorMessage, useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { addDays, cn, fmtDate, fmtMoney, fmtNumber, fmtTime, pick, todayIn } from '@/lib/utils';

type Step = 'choose' | 'time' | 'phone' | 'code' | 'details' | 'review' | 'request' | 'done' | 'requested';

export default function BookingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { t, locale } = useI18n();
  const clinic = useAsync(() => apiFetch<PublicClinic & { id: string }>(`/public/clinics/${slug}`, { kind: null }), [slug]);
  const doctors = useAsync(() => apiFetch<PublicDoctor[]>(`/public/clinics/${slug}/doctors`, { kind: null }), [slug]);
  const services = useAsync(() => apiFetch<PublicService[]>(`/public/clinics/${slug}/services`, { kind: null }), [slug]);

  const [step, setStep] = useState<Step>('choose');
  const [branchId, setBranchId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [date, setDate] = useState(todayIn());
  const [slot, setSlot] = useState<Slot | null>(null);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<AppointmentView | null>(null);
  const [requested, setRequested] = useState<{ reference: string; startAt: string; trackToken: string | null } | null>(null);
  const [hp, setHp] = useState('');

  const b = branchId || clinic.data?.branches[0]?.id || '';
  const doctorList = (doctors.data ?? []).filter((d) => d.branchIds.includes(b));
  const d = doctorId || doctorList[0]?.id || '';
  const doctor = doctorList.find((x) => x.id === d);
  const serviceList = (services.data ?? []).filter((s) => doctor?.serviceIds.includes(s.id));
  // Services grouped by category (e.g. Laser, Derma) when the clinic sets categories.
  const catKey = (x: PublicService) => x.category?.en ?? '';
  const categories = [...new Map(serviceList.map((x) => [catKey(x), { key: catKey(x), label: x.category ?? { ar: 'أخرى', en: 'Other' } }])).values()];
  const [category, setCategory] = useState<string | null>(null);
  // Arriving from the clinic's home page: ?branch=…&category=…&service=… pre-fills the choices.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('branch')) setBranchId(q.get('branch')!);
    if (q.get('category')) setCategory(q.get('category'));
    if (q.get('service')) setServiceId(q.get('service')!);
  }, []);
  const activeCategory = category ?? categories[0]?.key ?? '';
  // Only the days this doctor is at this branch (next 30 days, up to 12 days shown).
  const days = useMemo(() => {
    const wd = new Set((doctor?.workdays ?? []).filter((w) => w.branchId === b).map((w) => w.weekday));
    const iso = (x: string) => { const g = new Date(`${x}T12:00:00Z`).getUTCDay(); return g === 0 ? 7 : g; };
    return Array.from({ length: 30 }, (_, i) => addDays(todayIn(), i)).filter((x) => wd.has(iso(x))).slice(0, 12);
  }, [doctor, b]);
  useEffect(() => { if (days.length && !days.includes(date)) setDate(days[0]); }, [days, date]);
  const service = serviceList.find((s) => s.id === serviceId);

  const slots = useAsync(
    () => (step === 'time' && b && d && service ? apiFetch<{ slots: Slot[] }>(`/public/clinics/${slug}/availability`, { kind: null, query: { branchId: b, doctorId: d, serviceId: service.id, date } }).then((r) => r.slots) : Promise.resolve(null)),
    [step, b, d, service?.id, date],
  );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof ApiError ? errorMessage(e.code, t) : e instanceof Error && e.message === 'OTP_INVALID' ? (locale === 'ar' ? 'الكود غير صحيح أو انتهت صلاحيته' : 'The code is incorrect or expired') : t.common.error);
    } finally {
      setBusy(false);
    }
  };

  const requestCode = () => run(async () => {
    await apiFetch('/auth/patient/otp/request', { method: 'POST', kind: null, body: { phone } });
    setStep('code');
  });

  const verify = () => run(async () => {
    const r = await fetch('/api/session/patient/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone, code }) });
    const data = await r.json();
    if (!r.ok) throw new ApiError(r.status, data?.error?.code ?? 'ERROR', '');
    setAccessToken('patient', data.accessToken);
    const mine = await apiFetch<{ tenantId: string }[]>('/me/clinics', { kind: 'patient' });
    setStep(mine.some((c) => c.tenantId === clinic.data!.id) ? 'review' : 'details');
  });

  const join = () => run(async () => {
    await apiFetch('/me/clinics/join', { method: 'POST', kind: 'patient', body: { slug, fullName } });
    setStep('review');
  });

  const confirm = () => run(async () => {
    try {
      const a = await apiFetch<AppointmentView>('/me/appointments', {
        method: 'POST', kind: 'patient', tenantId: clinic.data!.id,
        body: { branchId: b, doctorId: d, serviceId: service!.id, startAt: slot!.startAt, source: 'WEBSITE', paymentMethod: 'CLINIC', notes: notes || undefined },
      });
      setResult(a);
      setStep('done');
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'SLOT_TAKEN' || e.code === 'SLOT_UNAVAILABLE')) {
        setSlot(null);
        setStep('time');
      }
      throw e;
    }
  });

  const sendRequest = () => run(async () => {
    try {
      const r = await apiFetch<{ reference: string; startAt: string; trackToken: string | null }>(`/public/clinics/${slug}/booking-requests`, {
        method: 'POST', kind: null,
        body: { branchId: b, doctorId: d, serviceId: service!.id, startAt: slot!.startAt, fullName, phone, website: hp || undefined },
      });
      setRequested(r);
      setStep('requested');
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'SLOT_TAKEN' || e.code === 'SLOT_UNAVAILABLE')) {
        setSlot(null);
        setStep('time');
      }
      throw e;
    }
  });

  if (clinic.error) return <main className="p-8"><EmptyState title={t.common.error} /></main>;

  const steps: Step[] = ['choose', 'time', 'phone', 'review'];
  const stepIndex = Math.max(0, steps.indexOf(step === 'code' || step === 'details' ? 'phone' : step === 'request' ? 'review' : step));
  const back: Partial<Record<Step, Step>> = { time: 'choose', phone: 'time', code: 'phone', details: 'phone', review: 'time', request: 'time' };

  return (
    <main className="min-h-dvh pb-20 md:pb-0" style={siteStyle(slug, clinic.data)}>
      <SiteHeader slug={slug} clinicName={clinic.data ? pick(clinic.data.name, locale) : ''} current="book" />
      <div className="mx-auto max-w-2xl px-4 py-8">
        {step === 'choose' && doctor && (siteFor(slug)?.layout === 'doctor' || doctor.photoUrl) && (
          <Link href={siteFor(slug) ? `/${locale}/clinic/${slug}` : '#'} className="mb-8 flex items-center gap-4 rounded-2xl bg-white/60 p-4 ring-1 ring-[var(--site-ink)]/10 transition hover:bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {doctor.photoUrl && <img src={doctor.photoUrl} alt="" width={64} height={64} className="size-16 rounded-full object-cover" />}
            <div>
              <p className="font-semibold">{pick(doctor.name, locale)}</p>
              <p className="text-sm opacity-70">{pick(doctor.title, locale)}</p>
              {doctor.credentials.length > 0 && <p className="mt-1 hidden text-xs text-[var(--site-gold)] sm:block">{doctor.credentials.map((c) => pick(c, locale).split(' — ')[0]).join(' · ')}</p>}
            </div>
            {siteFor(slug) && <ChevronLeft className="ms-auto size-5 opacity-40 ltr:rotate-180" aria-hidden />}
          </Link>
        )}
        {step !== 'done' && step !== 'requested' && (
          <>
            <h1 className="text-xl font-semibold">{t.booking.title}</h1>
            <ol className="mt-4 flex gap-1.5" aria-label="Progress">
              {steps.map((s, i) => <li key={s} className={cn('h-1 flex-1 rounded-full', i <= stepIndex ? 'bg-primary' : 'bg-line')} aria-current={i === stepIndex ? 'step' : undefined} />)}
            </ol>
            {back[step] && (
              <button className="mt-5 inline-flex items-center gap-1 text-sm text-muted hover:text-ink" onClick={() => { setErr(null); setStep(back[step]!); }}>
                <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />{t.common.back}
              </button>
            )}
          </>
        )}

        <div className="mt-6">
          {step === 'choose' && (
            !clinic.data || !doctors.data || !services.data ? <Skeleton className="h-64" /> : (
              <div className="space-y-6">
                {clinic.data.branches.length > 1 && (
                  <fieldset>
                    <legend className="mb-2 text-[13px] font-medium">{t.booking.branch}</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {clinic.data.branches.map((x) => (
                        <button key={x.id} onClick={() => { setBranchId(x.id); setDoctorId(''); setServiceId(''); }} className={cn('rounded-md border border-line bg-surface p-3 text-start', b === x.id && 'border-primary bg-[var(--site-soft)]')} aria-pressed={b === x.id}>
                          <p className="text-sm font-medium">{pick(x.name, locale)}</p>
                          {x.address && <p className="text-xs text-muted">{x.address}</p>}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {doctorList.length > 1 && <fieldset>
                  <legend className="mb-2 text-[13px] font-medium">{t.booking.doctor}</legend>
                  <div className="grid gap-2">
                    {doctorList.map((x) => (
                      <button key={x.id} onClick={() => { setDoctorId(x.id); setServiceId(''); }} className={cn('rounded-md border border-line bg-surface p-3 text-start', d === x.id && 'border-primary bg-[var(--site-soft)]')} aria-pressed={d === x.id}>
                        <p className="text-sm font-medium">{pick(x.name, locale)}</p>
                        <p className="text-xs text-muted">{pick(x.title, locale)}</p>
                      </button>
                    ))}
                  </div>
                </fieldset>}
                <fieldset>
                  <legend className="mb-2 text-[13px] font-medium">{t.booking.service}</legend>
                  {categories.length > 1 && (
                    <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t.booking.service}>
                      {categories.map((c) => (
                        <button key={c.key} type="button" role="tab" aria-selected={activeCategory === c.key} onClick={() => setCategory(c.key)}
                          className={`h-9 shrink-0 rounded-full border px-4 text-sm transition ${activeCategory === c.key ? 'border-primary bg-primary text-white' : 'border-line bg-surface hover:border-line-strong'}`}>
                          {pick(c.label, locale)}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="divide-y divide-line rounded-md border border-line bg-surface">
                    {serviceList.filter((x) => categories.length < 2 || catKey(x) === activeCategory).map((s) => (
                      <label key={s.id} className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-canvas/60">
                        <span className="flex items-center gap-3">
                          <input type="radio" name="svc" className="accent-[var(--brand-primary)]" checked={serviceId === s.id} onChange={() => setServiceId(s.id)} />
                          <span>
                            <span className="block text-sm font-medium">{pick(s.name, locale)}</span>
                            <span className="text-xs text-muted"><span className="tabular">{fmtNumber(s.durationMinutes, locale)}</span> {t.common.minutes}</span>
                          </span>
                        </span>
                        {s.priceEgp !== null && <span className="tabular text-sm">{Number(s.priceEgp) > 0 ? fmtMoney(s.priceEgp, locale) : '—'}</span>}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Button size="lg" className="w-full" disabled={!service} onClick={() => setStep('time')}>{t.common.next}</Button>
              </div>
            )
          )}

          {step === 'time' && (
            <div className="space-y-6">
              <DateStrip days={days} value={date} onChange={(x) => { setDate(x); setSlot(null); }} />
              <SlotGrid slots={slots.data} loading={slots.loading} error={!!slots.error} value={slot?.startAt ?? null} onChange={setSlot} onRetry={slots.reload} />
              {err && <ErrorNote message={err} />}
              <Button size="lg" className="w-full" disabled={!slot} onClick={() => { setErr(null); setStep(clinic.data?.bookingRequests ? 'request' : 'phone'); }}>{t.common.next}</Button>
            </div>
          )}

          {step === 'phone' && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void requestCode(); }}>
              <Field label={t.auth.phone} htmlFor="phone" hint="01xxxxxxxxx">
                <Input id="phone" inputMode="tel" autoComplete="tel" dir="ltr" required value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              {err && <ErrorNote message={err} />}
              <Button type="submit" size="lg" className="w-full" loading={busy}>{t.auth.sendCode}</Button>
            </form>
          )}

          {step === 'code' && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
              <p className="text-sm text-muted">{t.auth.codeSent} <span dir="ltr" className="tabular text-ink">{phone}</span></p>
              <Field label={t.auth.code} htmlFor="code">
                <Input id="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} className="tabular tracking-[0.4em]" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              </Field>
              {err && <ErrorNote message={err} />}
              <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6}>{t.auth.verify}</Button>
              <Button type="button" variant="link" onClick={requestCode}>{t.auth.resend}</Button>
            </form>
          )}

          {step === 'details' && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void join(); }}>
              <Field label={t.booking.fullName} htmlFor="name"><Input id="name" required minLength={2} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
              {err && <ErrorNote message={err} />}
              <Button type="submit" size="lg" className="w-full" loading={busy}>{t.common.next}</Button>
            </form>
          )}

          {step === 'review' && service && slot && (
            <div className="space-y-5">
              <dl className="divide-y divide-line rounded-lg border border-line bg-surface text-sm">
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.doctor}</dt><dd className="text-end">{pick(doctor?.name, locale)}</dd></div>
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.service}</dt><dd className="text-end">{pick(service.name, locale)}</dd></div>
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.date}</dt><dd>{fmtDate(date, locale)}</dd></div>
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.slot}</dt><dd className="tabular">{fmtTime(slot.startAt, locale)}</dd></div>
                {service.priceEgp !== null && <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.price}</dt><dd className="tabular">{fmtMoney(service.priceEgp, locale)}</dd></div>}
              </dl>
              <fieldset>
                <legend className="mb-2 text-[13px] font-medium">{t.booking.payment}</legend>
                <div className="space-y-2">
                  <label className="flex items-center gap-3 rounded-md border border-primary bg-[var(--site-soft)] px-4 py-3 text-sm">
                    <input type="radio" checked readOnly className="accent-[var(--brand-primary)]" />{t.booking.payAtClinic}
                  </label>
                  <label className="flex items-center gap-3 rounded-md border border-line px-4 py-3 text-sm text-subtle" aria-disabled>
                    <input type="radio" disabled />{t.booking.payOnline}
                    <span className="ms-auto text-xs">{t.booking.payOnlineUnavailable}</span>
                  </label>
                </div>
              </fieldset>
              <Field label={t.booking.notes} htmlFor="notes"><Input id="notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              {err && <ErrorNote message={err} />}
              <Button size="lg" className="w-full" loading={busy} onClick={confirm}>{t.booking.confirmBooking}</Button>
            </div>
          )}

          {step === 'request' && service && slot && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void sendRequest(); }}>
              <dl className="divide-y divide-line rounded-lg border border-line bg-surface text-sm">
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.doctor}</dt><dd className="text-end">{pick(doctor?.name, locale)}</dd></div>
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.service}</dt><dd className="text-end">{pick(service.name, locale)}</dd></div>
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.date}</dt><dd>{fmtDate(date, locale)} · <span className="tabular">{fmtTime(slot.startAt, locale)}</span></dd></div>
                {service.priceEgp !== null && <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted">{t.booking.price}</dt><dd className="tabular">{fmtMoney(service.priceEgp, locale)}</dd></div>}
              </dl>
              <Field label={t.booking.fullName} htmlFor="rname"><Input id="rname" required minLength={3} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
              <Field label={t.auth.phone} htmlFor="rphone" hint={locale === 'ar' ? 'مصر: 01xxxxxxxxx — من خارج مصر: ابدئي بـ + وكود الدولة' : 'Egypt: 01xxxxxxxxx — outside Egypt: start with + and country code'}>
                <Input id="rphone" inputMode="tel" autoComplete="tel" dir="ltr" required value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label htmlFor="website">Website</label>
                <input id="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
              </div>
              <p className="text-xs text-muted">{locale === 'ar' ? 'الدفع في العيادة. هنتصل بيكي على الرقم ده لتأكيد الميعاد.' : 'Pay at the clinic. We will call this number to confirm your appointment.'}</p>
              {err && <ErrorNote message={err} />}
              <Button type="submit" size="lg" className="w-full" loading={busy}>{locale === 'ar' ? 'إرسال طلب الحجز' : 'Send booking request'}</Button>
            </form>
          )}

          {step === 'requested' && requested && (
            <div className="pt-6 text-center">
              <CheckCircle2 className="mx-auto size-10 text-primary" aria-hidden />
              <h1 className="mt-4 text-xl font-semibold">{locale === 'ar' ? 'تم استلام طلب الحجز' : 'Booking request received'}</h1>
              <p className="mt-2 text-sm text-muted">{locale === 'ar' ? 'هنتصل بيكي قريب لتأكيد الميعاد.' : 'We will call you shortly to confirm.'}</p>
              <p className="mt-6 text-xs text-muted">{t.booking.reference}</p>
              <p className="tabular mt-1 text-2xl font-semibold tracking-wide" dir="ltr">{requested.reference}</p>
              <p className="mt-4 text-sm">{fmtDate(date, locale)} · <span className="tabular">{fmtTime(requested.startAt, locale)}</span></p>
              <p className="mt-1 text-sm text-muted">{pick(doctor?.name, locale)}</p>
              {requested.trackToken && <TrackLink token={requested.trackToken} />}
            </div>
          )}

          {step === 'done' && result && (
            <div className="pt-6 text-center">
              <CheckCircle2 className="mx-auto size-10 text-primary" aria-hidden />
              <h1 className="mt-4 text-xl font-semibold">{t.booking.confirmed}</h1>
              <p className="mt-6 text-xs text-muted">{t.booking.reference}</p>
              <p className="tabular mt-1 text-2xl font-semibold tracking-wide" dir="ltr">{result.reference}</p>
              <p className="mt-4 text-sm">{fmtDate(result.serviceDate, locale)} · <span className="tabular">{fmtTime(result.startAt, locale)}</span></p>
              <p className="mt-1 text-sm text-muted">{pick(result.doctor.name, locale)}</p>
              {result.trackToken && <TrackLink token={result.trackToken} />}
            </div>
          )}
        </div>
      </div>
      <div className="mt-16"><SiteFooter slug={slug} /></div>
    </main>
  );
}

/** The patient keeps this link: it shows her booking and, on the day, her place in the queue. */
function TrackLink({ token }: { token: string }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const href = `/${locale}/t/${token}`;
  return (
    <div className="mx-auto mt-8 max-w-sm rounded-2xl bg-white/70 p-5 text-start ring-1 ring-[var(--site-ink)]/10">
      <p className="flex items-center gap-2 font-medium"><Radio className="size-4 text-[var(--site-gold)]" aria-hidden />{ar ? 'تابعي حجزك ودورك' : 'Follow your booking and queue'}</p>
      <p className="mt-1 text-sm opacity-70">{ar ? 'احفظي اللينك ده. يوم الكشف هيوريكي رقمك وقدامك كام.' : 'Save this link. On the day it shows your number and how many are ahead.'}</p>
      <Link href={href} className="mt-4 inline-flex h-10 items-center rounded-full bg-[var(--site-ink)] px-5 text-sm font-medium text-white">{ar ? 'افتحي صفحة المتابعة' : 'Open tracking page'}</Link>
    </div>
  );
}
