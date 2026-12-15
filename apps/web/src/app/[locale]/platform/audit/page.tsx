'use client';
import { PageHeader } from '@/components/staff/shell';
import { usePlatform } from '@/components/platform/shell';
import { EmptyState, Panel, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useAsync } from '@/lib/use-async';

interface Row { id: string; action: string; entityType: string; entityId: string | null; actorType: string; ip: string | null; createdAt: string }

export default function PlatformAudit() {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const rows = useAsync(() => api<Row[]>('/platform/audit'), []);
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  return (
    <>
      <PageHeader title={t.platform.audit} />
      <Panel>
        {!rows.data ? <Skeleton className="m-4 h-40" /> : !rows.data.length ? <EmptyState title={t.common.empty} /> : (
          <Table>
            <thead><tr><Th>{t.admin.when}</Th><Th>{t.admin.action}</Th><Th>{t.admin.who}</Th><Th className="hidden md:table-cell">IP</Th></tr></thead>
            <tbody>
              {rows.data.map((r) => (
                <tr key={r.id}>
                  <Td className="tabular whitespace-nowrap text-muted">{fmt(r.createdAt)}</Td>
                  <Td><code className={r.action.includes('failed') ? 'text-xs text-danger' : 'text-xs'} dir="ltr">{r.action}</code></Td>
                  <Td className="text-xs text-muted">{r.actorType}</Td>
                  <Td className="hidden text-xs text-muted md:table-cell" dir="ltr">{r.ip ?? '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </>
  );
}
