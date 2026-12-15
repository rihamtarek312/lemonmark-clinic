'use client';
import { Badge } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';

const TONE: Record<string, 'neutral' | 'primary' | 'warning' | 'danger' | 'info' | 'solid'> = {
  BOOKED: 'neutral',
  CONFIRMED: 'info',
  CHECKED_IN: 'primary',
  WAITING: 'primary',
  CALLED: 'solid',
  IN_CONSULTATION: 'solid',
  COMPLETED: 'neutral',
  SKIPPED: 'warning',
  NO_SHOW: 'danger',
  CANCELLED: 'danger',
  RESCHEDULED: 'neutral',
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  return <Badge tone={TONE[status] ?? 'neutral'}>{(t.state as Record<string, string>)[status] ?? status}</Badge>;
}

export function LiveDot({ status }: { status: 'connecting' | 'live' | 'offline' }) {
  const { locale } = useI18n();
  const label = { live: locale === 'ar' ? 'مباشر' : 'Live', connecting: locale === 'ar' ? 'جارٍ الاتصال' : 'Connecting', offline: locale === 'ar' ? 'غير متصل' : 'Offline' }[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" role="status">
      <span className={`size-1.5 rounded-full ${status === 'live' ? 'bg-primary' : status === 'offline' ? 'bg-danger' : 'bg-subtle'}`} aria-hidden />
      {label}
    </span>
  );
}
