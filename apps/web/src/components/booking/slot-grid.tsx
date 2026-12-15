'use client';
import type { Slot } from '@lm/shared';
import { EmptyState, ErrorNote, Skeleton } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { cn, fmtTime } from '@/lib/utils';

export function SlotGrid({ slots, loading, error, value, onChange, onRetry }: { slots: Slot[] | null; loading: boolean; error: boolean; value: string | null; onChange: (s: Slot) => void; onRetry?: () => void }) {
  const { t, locale } = useI18n();
  if (loading && !slots) return <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>;
  if (error) return <ErrorNote message={t.common.error} onRetry={onRetry} retryLabel={t.common.retry} />;
  if (!slots?.length) return <EmptyState title={t.booking.noSlots} />;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="radiogroup" aria-label={t.booking.slot}>
      {slots.map((s) => (
        <button
          key={s.startAt}
          role="radio"
          aria-checked={value === s.startAt}
          onClick={() => onChange(s)}
          className={cn(
            'tabular h-9 rounded-md border border-line-strong bg-surface text-sm hover:border-secondary',
            value === s.startAt && 'border-primary bg-primary text-primary-fg hover:border-primary',
          )}
        >
          {fmtTime(s.startAt, locale)}
        </button>
      ))}
    </div>
  );
}

/** Next N days as YYYY-MM-DD chips (clinic-local). */
export function DateStrip({ days, value, onChange }: { days: string[]; value: string; onChange: (d: string) => void }) {
  const { locale } = useI18n();
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="radiogroup">
      {days.map((d) => {
        const dt = new Date(`${d}T00:00:00Z`);
        const wd = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', timeZone: 'UTC' }).format(dt);
        const day = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', timeZone: 'UTC' }).format(dt);
        const mon = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { month: 'short', timeZone: 'UTC' }).format(dt);
        return (
          <button
            key={d}
            role="radio"
            aria-checked={value === d}
            onClick={() => onChange(d)}
            className={cn('flex w-16 shrink-0 flex-col items-center rounded-md border border-line bg-surface py-2 hover:border-secondary', value === d && 'border-primary bg-soft')}
          >
            <span className="text-2xs text-muted">{wd}</span>
            <span className={cn('tabular text-base font-semibold', value === d && 'text-primary')}>{day}</span>
            <span className="text-2xs text-muted">{mon}</span>
          </button>
        );
      })}
    </div>
  );
}
