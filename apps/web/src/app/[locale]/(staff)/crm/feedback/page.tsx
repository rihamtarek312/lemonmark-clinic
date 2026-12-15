'use client';
import { Star } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { EmptyState, Panel, Skeleton, Stat } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useFin } from '@/components/finance/i18n';

interface Fb { average: number | null; count: number; items: { id: string; rating: number; comment: string | null; createdAt: string }[] }

export default function FeedbackPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api } = useSession();
  const fb = useAsync(() => api<Fb>('/crm/feedback'), []);
  return (
    <>
      <PageHeader title={d.feedback} sub={d.feedbackNote} />
      {!fb.data ? <Skeleton className="h-40" /> : (
        <>
          <div className="mb-4 grid max-w-md grid-cols-2 gap-3">
            <Stat label={d.average} value={fb.data.average ? fb.data.average.toFixed(1) + ' / 5' : '—'} tone="primary" />
            <Stat label={d.ratings} value={fb.data.count} />
          </div>
          <Panel>
            {!fb.data.items.length ? <EmptyState title="—" /> : (
              <ul className="divide-y divide-line">
                {fb.data.items.map((x) => (
                  <li key={x.id} className="p-4">
                    <div className="flex items-center gap-1" aria-label={`${x.rating} / 5`}>
                      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={n <= x.rating ? 'h-4 w-4 fill-primary text-primary' : 'h-4 w-4 text-line-strong'} />)}
                      <span className="ms-2 text-xs text-muted">{new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }).format(new Date(x.createdAt))}</span>
                    </div>
                    {x.comment && <p className="mt-1 text-sm">{x.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
