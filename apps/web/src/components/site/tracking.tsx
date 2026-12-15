'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CalendarDays, Clock3, MapPin, Phone } from 'lucide-react';
import type { PublicTracking } from '@lm/shared';
import { apiFetch, ApiError } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { fmtDate, fmtTime, pick } from '@/lib/utils';
import { BookButton, SiteFooter, SiteHeader, siteStyle } from './site-shell';

const STATUS: Record<string, { ar: string; en: string }> = {
  BOOKED: { ar: 'في انتظار تأكيد العيادة بالتليفون', en: 'Waiting for the clinic to confirm by phone' },
  CONFIRMED: { ar: 'الحجز مؤكد', en: 'Booking confirmed' },
  CHECKED_IN: { ar: 'تم تسجيل وصولك', en: 'You are checked in' },
  IN_CONSULTATION: { ar: 'جوه الكشف دلوقتي', en: 'In consultation' },
  COMPLETED: { ar: 'الكشف خلص', en: 'Visit completed' },
  CANCELLED: { ar: 'الحجز اتلغى', en: 'Booking cancelled' },
  NO_SHOW: { ar: 'لم يتم الحضور', en: 'Missed' },
};

/** No-login page for one booking: details, then the live queue on the day. Refreshes every 20 seconds. */
export function TrackingPage({ token }: { token: string }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const data = useAsync(() => apiFetch<PublicTracking>(`/public/track/${token}`, { kind: null }), [token]);
  const { reload } = data;
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 20000);
    return () => clearInterval(id);
  }, [reload]);

  const t = data.data;
  const slug = t?.clinic.slug ?? '';
  const q = t?.queue;
  const myTurn = q && (q.myState === 'CALLED' || q.myState === 'IN_CONSULTATION');

  return (
    <div className="min-h-dvh pb-16 md:pb-0" style={siteStyle(slug, t?.clinic)}>
      {slug && <SiteHeader slug={slug} clinicName={t ? pick(t.clinic.name, locale) : ''} current="track" />}
      <main className="mx-auto max-w-md px-5 py-10">
        {data.error && (
          <p className="rounded-2xl bg-white/70 p-6 text-center">{ar ? 'اللينك ده مش شغال. ممكن تدوري على حجزك برقم الحجز والتليفون.' : 'This link does not work. You can find your booking by number and phone.'}</p>
        )}
        {!t && !data.error && <div className="h-80 animate-pulse rounded-3xl bg-black/5" />}
        {t && (
          <div className="space-y-4">
            <section className="rounded-3xl bg-white/80 p-6 ring-1 ring-[var(--site-ink)]/10">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t.doctor.photoUrl && <img src={t.doctor.photoUrl} alt="" width={48} height={48} className="size-12 rounded-full object-cover" />}
                <div>
                  <p className="font-semibold">{pick(t.doctor.name, locale)}</p>
                  <p className="text-sm opacity-70">{pick(t.service, locale)} · <span dir="ltr" className="tabular">{t.reference}</span></p>
                </div>
              </div>
              <ul className="mt-5 space-y-2.5 text-[15px]">
                <li className="flex gap-2.5"><CalendarDays className="mt-0.5 size-4 shrink-0 opacity-60" aria-hidden />{fmtDate(t.serviceDate, locale)}</li>
                <li className="flex gap-2.5"><Clock3 className="mt-0.5 size-4 shrink-0 opacity-60" aria-hidden /><span className="tabular">{fmtTime(t.startAt, locale)}</span></li>
                <li className="flex gap-2.5"><MapPin className="mt-0.5 size-4 shrink-0 opacity-60" aria-hidden /><span>{pick(t.branch.name, locale)}{t.branch.address ? ` — ${t.branch.address}` : ''}</span></li>
                {t.branch.phone && <li className="flex gap-2.5"><Phone className="mt-0.5 size-4 shrink-0 opacity-60" aria-hidden /><a href={`tel:${t.branch.phone}`} dir="ltr" className="tabular underline-offset-2 hover:underline">{t.branch.phone}</a></li>}
              </ul>
              <p className="mt-5 rounded-xl bg-[var(--site-soft)] px-4 py-2.5 text-sm">{pick(STATUS[t.status], locale) || t.status}</p>
            </section>

            {q ? (
              <section className={`rounded-3xl p-6 text-center ${myTurn ? 'bg-[var(--site-gold)] text-[var(--site-ink)]' : 'bg-[var(--site-ink)] text-[var(--site-bg)]'}`} aria-live="polite">
                {myTurn ? (
                  <>
                    <p className="text-sm">{ar ? 'اتفضلي' : 'Please go in'}</p>
                    <p className="mt-1 text-3xl font-semibold">{ar ? 'جه دورك' : 'It’s your turn'}</p>
                    <p className="tabular mt-2 text-lg" dir="ltr">{q.myTicket}</p>
                  </>
                ) : (
                  <>
                    <p className="text-sm opacity-75">{ar ? 'رقم دورك' : 'Your number'}</p>
                    <p className="tabular mt-1 text-6xl font-semibold" dir="ltr">{q.myTicket}</p>
                    <p className="mt-2 text-sm opacity-75">{ar ? 'الدور الحالي' : 'Now serving'}: <span className="tabular" dir="ltr">{q.currentTicket ?? '—'}</span></p>
                    <div className="mt-6 grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-white/10 p-3"><p className="text-xs opacity-75">{ar ? 'قدامك' : 'Ahead of you'}</p><p className="tabular mt-1 text-2xl font-semibold">{q.patientsAhead}</p></div>
                      <div className="rounded-2xl bg-white/10 p-3"><p className="text-xs opacity-75">{ar ? 'الوقت المتوقع' : 'Estimated wait'}</p><p className="tabular mt-1 text-2xl font-semibold">{q.paused ? (ar ? 'متوقف' : 'Paused') : q.estimatedWaitMinutes != null ? `~${q.estimatedWaitMinutes} ${ar ? 'د' : 'min'}` : '—'}</p></div>
                    </div>
                  </>
                )}
              </section>
            ) : t.isToday && ['BOOKED', 'CONFIRMED'].includes(t.status) ? (
              <section className="rounded-3xl bg-white/70 p-6 text-center text-[15px] ring-1 ring-[var(--site-ink)]/10">
                <Bell className="mx-auto size-6 text-[var(--site-gold)]" aria-hidden />
                <p className="mt-2">{ar ? 'أول ما توصلي وتسجلي في الاستقبال، رقم دورك هيظهر هنا ويتحدث لوحده.' : 'Once you arrive and check in at reception, your number appears here and updates by itself.'}</p>
              </section>
            ) : !t.isToday && ['BOOKED', 'CONFIRMED'].includes(t.status) ? (
              <p className="px-2 text-center text-sm opacity-70">{ar ? 'افتحي الصفحة دي يوم الكشف عشان تتابعي دورك.' : 'Open this page on the day to follow the queue.'}</p>
            ) : null}
            <p className="text-center text-xs opacity-50">{ar ? 'الصفحة دي مفيهاش أي بيانات طبية.' : 'This page holds no medical information.'}</p>
          </div>
        )}
      </main>
      {slug && <SiteFooter slug={slug} />}
    </div>
  );
}

/** "Follow your queue" entry in the site menu: booking number + phone → the tracking page. */
export function TrackLookup({ slug }: { slug: string }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const router = useRouter();
  const [reference, setReference] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await apiFetch<{ trackToken: string }>(`/public/clinics/${slug}/track-lookup`, { method: 'POST', kind: null, body: { reference: reference.trim(), phone } });
      router.push(`/${locale}/t/${r.trackToken}`);
    } catch (x) {
      setErr(x instanceof ApiError && x.code === 'BOOKING_NOT_FOUND'
        ? (ar ? 'مفيش حجز بالرقم والتليفون دول. اتأكدي منهم.' : 'No booking matches this number and phone.')
        : x instanceof ApiError && x.code === 'TOO_MANY_REQUESTS' ? (ar ? 'محاولات كتير. جربي بعد شوية.' : 'Too many attempts. Try again later.')
          : x instanceof ApiError && x.code === 'VALIDATION_FAILED' ? (ar ? 'رقم الحجز بيبدأ بـ BK- وبعده 6 حروف وأرقام.' : 'The booking number looks like BK-XXXXXX.')
            : (ar ? 'حصلت مشكلة. جربي تاني.' : 'Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const input = 'h-12 w-full rounded-xl border border-[var(--site-ink)]/20 bg-white px-4 text-[15px] outline-none focus:border-[var(--site-ink)]';
  return (
    <div className="min-h-dvh pb-16 md:pb-0" style={siteStyle(slug)}>
      <SiteHeader slug={slug} current="track" />
      <main className="mx-auto max-w-md px-5 py-12">
        <h1 className="text-3xl font-semibold">{ar ? 'تابعي دورك' : 'Follow your queue'}</h1>
        <p className="mt-2 opacity-75">{ar ? 'اكتبي رقم الحجز والتليفون اللي حجزتي بيه.' : 'Enter your booking number and the phone you booked with.'}</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <label className="block text-sm font-medium">{ar ? 'رقم الحجز' : 'Booking number'}
            <input className={`${input} tabular mt-1.5 uppercase`} dir="ltr" required placeholder="BK-XXXXXX" value={reference} onChange={(e) => setReference(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">{ar ? 'رقم التليفون' : 'Phone'}
            <input className={`${input} tabular mt-1.5`} dir="ltr" inputMode="tel" autoComplete="tel" required placeholder="01xxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          {err && <p role="alert" className="text-sm text-[#a8402f]">{err}</p>}
          <button type="submit" disabled={busy} className="h-12 w-full rounded-full bg-[var(--site-ink)] font-medium text-white disabled:opacity-60">{busy ? '…' : ar ? 'تابعي' : 'Continue'}</button>
        </form>
        <p className="mt-10 text-center text-sm opacity-70">{ar ? 'لسه ما حجزتيش؟' : 'Not booked yet?'}</p>
        <div className="mt-3 flex justify-center"><BookButton slug={slug} small /></div>
      </main>
      <SiteFooter slug={slug} />
    </div>
  );
}
