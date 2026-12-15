'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/staff/shell';
import { Field, Input, Panel, PanelHeader, Skeleton, Stat, Table, Td, Th } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtMoney, fmtNumber, todayIn } from '@/lib/utils';
import { useFin, k, STAGES } from '@/components/finance/i18n';
import { firstOfMonth } from '@/components/finance/common';

interface S { leads: number; booked: number; attended: number; bookingRate: number; attendanceRate: number; spend: number; costPerBooking: number | null; costPerAttended: number | null; revenue: number }
interface Rep { overall: S; byStage: Record<string, number>; bySource: (S & { source: string })[]; byCampaign: (S & { id: string; name: string; source: string })[] }

export default function CrmReportsPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api } = useSession();
  const [from, setFrom] = useState(firstOfMonth(todayIn()));
  const [to, setTo] = useState(todayIn());
  const rep = useAsync(() => api<Rep>('/crm/reports', { query: { from, to } }), [from, to]);
  const pct = (n: number) => new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { style: 'percent', maximumFractionDigits: 0 }).format(n);
  const money = (n: number | null) => (n === null ? '—' : fmtMoney(n, locale));
  const r = rep.data;
  const rows = (list: (S & { key: string; label: string })[]) => (
    <Table>
      <thead><tr><Th /><Th>{d.leads}</Th><Th>{d.booked}</Th><Th>{d.attended}</Th><Th>{d.bookingRate}</Th><Th>{d.attendanceRate}</Th><Th>{d.spend}</Th><Th>{d.costPerBooking}</Th><Th>{d.costPerAttended}</Th><Th>{d.revenue}</Th></tr></thead>
      <tbody>
        {list.map((x) => (
          <tr key={x.key}>
            <Td className="font-medium">{x.label}</Td><Td className="tabular">{fmtNumber(x.leads, locale)}</Td><Td className="tabular">{fmtNumber(x.booked, locale)}</Td><Td className="tabular">{fmtNumber(x.attended, locale)}</Td>
            <Td className="tabular">{pct(x.bookingRate)}</Td><Td className="tabular">{pct(x.attendanceRate)}</Td>
            <Td className="tabular">{x.spend ? money(x.spend) : '—'}</Td><Td className="tabular">{money(x.costPerBooking)}</Td><Td className="tabular">{money(x.costPerAttended)}</Td><Td className="tabular">{money(x.revenue)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
  return (
    <>
      <PageHeader title={d.crmReports} />
      <Panel className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <Field label={d.from} htmlFor="f"><Input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={d.to} htmlFor="t"><Input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </Panel>
      {!r ? <Skeleton className="h-60" /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label={d.leads} value={fmtNumber(r.overall.leads, locale)} />
            <Stat label={d.booked} value={`${fmtNumber(r.overall.booked, locale)} · ${pct(r.overall.bookingRate)}`} />
            <Stat label={d.attended} value={`${fmtNumber(r.overall.attended, locale)} · ${pct(r.overall.attendanceRate)}`} tone="primary" />
            <Stat label={d.costPerAttended} value={money(r.overall.costPerAttended)} />
            <Stat label={d.revenue} value={money(r.overall.revenue)} tone="primary" />
          </div>
          <Panel>
            <PanelHeader title={d.stage} />
            <div className="flex flex-wrap gap-2 p-4">{STAGES.map((s) => <span key={s} className="rounded-md bg-canvas px-3 py-1.5 text-sm">{k(d, `s_${s}`)}: <strong className="tabular">{fmtNumber(r.byStage[s] ?? 0, locale)}</strong></span>)}</div>
          </Panel>
          <Panel className="overflow-x-auto"><PanelHeader title={d.source} />{rows(r.bySource.map((x) => ({ ...x, key: x.source, label: k(d, `src_${x.source}`) })))}</Panel>
          <Panel className="overflow-x-auto"><PanelHeader title={d.campaigns} />{rows(r.byCampaign.map((x) => ({ ...x, key: x.id, label: x.name })))}</Panel>
          <p className="text-xs text-muted">{d.revenueNote}</p>
        </div>
      )}
    </>
  );
}
