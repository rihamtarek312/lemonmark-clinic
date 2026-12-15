'use client';
import { use } from 'react';
import type { PublicClinic } from '@lm/shared';
import { apiFetch } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { usePublicQueue } from '@/lib/queue-socket';
import { fmtNumber, pick } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';

/**
 * Waiting-room screen. Receives ticket numbers only — never names, services or medical details.
 * Shows both languages so one screen serves every patient.
 */
export default function DisplayPage({ params }: { params: Promise<{ slug: string; doctorId: string }> }) {
  const { slug, doctorId } = use(params);
  const { locale } = useI18n();
  const clinic = useAsync(() => apiFetch<PublicClinic>(`/public/clinics/${slug}`, { kind: null }), [slug]);
  const { snap, status } = usePublicQueue(slug, doctorId);

  return (
    <main className="flex min-h-dvh flex-col bg-primary text-primary-fg">
      <header className="flex items-center justify-between px-10 py-6">
        <p className="text-2xl font-semibold">{clinic.data ? pick(clinic.data.name, locale) : ''}</p>
        <span className={`size-2.5 rounded-full ${status === 'live' ? 'bg-soft' : 'bg-danger'}`} aria-label={status} />
      </header>
      <section className="flex flex-1 flex-col items-center justify-center gap-6">
        <p className="text-3xl font-medium opacity-80">الدور الحالي · Now serving</p>
        <p className="tabular text-[clamp(7rem,22vw,18rem)] font-semibold leading-none" aria-live="assertive">{snap?.currentTicket ?? '—'}</p>
        {snap?.paused && <p className="rounded-md bg-surface/10 px-6 py-3 text-2xl">الطابور متوقف مؤقتًا · Queue paused</p>}
        {!!snap?.delayMinutes && !snap.paused && (
          <p className="rounded-md bg-surface/10 px-6 py-3 text-2xl">
            الطبيب متأخر حوالي {fmtNumber(snap.delayMinutes, 'ar')} دقيقة · Doctor delayed ~{snap.delayMinutes} min
          </p>
        )}
      </section>
      <footer className="flex items-center justify-between border-t border-surface/15 px-10 py-6 text-2xl">
        <span>في الانتظار · Waiting</span>
        <span className="tabular font-semibold">{snap ? snap.waitingCount : '—'}</span>
      </footer>
    </main>
  );
}
