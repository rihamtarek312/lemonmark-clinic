'use client';
import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Button, ErrorNote, Field, Input, Panel, PanelHeader, Select, Skeleton, Stat } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { downloadFile } from '@/lib/api';
import { fmtMoney, fmtDate, pick, todayIn } from '@/lib/utils';
import type { BilingualText } from '@lm/shared';
import { useFin, k } from '@/components/finance/i18n';
import { firstOfMonth } from '@/components/finance/common';

interface Named { id: string; name: BilingualText; amount: string }
interface Report {
  totals: Record<'invoiced' | 'discounts' | 'collected' | 'refunds' | 'netCollected' | 'expenses' | 'net' | 'outstanding', string> & { invoices: number };
  byMethod: Record<string, string>; byService: Named[]; byDoctor: Named[]; byBranch: Named[];
  expensesByCategory: { category: string; amount: string }[]; daily: { date: string; amount: string }[];
}

export default function FinanceReportsPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api, tenantId, catalog } = useSession();
  const [from, setFrom] = useState(firstOfMonth(todayIn()));
  const [to, setTo] = useState(todayIn());
  const [branchId, setBranchId] = useState('');
  const [dl, setDl] = useState(false);
  const q = { from, to, branchId: branchId || undefined };
  const rep = useAsync(() => api<Report>('/finance/reports/summary', { query: q }), [from, to, branchId]);
  const r = rep.data;
  const m = (v: string | number) => fmtMoney(v, locale);
  return (
    <>
      <PageHeader
        title={d.reports}
        actions={
          <div className="flex gap-2 print:hidden">
            <Button variant="secondary" onClick={() => window.print()}><Printer aria-hidden />{d.print}</Button>
            <Button loading={dl} onClick={async () => { setDl(true); try { await downloadFile('/finance/reports/export.xlsx', { query: q, tenantId, filename: `finance-${from}-${to}.xlsx` }); } finally { setDl(false); } }}>
              <Download aria-hidden />{d.exportXlsx}
            </Button>
          </div>
        }
      />
      <Panel className="mb-4 flex flex-wrap items-end gap-3 p-4 print:hidden">
        <Field label={d.from} htmlFor="f"><Input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={d.to} htmlFor="t"><Input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label={d.branch} htmlFor="b">
          <Select id="b" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            <option value="">{d.all}</option>
            {catalog?.branches.map((b) => <option key={b.id} value={b.id}>{pick(b.name, locale)}</option>)}
          </Select>
        </Field>
      </Panel>
      <p className="mb-3 hidden text-sm print:block">{d.from} {from} — {d.to} {to}</p>
      {rep.error ? <ErrorNote message={rep.error.message} onRetry={rep.reload} /> : !r ? <Skeleton className="h-60" /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={d.invoiced} value={m(r.totals.invoiced)} />
            <Stat label={d.netCollected} value={m(r.totals.netCollected)} tone="primary" />
            <Stat label={d.expenses} value={m(r.totals.expenses)} tone="warning" />
            <Stat label={d.net} value={m(r.totals.net)} tone={Number(r.totals.net) < 0 ? 'danger' : 'primary'} />
            <Stat label={d.collected} value={m(r.totals.collected)} />
            <Stat label={d.refunds} value={m(r.totals.refunds)} />
            <Stat label={d.discount} value={m(r.totals.discounts)} />
            <Stat label={d.outstanding} value={m(r.totals.outstanding)} tone="warning" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Bars title={d.byMethod} rows={Object.entries(r.byMethod).filter(([, v]) => Number(v) > 0).map(([key, v]) => ({ label: k(d, `m_${key}`), value: Number(v) }))} fmt={m} />
            <Bars title={d.daily} rows={r.daily.map((x) => ({ label: fmtDate(x.date, locale, { day: 'numeric', month: 'short' }), value: Number(x.amount) }))} fmt={m} />
            <Bars title={d.byService} rows={r.byService.map((x) => ({ label: pick(x.name, locale), value: Number(x.amount) }))} fmt={m} />
            <Bars title={d.byDoctor} rows={r.byDoctor.map((x) => ({ label: pick(x.name, locale), value: Number(x.amount) }))} fmt={m} />
            <Bars title={d.byBranch} rows={r.byBranch.map((x) => ({ label: pick(x.name, locale), value: Number(x.amount) }))} fmt={m} />
            <Bars title={d.expenses} rows={r.expensesByCategory.map((x) => ({ label: x.category, value: Number(x.amount) }))} fmt={m} />
          </div>
        </div>
      )}
    </>
  );
}

function Bars({ title, rows, fmt }: { title: string; rows: { label: string; value: number }[]; fmt: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <Panel className="break-inside-avoid">
      <PanelHeader title={title} />
      {!rows.length ? <p className="p-4 text-sm text-muted">—</p> : (
        <ul className="space-y-2 p-4">
          {rows.map((r) => (
            <li key={r.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
              <span className="truncate" title={r.label}>{r.label}</span>
              <span className="h-2 rounded-full bg-canvas"><span className={`block h-2 rounded-full ${r.value < 0 ? 'bg-danger' : 'bg-primary'}`} style={{ width: `${(Math.abs(r.value) / max) * 100}%` }} /></span>
              <span className="tabular text-end">{fmt(r.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
