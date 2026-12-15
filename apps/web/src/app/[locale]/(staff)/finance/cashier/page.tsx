'use client';
import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/staff/shell';
import { Badge, Button, EmptyState, Field, Input, Panel, PanelHeader, Select, Skeleton, Stat, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtMoney, pick } from '@/lib/utils';
import { PERMISSIONS as P } from '@lm/shared';
import { useFin, k } from '@/components/finance/i18n';
import { useAction } from '@/components/finance/common';

interface Session { id: string; branchId: string; openingFloat: string; openedAt: string; closedAt: string | null; countedCash: string | null; expectedCash: string | null; difference: string | null; notes: string | null }
interface Current { branchId: string; session: (Session & { totals: { byMethod: Record<string, string>; cashRefunds: string; expectedCash: string; payments: number } }) | null }

export default function CashierPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api, catalog, can } = useSession();
  const branches = useMemo(() => catalog?.branches.filter((b) => b.isActive) ?? [], [catalog]);
  const [branchId, setBranchId] = useState('');
  useEffect(() => { if (!branchId && branches[0]) setBranchId(branches[0].id); }, [branches, branchId]);
  const cur = useAsync(() => (branchId ? api<Current>('/finance/cashier/current', { query: { branchId } }) : Promise.resolve(null)), [branchId]);
  const hist = useAsync(() => (can(P.FINANCE_READ) ? api<Session[]>('/finance/cashier/sessions') : Promise.resolve([] as Session[])), [cur.data?.session?.id]);
  const a = useAction();
  const [float, setFloat] = useState('0');
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const fmtDt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  const s = cur.data?.session;
  const branchName = (id: string) => pick(catalog?.branches.find((b) => b.id === id)?.name, locale);
  return (
    <>
      <PageHeader
        title={d.cashier}
        actions={branches.length > 1 ? (
          <Select aria-label={d.branch} value={branchId} onChange={(e) => setBranchId(e.target.value)} className="w-48">
            {branches.map((b) => <option key={b.id} value={b.id}>{pick(b.name, locale)}</option>)}
          </Select>
        ) : undefined}
      />
      {cur.loading && !cur.data ? <Skeleton className="h-40" /> : !s ? (
        <Panel className="max-w-md p-5">
          <p className="mb-4 text-sm text-muted">{d.sessionClosed}</p>
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api('/finance/cashier/open', { method: 'POST', body: { branchId, openingFloat: Number(float || 0) } }))) void cur.reload(); }}>
            <Field label={d.openingFloat} htmlFor="of"><Input id="of" type="number" min={0} step="0.01" value={float} onChange={(e) => setFloat(e.target.value)} /></Field>
            {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
            <Button type="submit" loading={a.busy}>{d.openSession}</Button>
          </form>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel className="lg:col-span-2">
            <PanelHeader title={<span className="flex items-center gap-2">{d.sessionOpen}<Badge tone="primary">{d.openedAt} {fmtDt(s.openedAt)}</Badge></span>} />
            <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-3">
              <Stat label={d.openingFloat} value={fmtMoney(s.openingFloat, locale)} />
              {Object.entries(s.totals.byMethod).filter(([, v]) => Number(v) > 0).map(([m, v]) => <Stat key={m} label={k(d, `m_${m}`)} value={fmtMoney(v, locale)} />)}
              {Number(s.totals.cashRefunds) > 0 && <Stat label={d.refunds} value={`− ${fmtMoney(s.totals.cashRefunds, locale)}`} tone="warning" />}
              <Stat label={d.expectedCash} value={fmtMoney(s.totals.expectedCash, locale)} tone="primary" />
            </div>
          </Panel>
          <Panel className="p-5">
            <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api(`/finance/cashier/${s.id}/close`, { method: 'POST', body: { countedCash: Number(counted), notes: notes || undefined } }))) { setCounted(''); void cur.reload(); } }}>
              <Field label={d.countedCash} htmlFor="cc"><Input id="cc" type="number" min={0} step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} required /></Field>
              {counted !== '' && (
                <p className={Number(counted) - Number(s.totals.expectedCash) === 0 ? 'text-sm text-primary' : 'text-sm text-warning'}>
                  {d.difference}: {fmtMoney(Number(counted) - Number(s.totals.expectedCash), locale)}
                </p>
              )}
              <Field label={d.notes} htmlFor="cn"><Input id="cn" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
              <Button type="submit" className="w-full" loading={a.busy}>{d.closeSession}</Button>
            </form>
          </Panel>
        </div>
      )}
      {can(P.FINANCE_READ) && (
        <Panel className="mt-6">
          <PanelHeader title={d.history} />
          {!hist.data?.length ? <EmptyState title="—" /> : (
            <Table>
              <thead><tr><Th>{d.branch}</Th><Th>{d.openedAt}</Th><Th>{d.closedAt}</Th><Th>{d.expectedCash}</Th><Th>{d.countedCash}</Th><Th>{d.difference}</Th></tr></thead>
              <tbody>
                {hist.data.map((h) => (
                  <tr key={h.id}>
                    <Td>{branchName(h.branchId)}</Td>
                    <Td className="tabular text-muted">{fmtDt(h.openedAt)}</Td>
                    <Td className="tabular text-muted">{h.closedAt ? fmtDt(h.closedAt) : <Badge tone="primary">{d.open}</Badge>}</Td>
                    <Td className="tabular">{h.expectedCash ? fmtMoney(h.expectedCash, locale) : '—'}</Td>
                    <Td className="tabular">{h.countedCash ? fmtMoney(h.countedCash, locale) : '—'}</Td>
                    <Td className={`tabular ${h.difference && Number(h.difference) !== 0 ? 'text-warning' : ''}`}>{h.difference ? fmtMoney(h.difference, locale) : '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
      )}
    </>
  );
}
