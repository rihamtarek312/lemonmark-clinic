'use client';
import { MapPin, Plus } from 'lucide-react';
import type { PublicClinic, PublicDoctor } from '@lm/shared';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { pick } from '@/lib/utils';
import { SITES } from '@/content/sites';
import type { SiteContent } from '@/content/sites/dromaraboali';
import { BookButton, SiteFooter, SiteHeader, siteStyle, SocialLinks } from './site-shell';

const DAYS_AR = ['', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const DAYS_EN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ORDER = [6, 7, 1, 2, 3, 4, 5]; // Egyptian week starts on Saturday

export function hourLabel(hhmm: string, ar: boolean) {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = h % 12 || 12;
  const mm = m ? `:${String(m).padStart(2, '0')}` : '';
  return ar ? `${h12}${mm} ${h < 12 ? 'ص' : 'م'}` : `${h12}${mm} ${h < 12 ? 'am' : 'pm'}`;
}

export function ClinicHome({ slug }: { slug: string }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const s = SITES[slug] as SiteContent;
  const clinic = useAsync(() => apiFetch<PublicClinic>(`/public/clinics/${slug}`, { kind: null }), [slug]);
  const doctors = useAsync(() => apiFetch<PublicDoctor[]>(`/public/clinics/${slug}/doctors`, { kind: null }), [slug]);
  const L = (t: { ar: string; en: string }) => pick(t, locale);

  return (
    <div style={siteStyle(slug)} className="min-h-dvh pb-16 md:pb-0">
      <SiteHeader slug={slug} current="about" />

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-12 md:grid-cols-[1.1fr_0.9fr] md:pt-20">
        <div>
          <p className="text-[13px] font-medium tracking-wide text-[var(--site-gold)]">{L(s.tagline)}</p>
          <h1 className="mt-3 text-4xl font-semibold leading-tight md:text-5xl">{L(s.hero.title)}</h1>
          <p className="mt-5 max-w-xl text-[17px] leading-8 opacity-80">{L(s.hero.text)}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <BookButton slug={slug} />
            <a href={s.links.whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center rounded-full border border-[var(--site-ink)]/25 px-6 text-[15px] hover:bg-[var(--site-soft)]">
              {ar ? 'كلمينا واتساب' : 'WhatsApp us'}
            </a>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-sm">
          <div className="absolute -inset-3 rounded-[2rem] border border-[var(--site-gold)]/50" aria-hidden />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.photo} alt={L(s.name)} width={480} height={480} className="relative aspect-square w-full rounded-[1.75rem] object-cover" />
        </div>
      </section>

      {/* Areas of care */}
      <section id="care" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
        <h2 className="text-3xl font-semibold">{ar ? 'نقدر نساعدك في إيه؟' : 'How can we help you?'}</h2>
        <p className="mt-3 max-w-2xl opacity-75">{ar ? 'نصيحة واضحة، خطة علاج لحالتك، ومتابعة مباشرة مع نفس الدكتور.' : 'Clear advice, an individual plan, and direct follow-up with the same doctor.'}</p>
        <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-[var(--site-ink)]/10 bg-[var(--site-ink)]/10 sm:grid-cols-2 lg:grid-cols-3">
          {s.areas.map((a, i) => (
            <article key={a.title.en} className="bg-[var(--site-bg)] p-7">
              <p className="tabular text-sm text-[var(--site-gold)]">0{i + 1}</p>
              <p className="mt-3 text-sm opacity-60">{L(a.quote)}</p>
              <h3 className="mt-1 text-lg font-semibold">{L(a.title)}</h3>
              <p className="mt-2 text-[15px] leading-7 opacity-75">{L(a.text)}</p>
            </article>
          ))}
          <article className="flex flex-col justify-between bg-[var(--site-soft)] p-7">
            <div>
              <h3 className="text-lg font-semibold">{L(s.genderSelection.title)}</h3>
              <p className="mt-2 text-[15px] leading-7 opacity-75">{L(s.genderSelection.text)}</p>
            </div>
          </article>
        </div>
      </section>

      {/* Qualifications */}
      <section id="about" className="scroll-mt-20 bg-white/50">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold">{ar ? 'المؤهلات والخبرات' : 'Qualifications and experience'}</h2>
          <ul className="mt-10 grid gap-4 md:grid-cols-2">
            {s.credentials.map((c) => (
              <li key={c.title.en} className="flex gap-3 rounded-2xl border border-[var(--site-ink)]/10 bg-[var(--site-bg)] px-6 py-5">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[var(--site-gold)]" aria-hidden />
                <div>
                  <p className="font-medium">{L(c.title)}</p>
                  <p className="mt-1 text-sm opacity-70">{L(c.sub)}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* No-needle IVF */}
      <section className="bg-[var(--site-ink)] text-[var(--site-bg)]">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-2 md:items-center">
          <div>
            <p className="text-[13px] font-medium tracking-wide text-[var(--site-gold)]">{L(s.noNeedle.eyebrow)}</p>
            <h2 className="mt-3 text-3xl font-semibold leading-snug">{L(s.noNeedle.title)}</h2>
            <p className="mt-4 leading-8 opacity-80">{L(s.noNeedle.text)}</p>
          </div>
          <ol className="grid gap-3">
            {s.noNeedle.steps.map((st, i) => (
              <li key={st.en} className="flex items-center gap-4 rounded-xl border border-white/15 px-5 py-4">
                <span className="tabular grid size-8 shrink-0 place-items-center rounded-full bg-[var(--site-gold)] text-sm font-semibold text-[var(--site-ink)]">{i + 1}</span>
                <span>{L(st)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Stats */}
      <section className="mx-auto grid max-w-6xl grid-cols-2 gap-8 px-5 py-16 text-center md:grid-cols-4">
        {s.stats.map((x) => (
          <div key={x.label.en}>
            <p className="tabular text-4xl font-semibold" dir="ltr">{x.value}</p>
            <p className="mt-1 text-sm opacity-70">{L(x.label)}</p>
          </div>
        ))}
      </section>

      {/* Stories */}
      <section className="bg-white/50">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold">{ar ? 'آراء المرضى' : 'What patients say'}</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {s.stories.map((st) => (
              <figure key={st.who.en} className="flex flex-col justify-between rounded-2xl border border-[var(--site-ink)]/10 bg-[var(--site-bg)] p-7">
                <blockquote className="text-[17px] leading-8">“{L(st.quote)}”</blockquote>
                <figcaption className="mt-6 text-sm text-[var(--site-gold)]">{L(st.who)}</figcaption>
              </figure>
            ))}
          </div>
          <p className="mt-6 text-xs opacity-60">{L(s.storiesNote)}</p>
        </div>
      </section>

      {/* Clinics */}
      <section id="clinics" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
        <h2 className="text-3xl font-semibold">{ar ? 'العيادات والمواعيد' : 'Clinics and hours'}</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {(clinic.data?.branches ?? []).map((b) => {
            const hours = (doctors.data ?? []).flatMap((d) => d.workdays).filter((w) => w.branchId === b.id && w.startTime)
              .sort((x, y) => ORDER.indexOf(x.weekday) - ORDER.indexOf(y.weekday));
            return (
              <article key={b.id} className="flex flex-col rounded-2xl border border-[var(--site-ink)]/10 bg-white/60 p-7">
                <h3 className="text-lg font-semibold">{pick(b.name, locale)}</h3>
                {b.address && <p className="mt-2 flex gap-2 text-sm leading-6 opacity-75"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{b.address}</p>}
                <ul className="mt-5 space-y-1.5 text-sm">
                  {hours.map((h) => (
                    <li key={`${h.weekday}${h.startTime}`} className="flex justify-between gap-3">
                      <span>{(ar ? DAYS_AR : DAYS_EN)[h.weekday]}</span>
                      <span className="tabular opacity-75">{hourLabel(h.startTime!, ar)} – {hourLabel(h.endTime!, ar)}</span>
                    </li>
                  ))}
                </ul>
                <BookButton slug={slug} small className="mt-6 self-start" />
              </article>
            );
          })}
          {!clinic.data && [0, 1, 2].map((i) => <div key={i} className="h-56 animate-pulse rounded-2xl bg-[var(--site-soft)]" />)}
        </div>
        <div className="mt-8 rounded-2xl bg-[var(--site-soft)] p-7">
          <h3 className="font-semibold">{L(s.international.title)} · {ar ? 'كشف أونلاين' : 'Online consultations'}</h3>
          <p className="mt-2 text-[15px] leading-7 opacity-80">
            {L(s.international.text)} {ar ? 'الكشف الأونلاين متاح طول الأسبوع ما عدا الجمعة، والحجز بالتليفون أو واتساب.' : 'Online consultations run all week except Friday; book by phone or WhatsApp.'}
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
        <h2 className="text-3xl font-semibold">{ar ? 'قبل زيارتك' : 'Before you visit'}</h2>
        <div className="mt-8 divide-y divide-[var(--site-ink)]/10 border-y border-[var(--site-ink)]/10">
          {s.faq.map((f) => (
            <details key={f.q.en} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {L(f.q)}<Plus className="size-5 shrink-0 transition group-open:rotate-45" aria-hidden />
              </summary>
              <p className="mt-3 leading-7 opacity-75">{L(f.a)}</p>
            </details>
          ))}
        </div>
        <div className="mt-12 flex flex-col items-center gap-5 text-center">
          <p className="text-2xl font-semibold">{ar ? 'ابدئي بخطوة بسيطة.' : 'Start with a conversation.'}</p>
          <BookButton slug={slug} />
          <SocialLinks slug={slug} />
        </div>
      </section>

      <SiteFooter slug={slug} />
    </div>
  );
}
