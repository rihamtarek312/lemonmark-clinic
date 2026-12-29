'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bell, Check, Clock3, Droplets, MapPin, MessageCircle, Phone, Plus, Syringe, Waves, Zap } from 'lucide-react';
import type { PublicClinic, PublicDoctor, PublicService } from '@lm/shared';
import { SITES } from '@/content/sites';
import type { lava as LavaSite } from '@/content/sites/lava';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { cn, pick } from '@/lib/utils';
import { CountUp, Photo, Reveal } from './reveal';
import { SiteFooter, SiteHeader, siteStyle } from './site-shell';
import { hourLabel } from './clinic-home';

type Site = typeof LavaSite;
const ICONS: Record<string, typeof Zap> = { Laser: Zap, 'Derma & aesthetics': Syringe, 'Skin care': Droplets, 'Body contouring': Waves };
const DAYS_AR = ['', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const DAYS_EN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Home page for a laser and aesthetics clinic: photo hero with a booking bar, categories, steps, branches. */
export function AestheticHome({ slug }: { slug: string }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const s = SITES[slug] as unknown as Site;
  const L = (t: { ar: string; en: string }) => pick(t, locale);
  const clinic = useAsync(() => apiFetch<PublicClinic>(`/public/clinics/${slug}`, { kind: null }), [slug]);
  const doctors = useAsync(() => apiFetch<PublicDoctor[]>(`/public/clinics/${slug}/doctors`, { kind: null }), [slug]);
  const services = useAsync(() => apiFetch<PublicService[]>(`/public/clinics/${slug}/services`, { kind: null }), [slug]);
  const branches = clinic.data?.branches ?? [];
  const byCategory = useMemo(() => {
    const m = new Map<string, PublicService[]>();
    for (const x of services.data ?? []) { const k = x.category?.en ?? ''; m.set(k, [...(m.get(k) ?? []), x]); }
    return m;
  }, [services.data]);

  return (
    <div style={siteStyle(slug)} className="min-h-dvh pb-16 md:pb-0">
      <SiteHeader slug={slug} current="about" />
      <SideBookTab slug={slug} />

      {/* Hero */}
      <section className="relative">
        <Photo src={s.photos.hero} alt={L(s.name)} empty="bg-[var(--site-ink)]" imgClassName="site-kenburns" className="h-[78vh] min-h-[520px] w-full">
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-black/10" aria-hidden />
          <div className="relative mx-auto flex h-full max-w-6xl flex-col justify-end px-5 pb-36 text-white md:pb-40">
            <Reveal><p className="inline-flex rounded-full bg-white/15 px-4 py-1.5 text-[13px] backdrop-blur">{L(s.tagline)}</p></Reveal>
            <Reveal delay={120}><h1 className="mt-5 max-w-3xl text-5xl font-semibold leading-[1.15] md:text-7xl">{L(s.hero.title)}</h1></Reveal>
            <Reveal delay={240}><p className="mt-5 max-w-xl text-lg leading-8 text-white/85">{L(s.hero.text)}</p></Reveal>
          </div>
        </Photo>
        <div className="relative z-10 mx-auto -mt-24 max-w-5xl px-5">
          <Reveal delay={350}><BookingBar slug={slug} branches={branches} categories={[...byCategory.keys()].filter(Boolean)} site={s} /></Reveal>
        </div>
      </section>

      {/* Moving strip of services */}
      <div className="mt-16 overflow-hidden border-y border-[var(--site-ink)]/10 py-5" aria-hidden>
        <div className="site-marquee flex w-max gap-10 whitespace-nowrap text-2xl font-medium text-[var(--site-ink)]/80 md:text-3xl">
          {[0, 1].map((k) => (services.data ?? []).map((x) => (
            <span key={`${k}${x.id}`} className="flex items-center gap-10">{L(x.name)}<span className="size-2 rounded-full bg-[var(--site-gold)]" /></span>
          )))}
        </div>
      </div>

      {/* About */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-24 md:grid-cols-2">
        <div>
          <Reveal><Eyebrow>{ar ? 'من نحن' : 'About us'}</Eyebrow></Reveal>
          <Reveal delay={80}><h2 className="mt-4 text-3xl font-semibold leading-snug md:text-4xl">{L(s.about.title)}</h2></Reveal>
          <Reveal delay={160}><p className="mt-5 text-[17px] leading-8 opacity-75">{L(s.about.text)}</p></Reveal>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {s.about.pillars.map((p, i) => (
              <Reveal as="li" key={p.en} delay={220 + i * 80} className="flex items-center gap-3 rounded-2xl bg-[var(--site-soft)] px-4 py-3 text-[15px]">
                <Check className="size-4 shrink-0 text-[var(--site-ink)]" aria-hidden />{L(p)}
              </Reveal>
            ))}
          </ul>
        </div>
        <div className="relative h-[460px]">
          <Reveal className="absolute inset-y-0 end-0 w-[62%]"><Photo src={s.photos.clinic} alt={L(s.name)} className="size-full rounded-[40px]" /></Reveal>
          <Reveal delay={200} className="absolute bottom-0 start-0 h-[62%] w-[52%]"><Photo src={s.photos.skin} alt={L(s.name)} className="size-full rounded-[40px] ring-8 ring-white" /></Reveal>
          <Reveal delay={350} className="absolute start-[8%] top-6 rounded-3xl bg-white px-5 py-4 shadow-[0_20px_50px_-25px_rgba(0,0,0,.35)]">
            <p className="text-3xl font-semibold text-[var(--site-ink)]"><CountUp to={3} /></p>
            <p className="text-sm opacity-70">{ar ? 'فروع لخدمتك' : 'branches for you'}</p>
          </Reveal>
        </div>
      </section>

      {/* Categories */}
      <section id="care" className="mx-auto max-w-6xl scroll-mt-24 px-5 pt-24">
        <Reveal><Eyebrow>{ar ? 'خدماتنا' : 'Our services'}</Eyebrow></Reveal>
        <Reveal delay={80}><h2 className="mt-4 max-w-2xl text-3xl font-semibold leading-snug md:text-4xl">{ar ? 'كل اللي بشرتك محتاجاه، في مكان واحد.' : 'Everything your skin needs, in one place.'}</h2></Reveal>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {s.areas.map((a, i) => {
            const Icon = ICONS[a.key] ?? Zap;
            return (
              <Reveal key={a.key} delay={i * 110}>
                <Link href={`/${locale}/book/${slug}?category=${encodeURIComponent(a.key)}`} className="group block">
                  <Photo src={s.photos[a.photo as keyof Site['photos']]} alt={L(a.title)} className="aspect-[3/4] rounded-[28px] transition duration-500 group-hover:-translate-y-1">
                    {(photo) => (<>
                    {photo && <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-transparent" aria-hidden />}
                    <div className={cn('absolute inset-x-0 bottom-0 p-6', photo ? 'text-white' : 'text-[var(--site-ink)]')}>
                      <Icon className="size-6 opacity-90" aria-hidden />
                      <h3 className="mt-3 text-xl font-semibold">{L(a.title)}</h3>
                      <p className="mt-1.5 text-sm leading-6 opacity-80">{L(a.text)}</p>
                      <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium opacity-0 transition duration-500 group-hover:opacity-100">{ar ? 'احجزي' : 'Book'}<ArrowLeft className="size-4 ltr:rotate-180" aria-hidden /></span>
                    </div>
                    </>)}
                  </Photo>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* All services: category tabs and a card per service */}
      <ServicesTabs slug={slug} site={s} byCategory={byCategory} />

      {/* Steps */}
      <section className="mt-24 bg-[var(--site-ink)] text-white">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <Reveal><Eyebrow dark>{ar ? 'إزاي بنشتغل' : 'How it works'}</Eyebrow></Reveal>
          <Reveal delay={80}><h2 className="mt-4 text-3xl font-semibold md:text-4xl">{ar ? 'من الحجز للنتيجة، خطوة بخطوة.' : 'From booking to results, step by step.'}</h2></Reveal>
          <ol className="relative mt-14 grid gap-10 md:grid-cols-4">
            <span className="absolute inset-x-0 top-5 hidden h-px bg-white/15 md:block" aria-hidden />
            {s.steps.map((st, i) => (
              <Reveal as="li" key={st.title.en} delay={i * 140} className="relative">
                <span className="tabular relative grid size-10 place-items-center rounded-full bg-white text-sm font-semibold text-[var(--site-ink)]">{i + 1}</span>
                <h3 className="mt-5 text-lg font-semibold">{L(st.title)}</h3>
                <p className="mt-2 text-[15px] leading-7 text-white/70">{L(st.text)}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* Numbers */}
      <section className="mx-auto grid max-w-6xl grid-cols-2 gap-8 px-5 pt-20 text-center md:grid-cols-4">
        {s.stats.map((x, i) => (
          <Reveal key={x.label.en} delay={i * 100}>
            <p className="text-4xl font-semibold text-[var(--site-ink)] md:text-5xl" dir="ltr"><CountUp to={x.value} suffix={x.suffix} /></p>
            <p className="mt-2 text-sm opacity-70">{L(x.label)}</p>
          </Reveal>
        ))}
      </section>

      {/* Booking and queue tracking */}
      <section className="mx-auto max-w-6xl px-5 pt-24">
        <div className="grid items-center gap-10 overflow-hidden rounded-[40px] bg-[var(--site-soft)] p-8 md:grid-cols-2 md:p-14">
          <div>
            <Reveal><Eyebrow dark={false}>{ar ? 'من موبايلك' : 'From your phone'}</Eyebrow></Reveal>
            <Reveal delay={80}><h2 className="mt-4 text-3xl font-semibold leading-snug md:text-4xl">{ar ? 'احجزي وتابعي دورك من غير ما تستني.' : 'Book and follow your turn — no waiting around.'}</h2></Reveal>
            <Reveal delay={160}><p className="mt-4 leading-8 opacity-75">{ar ? 'بعد الحجز بيوصلك لينك خاص بيكي. يوم الجلسة بيوريكي رقمك، وقدامك كام، والوقت المتوقع، وبيتحدث لوحده.' : 'After booking you get your own link. On the day it shows your number, how many are ahead and the expected time — updating by itself.'}</p></Reveal>
            <Reveal delay={240} className="mt-8 flex flex-wrap gap-3">
              <Link href={`/${locale}/book/${slug}`} className="inline-flex h-12 items-center rounded-full bg-[var(--site-ink)] px-7 text-[15px] font-medium text-white">{ar ? 'احجزي دلوقتي' : 'Book now'}</Link>
              <Link href={`/${locale}/track/${slug}`} className="inline-flex h-12 items-center rounded-full border border-[var(--site-ink)]/20 bg-white px-7 text-[15px]">{ar ? 'تابعي دورك' : 'Follow your turn'}</Link>
            </Reveal>
          </div>
          <Reveal delay={200} className="mx-auto w-full max-w-[300px]">
            <div className="rounded-[44px] border-[10px] border-[var(--site-ink)] bg-white p-5 shadow-[0_40px_80px_-40px_rgba(0,0,0,.5)]">
              <p className="text-xs opacity-60">{L(s.name)} · {ar ? 'سيدي بشر' : 'Sidi Bishr'}</p>
              <p className="mt-4 text-center text-xs opacity-60">{ar ? 'رقم دورك' : 'Your number'}</p>
              <p className="tabular text-center text-6xl font-semibold text-[var(--site-ink)]" dir="ltr">A-07</p>
              <div className="mt-5 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-2xl bg-[var(--site-soft)] p-3"><p className="text-[11px] opacity-60">{ar ? 'قدامك' : 'Ahead'}</p><p className="tabular text-xl font-semibold">3</p></div>
                <div className="rounded-2xl bg-[var(--site-soft)] p-3"><p className="text-[11px] opacity-60">{ar ? 'المتوقع' : 'Wait'}</p><p className="tabular text-xl font-semibold">~25</p></div>
              </div>
              <p className="mt-4 flex items-center justify-center gap-1.5 text-xs opacity-60"><Bell className="size-3.5" aria-hidden />{ar ? 'بيتحدث لوحده' : 'Updates live'}</p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Why + clinic photo */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-24 md:grid-cols-2">
        <Reveal><Photo src={s.photos.clinic} alt={L(s.name)} className="aspect-[4/5] rounded-[36px] md:rounded-[48px]" /></Reveal>
        <div>
          <Reveal><Eyebrow>{ar ? 'ليه لافا' : 'Why Lava'}</Eyebrow></Reveal>
          <Reveal delay={80}><h2 className="mt-4 text-3xl font-semibold leading-snug md:text-4xl">{ar ? 'نتيجة طبيعية، بإيد متخصصة.' : 'Natural results, in expert hands.'}</h2></Reveal>
          <ul className="mt-10 space-y-7">
            {s.why.map((w, i) => (
              <Reveal as="li" key={w.title.en} delay={150 + i * 120} className="flex gap-4">
                <span className="mt-1 grid size-9 shrink-0 place-items-center rounded-full border border-[var(--site-ink)]/25 text-[var(--site-ink)]"><Plus className="size-4" aria-hidden /></span>
                <div><h3 className="font-semibold">{L(w.title)}</h3><p className="mt-1 leading-7 opacity-70">{L(w.text)}</p></div>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {/* Branches */}
      <section id="clinics" className="scroll-mt-24 bg-[var(--site-soft)]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <Reveal><Eyebrow>{ar ? 'فروعنا' : 'Our branches'}</Eyebrow></Reveal>
          <Reveal delay={80}><h2 className="mt-4 text-3xl font-semibold md:text-4xl">{ar ? 'أقرب فرع ليكي.' : 'The branch nearest you.'}</h2></Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {branches.map((b, i) => {
              const days = (doctors.data ?? []).flatMap((d) => d.workdays).filter((w) => w.branchId === b.id && w.startTime);
              const open = [...new Set(days.map((w) => w.weekday))];
              const closed = [1, 2, 3, 4, 5, 6, 7].filter((d) => !open.includes(d));
              const h = days[0];
              const phone = b.phone?.replace(/\D/g, '');
              return (
                <Reveal as="article" key={b.id} delay={i * 120} className="flex flex-col rounded-[28px] bg-white p-7 transition duration-500 hover:-translate-y-1 hover:shadow-[0_20px_50px_-30px_rgba(0,0,0,.35)]">
                  <h3 className="text-xl font-semibold">{pick(b.name, locale)}</h3>
                  {b.address && <p className="mt-3 flex gap-2 text-sm leading-6 opacity-75"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{b.address}</p>}
                  {h && (
                    <p className="mt-3 flex gap-2 text-sm opacity-75">
                      <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>{ar ? 'يوميًا' : 'Daily'} <span className="tabular">{hourLabel(h.startTime!, ar)} – {hourLabel(h.endTime!, ar)}</span>{closed.length > 0 && ` · ${ar ? 'إجازة' : 'closed'} ${closed.map((d) => (ar ? DAYS_AR : DAYS_EN)[d]).join('، ')}`}</span>
                    </p>
                  )}
                  <div className="mt-6 flex flex-wrap gap-2 pt-2">
                    <Link href={`/${locale}/book/${slug}?branch=${b.id}`} className="inline-flex h-10 items-center rounded-full bg-[var(--site-ink)] px-5 text-sm font-medium text-white">{ar ? 'احجزي في الفرع ده' : 'Book here'}</Link>
                    {phone && <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="grid size-10 place-items-center rounded-full border border-[var(--site-ink)]/15 hover:bg-[var(--site-soft)]"><MessageCircle className="size-4" aria-hidden /></a>}
                    {b.phone && <a href={`tel:${b.phone}`} aria-label={ar ? 'اتصلي' : 'Call'} className="grid size-10 place-items-center rounded-full border border-[var(--site-ink)]/15 hover:bg-[var(--site-soft)]"><Phone className="size-4" aria-hidden /></a>}
                    {b.address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.address}`)}`} target="_blank" rel="noopener noreferrer" aria-label={ar ? 'الخريطة' : 'Map'} className="grid size-10 place-items-center rounded-full border border-[var(--site-ink)]/15 hover:bg-[var(--site-soft)]"><MapPin className="size-4" aria-hidden /></a>}
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-5 py-24">
        <Reveal><h2 className="text-3xl font-semibold">{ar ? 'أسئلة بتتكرر' : 'Common questions'}</h2></Reveal>
        <div className="mt-8 divide-y divide-[var(--site-ink)]/10 border-y border-[var(--site-ink)]/10">
          {s.faq.map((f, i) => (
            <Reveal key={f.q.en} delay={i * 80}>
              <details className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">{L(f.q)}<Plus className="size-5 shrink-0 transition duration-300 group-open:rotate-45" aria-hidden /></summary>
                <p className="mt-3 leading-7 opacity-75">{L(f.a)}</p>
              </details>
            </Reveal>
          ))}
        </div>
      </section>

      <SiteFooter slug={slug} />
    </div>
  );
}

/** Category tabs (Laser, Derma…) with a card for each service: line, duration and a booking link. */
function ServicesTabs({ slug, site, byCategory }: { slug: string; site: Site; byCategory: Map<string, PublicService[]> }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [tab, setTab] = useState(site.areas[0].key);
  const list = byCategory.get(tab) ?? [];
  return (
    <section className="mx-auto max-w-6xl px-5 pt-20">
      <Reveal className="flex gap-2 overflow-x-auto pb-2" >
        <div role="tablist" className="flex gap-2">
          {site.areas.map((a) => (
            <button key={a.key} role="tab" aria-selected={tab === a.key} onClick={() => setTab(a.key)}
              className={cn('inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-5 text-sm transition', tab === a.key ? 'border-[var(--site-ink)] bg-[var(--site-ink)] text-white' : 'border-[var(--site-ink)]/15 hover:border-[var(--site-ink)]/40')}>
              {pick(a.title, locale)}<span className={cn('tabular rounded-full px-2 text-xs', tab === a.key ? 'bg-white/20' : 'bg-[var(--site-soft)]')}>{(byCategory.get(a.key) ?? []).length}</span>
            </button>
          ))}
        </div>
      </Reveal>
      <div key={tab} className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((x, i) => {
          const Icon = ICONS[tab] ?? Zap;
          const line = site.serviceText[x.name.en];
          return (
            <Reveal key={x.id} delay={i * 60}>
              <Link href={`/${locale}/book/${slug}?category=${encodeURIComponent(tab)}&service=${x.id}`} className="group flex h-full flex-col rounded-[24px] border border-[var(--site-ink)]/10 bg-white p-6 transition duration-500 hover:-translate-y-1 hover:border-[var(--site-ink)]/25 hover:shadow-[0_24px_50px_-30px_rgba(0,0,0,.35)]">
                <span className="grid size-11 place-items-center rounded-2xl bg-[var(--site-soft)] text-[var(--site-ink)] transition duration-500 group-hover:bg-[var(--site-ink)] group-hover:text-white"><Icon className="size-5" aria-hidden /></span>
                <h3 className="mt-5 text-lg font-semibold">{pick(x.name, locale)}</h3>
                {line && <p className="mt-2 flex-1 text-[15px] leading-7 opacity-70">{pick(line, locale)}</p>}
                <span className="mt-5 flex items-center justify-between text-sm">
                  <span className="opacity-60"><span className="tabular">{x.durationMinutes}</span> {ar ? 'دقيقة' : 'min'}</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--site-ink)]">{ar ? 'احجزي' : 'Book'}<ArrowLeft className="size-4 transition-transform duration-300 group-hover:-translate-x-1 ltr:rotate-180 ltr:group-hover:translate-x-1" aria-hidden /></span>
                </span>
              </Link>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

function Eyebrow({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <span className={cn('inline-flex rounded-full px-4 py-1.5 text-[13px] font-medium', dark ? 'bg-white/10 text-white' : 'bg-[var(--site-soft)] text-[var(--site-ink)]')}>{children}</span>;
}

/** Hero booking bar: branch + category, then straight into booking with both chosen. */
function BookingBar({ slug, branches, categories, site }: { slug: string; branches: PublicClinic['branches']; categories: string[]; site: Site }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [branch, setBranch] = useState('');
  const [category, setCategory] = useState('');
  const label = (k: string) => { const a = site.areas.find((x) => x.key === k); return a ? pick(a.title, locale) : k; };
  const q = new URLSearchParams({ ...(branch ? { branch } : {}), ...(category ? { category } : {}) }).toString();
  const sel = 'h-12 w-full appearance-none rounded-2xl border border-[var(--site-ink)]/10 bg-[var(--site-soft)]/60 px-4 text-[15px] outline-none focus:border-[var(--site-ink)]/40';
  return (
    <div className="grid gap-3 rounded-[28px] bg-white p-4 shadow-[0_30px_80px_-40px_rgba(0,0,0,.45)] ring-1 ring-black/5 md:grid-cols-[1fr_1fr_auto] md:p-5">
      <label className="block text-xs font-medium opacity-70">{ar ? 'الفرع' : 'Branch'}
        <select className={cn(sel, 'mt-1.5')} value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">{ar ? 'اختاري الفرع' : 'Choose a branch'}</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{pick(b.name, locale)}</option>)}
        </select>
      </label>
      <label className="block text-xs font-medium opacity-70">{ar ? 'القسم' : 'Category'}
        <select className={cn(sel, 'mt-1.5')} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{ar ? 'اختاري القسم' : 'Choose a category'}</option>
          {categories.map((k) => <option key={k} value={k}>{label(k)}</option>)}
        </select>
      </label>
      <Link href={`/${locale}/book/${slug}${q ? `?${q}` : ''}`} className="inline-flex h-12 items-center justify-center gap-2 self-end rounded-2xl bg-[var(--site-ink)] px-8 text-[15px] font-medium text-white transition hover:opacity-90">
        {ar ? 'احجزي ميعاد' : 'Book a visit'}<ArrowLeft className="size-4 ltr:rotate-180" aria-hidden />
      </Link>
    </div>
  );
}

/** Fixed "Book now" tab on the screen edge (desktop), like a sticky ribbon. */
function SideBookTab({ slug }: { slug: string }) {
  const { locale } = useI18n();
  return (
    <Link href={`/${locale}/book/${slug}`} className="fixed top-1/2 z-30 hidden -translate-y-1/2 rounded-s-2xl bg-[var(--site-ink)] px-3 py-5 text-sm font-semibold text-white shadow-lg transition hover:px-4 ltr:right-0 rtl:left-0 rtl:rounded-e-2xl rtl:rounded-s-none md:block [writing-mode:vertical-rl]">
      {locale === 'ar' ? 'احجزي الآن' : 'Book now'}
    </Link>
  );
}
