'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Button, EmptyState, Field, Input, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtMoney, pick, todayIn, fmtDate } from '@/lib/utils';
import { PERMISSIONS as P } from '@lm/shared';
import { useFin, k, METHODS } from '@/components/finance/i18n';
import { firstOfMonth, useAction } from '@/components/finance/common';

interface Expense { id: string; branchId: string | null; category: string; description: string; amount: string; method: string; paidAt: string }
const CATS = { ar: ['إيجار', 'رواتب', 'مستلزمات طبية', 'كهرباء ومياه', 'صيانة', 'تسويق', 'أخرى'], en: ['Rent', 'Salaries', 'Medical supplies', 'Utilities', 'Maintenance', 'Marketing', 'Other'] };

export default function ExpensesPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api, can, catalog } = useSession();
  const [from, setFrom] = useState(firstOfMonth(todayIn()));
  const [to, setTo] = useState(todayIn());
  const [adding, setAdding] = useState(false);
  const list = useAsync(() => api<Expense[]>('/finance/expenses', { query: { from, to } }), [from, to]);
  const total = list.data?.reduce((s, e) => s + Number(e.amount), 0) ?? 0;
  return (
    <>
      <PageHeader title={d.expenses} actions={can(P.FINANCE_MANAGE) ? <Button onClick={() => setAdding(true)}><Plus aria-hidden />{d.addExpense}</Button> : undefined} />
      <Panel className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <Field label={d.from} htmlFor="f"><Input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={d.to} htmlFor="t"><Input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <p className="ms-auto text-sm">{d.total}: <strong className="tabular">{fmtMoney(total, locale)}</strong></p>
      </Panel>
      <Panel>
        {list.loading && !list.data ? <Skeleton className="m-4 h-40" /> : !list.data?.length ? <EmptyState title="—" /> : (
          <Table>
            <thead><tr><Th>{d.date}</Th><Th>{d.category}</Th><Th>{d.description}</Th><Th>{d.branch}</Th><Th>{d.method}</Th><Th className="text-end">{d.amount}</Th></tr></thead>
            <tbody>
              {list.data.map((e) => (
                <tr key={e.id}>
                  <Td className="tabular text-muted">{fmtDate(e.paidAt.slice(0, 10), locale, { day: 'numeric', month: 'short' })}</Td>
                  <Td>{e.category}</Td><Td>{e.description}</Td>
                  <Td className="text-muted">{e.branchId ? pick(catalog?.branches.find((b) => b.id === e.branchId)?.name, locale) : '—'}</Td>
                  <Td>{k(d, `m_${e.method}`)}</Td>
                  <Td className="tabular text-end">{fmtMoney(e.amount, locale)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={adding} onOpenChange={setAdding}>
        {adding && <DialogContent title={d.addExpense}><ExpenseForm onDone={() => { setAdding(false); void list.reload(); }} /></DialogContent>}
      </Dialog>
    </>
  );
}

function ExpenseForm({ onDone }: { onDone: () => void }) {
  const { locale } = useI18n();
  const d = useFin();
  const { api, catalog } = useSession();
  const a = useAction();
  const [f, setF] = useState({ category: CATS[locale][0], description: '', amount: '', method: 'CASH', paidAt: todayIn(), branchId: catalog?.branches[0]?.id ?? '' });
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      if (await a.run(() => api('/finance/expenses', { method: 'POST', body: { ...f, amount: Number(f.amount), branchId: f.branchId || undefined } }))) onDone();
    }}>
      <Field label={d.category} htmlFor="ec">
        <Input id="ec" list="cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} required />
        <datalist id="cats">{CATS[locale].map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field label={d.description} htmlFor="ed"><Input id="ed" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={d.amount} htmlFor="ea"><Input id="ea" type="number" min={0.01} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
        <Field label={d.date} htmlFor="ep"><Input id="ep" type="date" value={f.paidAt} onChange={(e) => setF({ ...f, paidAt: e.target.value })} required /></Field>
        <Field label={d.method} htmlFor="em">
          <Select id="em" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{k(d, `m_${m}`)}</option>)}</Select>
        </Field>
        <Field label={d.branch} htmlFor="eb">
          <Select id="eb" value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>
            <option value="">—</option>
            {catalog?.branches.map((b) => <option key={b.id} value={b.id}>{pick(b.name, locale)}</option>)}
          </Select>
        </Field>
      </div>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <Button type="submit" className="w-full" loading={a.busy}>{d.addExpense}</Button>
    </form>
  );
}
