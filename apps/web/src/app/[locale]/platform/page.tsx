'use client';
import { PageHeader } from '@/components/staff/shell';
import { usePlatform } from '@/components/platform/shell';
import { ErrorNote, Panel, PanelHeader, Skeleton, Stat } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';
import { fmtMoney, fmtNumber } from '@/lib/utils';

interface Overview {
  tenants: Record<string, number>;
  subscriptions: { active: number; trial: number; expiringIn14Days: number; expired: number };
  mrrEgp: number;
  failedLoginsLast24h: number;
  system: { api: string; database: string; time: string };
}

export default function PlatformOverview() {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const o = useAsync(() => api<Overview>('/platform/overview'), []);
  if (o.error) return <ErrorNote message={t.common.error} onRetry={o.reload} retryLabel={t.common.retry} />;
  if (!o.data) return <Skeleton className="h-64" />;
  const d = o.data;
  return (
    <>
      <PageHeader title={t.platform.overview} sub={t.platform.noPatientData} />
      <Panel className="mb-5 grid grid-cols-2 divide-line md:grid-cols-4 md:divide-x rtl:md:divide-x-reverse">
        <Stat label={t.platform.mrr} value={fmtMoney(d.mrrEgp, locale)} tone="primary" />
        <Stat label={t.platform.activeSubs} value={fmtNumber(d.subscriptions.active, locale)} />
        <Stat label={t.platform.trials} value={fmtNumber(d.subscriptions.trial, locale)} />
        <Stat label={t.platform.expiring} value={fmtNumber(d.subscriptions.expiringIn14Days, locale)} tone={d.subscriptions.expiringIn14Days ? 'warning' : 'default'} />
      </Panel>
      <div className="grid gap-5 md:grid-cols-2">
        <Panel>
          <PanelHeader title={t.platform.clinics} />
          <ul className="divide-y divide-line">
            {(['ACTIVE', 'ONBOARDING', 'SUSPENDED', 'ARCHIVED'] as const).map((k) => (
              <li key={k} className="flex justify-between px-4 py-2.5 text-sm"><span className="text-muted">{t.platform[k]}</span><span className="tabular font-medium">{fmtNumber(d.tenants[k] ?? 0, locale)}</span></li>
            ))}
          </ul>
        </Panel>
        <Panel>
          <PanelHeader title={t.platform.systemHealth} />
          <ul className="divide-y divide-line">
            <li className="flex justify-between px-4 py-2.5 text-sm"><span className="text-muted">API</span><span className="text-primary">● {d.system.api}</span></li>
            <li className="flex justify-between px-4 py-2.5 text-sm"><span className="text-muted">Database</span><span className="text-primary">● {d.system.database}</span></li>
            <li className="flex justify-between px-4 py-2.5 text-sm"><span className="text-muted">{t.platform.failedLogins}</span><span className={d.failedLoginsLast24h > 20 ? 'tabular text-danger' : 'tabular'}>{fmtNumber(d.failedLoginsLast24h, locale)}</span></li>
            <li className="flex justify-between px-4 py-2.5 text-sm"><span className="text-muted">{t.platform.expired}</span><span className="tabular">{fmtNumber(d.subscriptions.expired, locale)}</span></li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
