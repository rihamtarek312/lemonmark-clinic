'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { PatientPicker, type PatientLite } from '@/components/staff/patient-picker';
import { Button, EmptyState, ErrorNote, Field, Input, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtMoney, pick, todayIn, addDays } from '@/lib/utils';
import { PERMISSIONS as P } from '@lm/shared';
import { useFin, k } from '@/components/finance/i18n';
import { StatusBadge, useAction } from '@/components/finance/common';

export interface InvoiceRow { id: string; number: string; total: string; paid: string; refunded: string; status: string; issuedAt: string; patient: { id: string; fullName: string; mrn: string } }

export default function InvoicesPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api } = useSession();
  const [from, setFrom] = useState(addDays(todayIn(), -30));
  const [to, setTo] = useState(todayIn());
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const list = useAsync(() => api<InvoiceRow[]>('/finance/invoices', { query: { from, to, status: status || undefined, q: q.trim() || undefined } }), [from, to, status, q]);
  return (
    <>
      <PageHeader title={d.invoices} actions={<Button onClick={() => setCreating(true)}><Plus aria-hidden />{d.newInvoice}</Button>} />
      <Panel className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <Field label={d.from} htmlFor="f"><Input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={d.to} htmlFor="t"><Input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label={d.status} htmlFor="s">
          <Select id="s" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{d.all}</option>
            {['ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID'].map((s) => <option key={s} value={s}>{k(d, `status_${s}`)}</option>)}
          </Select>
        </Field>
        <Field label={d.search} htmlFor="q"><Input id="q" value={q} onChange={(e) => setQ(e.target.value)} className="w-56" /></Field>
      </Panel>
      <Panel>
        {list.error ? <ErrorNote message={list.error.message} onRetry={list.reload} /> : list.loading && !list.data ? <Skeleton className="m-4 h-40" /> : !list.data?.length ? <EmptyState title={locale === 'ar' ? 'لا توجد فواتير' : 'No invoices'} /> : (
          <Table>
            <thead><tr><Th>{d.number}</Th><Th>{d.patient}</Th><Th>{d.date}</Th><Th>{d.total}</Th><Th>{d.balance}</Th><Th>{d.status}</Th></tr></thead>
            <tbody>
              {list.data.map((i) => (
                <tr key={i.id} className="hover:bg-canvas/60">
                  <Td><Link className="font-medium text-primary hover:underline" dir="ltr" href={`/${locale}/finance/invoices/${i.id}`}>{i.number}</Link></Td>
                  <Td>{i.patient.fullName}<span className="ms-2 text-xs text-muted" dir="ltr">{i.patient.mrn}</span></Td>
                  <Td className="tabular text-muted">{new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }).format(new Date(i.issuedAt))}</Td>
                  <Td className="tabular">{fmtMoney(i.total, locale)}</Td>
                  <Td className="tabular">{i.status === 'VOID' ? '—' : fmtMoney(Number(i.total) - Number(i.paid) + Number(i.refunded), locale)}</Td>
                  <Td><StatusBadge status={i.status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={creating} onOpenChange={setCreating}>
        {creating && <DialogContent side title={d.newInvoice}><NewInvoiceForm /></DialogContent>}
      </Dialog>
    </>
  );
}

function NewInvoiceForm() {
  const { locale } = useI18n();
  const d = useFin();
  const router = useRouter();
  const { api, catalog, can } = useSession();
  const a = useAction();
  const manage = can(P.FINANCE_MANAGE);
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const [items, setItems] = useState([{ serviceId: catalog?.services[0]?.id ?? '', description: '', quantity: 1, unitPrice: '' }]);
  const [discount, setDiscount] = useState('');
  const [reason, setReason] = useState('');
  const set = (i: number, patch: Partial<(typeof items)[number]>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const priceOf = (it: (typeof items)[number]) => (it.unitPrice !== '' ? Number(it.unitPrice) : Number(catalog?.services.find((s) => s.id === it.serviceId)?.priceEgp ?? 0));
  const subtotal = items.reduce((s, it) => s + priceOf(it) * it.quantity, 0);
  const submit = () =>
    a.run(async () => {
      const inv = await api<{ id: string }>('/finance/invoices', {
        method: 'POST',
        body: {
          patientId: patient!.id,
          items: items.map((it) => ({ serviceId: it.serviceId || undefined, description: it.description || undefined, quantity: it.quantity, unitPrice: it.unitPrice !== '' ? Number(it.unitPrice) : undefined })),
          discount: Number(discount || 0), discountReason: reason || undefined,
        },
      });
      router.push(`/${locale}/finance/invoices/${inv.id}`);
    });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div>
        <p className="mb-1 text-sm font-medium">{d.patient}</p>
        <PatientPicker value={patient} onChange={setPatient} />
      </div>
      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-medium">{d.items}</legend>
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-12 gap-2 rounded-md border border-line p-2">
            <Select aria-label={d.service} className="col-span-12" value={it.serviceId} onChange={(e) => set(i, { serviceId: e.target.value })}>
              <option value="">{d.description}…</option>
              {catalog?.services.map((s) => <option key={s.id} value={s.id}>{pick(s.name, locale)} — {fmtMoney(s.priceEgp, locale)}</option>)}
            </Select>
            {!it.serviceId && <Input aria-label={d.description} placeholder={d.description} className="col-span-12" value={it.description} onChange={(e) => set(i, { description: e.target.value })} />}
            <Input aria-label={d.qty} type="number" min={1} className="col-span-3" value={it.quantity} onChange={(e) => set(i, { quantity: Math.max(1, Number(e.target.value)) })} />
            <Input aria-label={d.price} type="number" min={0} step="0.01" placeholder={String(priceOf({ ...it, unitPrice: '' }))} disabled={!manage && !!it.serviceId} className="col-span-7" value={it.unitPrice} onChange={(e) => set(i, { unitPrice: e.target.value })} />
            <Button type="button" variant="ghost" size="sm" className="col-span-2" aria-label="remove" disabled={items.length === 1} onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}><Trash2 aria-hidden /></Button>
          </div>
        ))}
        <Button type="button" variant="secondary" size="sm" onClick={() => setItems((xs) => [...xs, { serviceId: '', description: '', quantity: 1, unitPrice: '' }])}><Plus aria-hidden />{d.addItem}</Button>
      </fieldset>
      {manage && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={d.discount} htmlFor="disc"><Input id="disc" type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
          <Field label={d.discountReason} htmlFor="dr"><Input id="dr" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      )}
      <div className="flex items-center justify-between rounded-md bg-canvas px-3 py-2 text-sm">
        <span>{d.total}</span><strong className="tabular">{fmtMoney(Math.max(0, subtotal - Number(discount || 0)), locale)}</strong>
      </div>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <Button type="submit" className="w-full" loading={a.busy} disabled={!patient}>{d.create}</Button>
    </form>
  );
}
