'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/staff/shell';
import { Button, EmptyState, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';

interface Row { id: string; action: string; entityType: string; actorType: string; actorName: string | null; createdAt: string; ip: string | null }

const GROUPS = ['', 'auth', 'appointment', 'queue', 'patient', 'staff', 'role', 'schedule', 'service', 'doctor', 'clinic'];

export default function AuditPage() {
  const { t, locale } = useI18n();
  const { api } = useSession();
  const [action, setAction] = useState('');
  const [before, setBefore] = useState<string | undefined>();
  const list = useAsync(() => api<Row[]>('/clinic/audit', { query: { action: action || undefined, before } }), [action, before]);
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  return (
    <>
      <PageHeader
        title={t.admin.audit}
        actions={
          <Select aria-label={t.admin.action} className="w-48" value={action} onChange={(e) => { setBefore(undefined); setAction(e.target.value); }}>
            {GROUPS.map((g) => <option key={g} value={g}>{g || (locale === 'ar' ? 'كل الإجراءات' : 'All actions')}</option>)}
          </Select>
        }
      />
      <Panel>
        {list.loading && !list.data ? <Skeleton className="m-4 h-40" /> : !list.data?.length ? <EmptyState title={t.common.empty} /> : (
          <Table>
            <thead><tr><Th>{t.admin.when}</Th><Th>{t.admin.who}</Th><Th>{t.admin.action}</Th><Th className="hidden md:table-cell">IP</Th></tr></thead>
            <tbody>
              {list.data.map((r) => (
                <tr key={r.id}>
                  <Td className="tabular whitespace-nowrap text-muted">{fmt(r.createdAt)}</Td>
                  <Td>{r.actorName ?? (r.actorType === 'PATIENT' ? (locale === 'ar' ? 'مريضة' : 'Patient') : r.actorType === 'SYSTEM' ? (locale === 'ar' ? 'النظام' : 'System') : '—')}</Td>
                  <Td><code className="text-xs" dir="ltr">{r.action}</code></Td>
                  <Td className="hidden text-xs text-muted md:table-cell" dir="ltr">{r.ip ?? '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      {list.data?.length === 100 && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => setBefore(list.data![list.data!.length - 1].createdAt)}>{locale === 'ar' ? 'الأقدم' : 'Older'}</Button>
        </div>
      )}
    </>
  );
}
