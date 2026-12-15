'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Ban, Printer, Receipt, Undo2 } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Button, ErrorNote, Field, Input, Panel, PanelHeader, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtMoney, pick } from '@/lib/utils';
import { PERMISSIONS as P } from '@lm/shared';
import { useFin, k, METHODS } from '@/components/finance/i18n';
import { StatusBadge, newKey, useAction } from '@/components/finance/common';

interface Refund { id: string; amount: string; reason: string; method: string; createdAt: string }
interface Payment { id: string; amount: string; method: string; reference: string | null; receivedAt: string; refunds: Refund[] }
interface Invoice {
  id: string; number: string; status: string; subtotal: string; discount: string; discountReason: string | null; total: string; paid: string; refunded: string;
  issuedAt: string; voidReason: string | null; patient: { fullName: string; mrn: string; phone: string };
  items: { id: string; description: string; quantity: number; unitPrice: string; lineTotal: string }[]; payments: Payment[];
}

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { locale } = useI18n();
  const d = useFin();
  const { api, can, catalog } = useSession();
  const inv = useAsync(() => api<Invoice>(`/finance/invoices/${id}`), [id]);
  const [dlg, setDlg] = useState<'pay' | 'void' | { refund: Payment } | null>(null);
  const fmtDt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  if (inv.error) return <ErrorNote message={inv.error.message} onRetry={inv.reload} />;
  if (!inv.data) return <Skeleton className="h-60" />;
  const i = inv.data;
  const balance = Number(i.total) - Number(i.paid) + Number(i.refunded);
  const done = () => { setDlg(null); void inv.reload(); };
  return (
    <>
      <PageHeader
        title={`${d.invoice} ${i.number}`}
        sub={<StatusBadge status={i.status} />}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {i.status !== 'VOID' && balance > 0 && can(P.BILLING_COLLECT) && <Button onClick={() => setDlg('pay')}><Receipt aria-hidden />{d.pay}</Button>}
            <Button variant="secondary" onClick={() => window.print()}><Printer aria-hidden />{d.print}</Button>
            {i.status !== 'VOID' && can(P.FINANCE_MANAGE) && <Button variant="ghost" onClick={() => setDlg('void')}><Ban aria-hidden />{d.void}</Button>}
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <div className="hidden p-4 print:block">
            <p className="text-lg font-semibold">{pick(catalog?.tenant.name, locale)}</p>
            <p className="text-sm">{d.invoice} <span dir="ltr">{i.number}</span> · {fmtDt(i.issuedAt)}</p>
          </div>
          <div className="border-b border-line p-4 text-sm">
            <p className="font-medium">{i.patient.fullName}</p>
            <p className="text-muted" dir="ltr">{i.patient.mrn} · {i.patient.phone}</p>
          </div>
          <Table>
            <thead><tr><Th>{d.description}</Th><Th>{d.qty}</Th><Th>{d.price}</Th><Th className="text-end">{d.total}</Th></tr></thead>
            <tbody>
              {i.items.map((l) => (
                <tr key={l.id}><Td>{l.description}</Td><Td className="tabular">{l.quantity}</Td><Td className="tabular">{fmtMoney(l.unitPrice, locale)}</Td><Td className="tabular text-end">{fmtMoney(l.lineTotal, locale)}</Td></tr>
              ))}
            </tbody>
          </Table>
          <dl className="space-y-1 p-4 text-sm">
            <Row label={d.subtotal} value={fmtMoney(i.subtotal, locale)} />
            {Number(i.discount) > 0 && <Row label={`${d.discount}${i.discountReason ? ` (${i.discountReason})` : ''}`} value={`− ${fmtMoney(i.discount, locale)}`} />}
            <Row label={d.total} value={fmtMoney(i.total, locale)} strong />
            <Row label={d.paid} value={fmtMoney(Number(i.paid) - Number(i.refunded), locale)} />
            {i.status !== 'VOID' && <Row label={d.balance} value={fmtMoney(balance, locale)} strong />}
            {i.voidReason && <Row label={d.reason} value={i.voidReason} />}
          </dl>
        </Panel>
        <Panel>
          <PanelHeader title={d.payments} />
          {!i.payments.length ? <p className="p-4 text-sm text-muted">—</p> : (
            <ul className="divide-y divide-line">
              {i.payments.map((p) => {
                const refundable = Number(p.amount) - p.refunds.reduce((s, r) => s + Number(r.amount), 0);
                return (
                  <li key={p.id} className="p-4 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium tabular">{fmtMoney(p.amount, locale)}</span>
                      <span className="text-muted">{k(d, `m_${p.method}`)}</span>
                    </div>
                    <p className="text-xs text-muted">{fmtDt(p.receivedAt)}{p.reference ? <span dir="ltr"> · {p.reference}</span> : null}</p>
                    {p.refunds.map((r) => (
                      <p key={r.id} className="mt-1 text-xs text-danger">{d.refund}: {fmtMoney(r.amount, locale)} — {r.reason}</p>
                    ))}
                    {refundable > 0 && can(P.FINANCE_MANAGE) && (
                      <Button size="sm" variant="ghost" className="mt-1 print:hidden" onClick={() => setDlg({ refund: p })}><Undo2 aria-hidden />{d.refund}</Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
      <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
        {dlg === 'pay' && <DialogContent title={d.pay}><PayForm invoiceId={i.id} balance={balance} onDone={done} /></DialogContent>}
        {dlg === 'void' && <DialogContent title={d.void}><ReasonForm path={`/finance/invoices/${i.id}/void`} onDone={done} /></DialogContent>}
        {dlg && typeof dlg === 'object' && <DialogContent title={d.refund}><RefundForm payment={dlg.refund} onDone={done} /></DialogContent>}
      </Dialog>
    </>
  );
}

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className="flex justify-between"><dt className="text-muted">{label}</dt><dd className={strong ? 'font-semibold tabular' : 'tabular'}>{value}</dd></div>
);

function PayForm({ invoiceId, balance, onDone }: { invoiceId: string; balance: number; onDone: () => void }) {
  const d = useFin();
  const { api } = useSession();
  const a = useAction();
  const [key] = useState(newKey); // one key per dialog: retries never double-charge
  const [f, setF] = useState({ method: 'CASH', amount: balance.toFixed(2), reference: '' });
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      if (await a.run(() => api(`/finance/invoices/${invoiceId}/payments`, { method: 'POST', body: { method: f.method, amount: Number(f.amount), reference: f.reference || undefined, idempotencyKey: key } }))) onDone();
    }}>
      <Field label={d.method} htmlFor="pm">
        <Select id="pm" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
          {METHODS.map((m) => <option key={m} value={m} disabled={m === 'ONLINE'}>{k(d, `m_${m}`)}</option>)}
        </Select>
      </Field>
      <Field label={d.amount} htmlFor="pa"><Input id="pa" type="number" min={0.01} step="0.01" max={balance} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
      {f.method !== 'CASH' && <Field label={d.reference} htmlFor="pr"><Input id="pr" dir="ltr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>}
      <p className="text-xs text-muted">{f.method === 'CASH' ? d.cashNeedsSession : d.onlineNote}</p>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <Button type="submit" className="w-full" loading={a.busy}>{d.pay}</Button>
    </form>
  );
}

function RefundForm({ payment, onDone }: { payment: Payment; onDone: () => void }) {
  const d = useFin();
  const { api } = useSession();
  const a = useAction();
  const max = Number(payment.amount) - payment.refunds.reduce((s, r) => s + Number(r.amount), 0);
  const [f, setF] = useState({ amount: max.toFixed(2), reason: '', method: payment.method === 'WALLET' ? 'TRANSFER' : payment.method });
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      if (await a.run(() => api(`/finance/payments/${payment.id}/refunds`, { method: 'POST', body: { amount: Number(f.amount), reason: f.reason, method: f.method } }))) onDone();
    }}>
      <Field label={d.amount} htmlFor="ra"><Input id="ra" type="number" min={0.01} step="0.01" max={max} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
      <Field label={d.method} htmlFor="rm">
        <Select id="rm" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
          {['CASH', 'CARD', 'TRANSFER'].map((m) => <option key={m} value={m}>{k(d, `m_${m}`)}</option>)}
        </Select>
      </Field>
      <Field label={d.reason} htmlFor="rr"><Input id="rr" value={f.reason} minLength={3} onChange={(e) => setF({ ...f, reason: e.target.value })} required /></Field>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <Button type="submit" variant="danger" className="w-full" loading={a.busy}>{d.refund}</Button>
    </form>
  );
}

function ReasonForm({ path, onDone }: { path: string; onDone: () => void }) {
  const d = useFin();
  const { api } = useSession();
  const a = useAction();
  const [reason, setReason] = useState('');
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api(path, { method: 'POST', body: { reason } }))) onDone(); }}>
      <Field label={d.reason} htmlFor="vr"><Input id="vr" value={reason} minLength={3} onChange={(e) => setReason(e.target.value)} required /></Field>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <Button type="submit" variant="danger" className="w-full" loading={a.busy}>{d.void}</Button>
    </form>
  );
}
