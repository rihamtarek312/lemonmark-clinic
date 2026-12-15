'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Button, EmptyState, Field, Input, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { fmtMoney } from '@/lib/utils';
import { useFin, k, SOURCES } from '@/components/finance/i18n';
import { useAction } from '@/components/finance/common';

interface Campaign { id: string; name: string; source: string; startDate: string | null; endDate: string | null; spendEgp: string }

export default function CampaignsPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api } = useSession();
  const list = useAsync(() => api<Campaign[]>('/crm/campaigns'), []);
  const [edit, setEdit] = useState<Campaign | 'new' | null>(null);
  return (
    <>
      <PageHeader title={d.campaigns} actions={<Button onClick={() => setEdit('new')}><Plus aria-hidden />{d.addCampaign}</Button>} />
      <Panel>
        {!list.data ? <Skeleton className="m-4 h-40" /> : !list.data.length ? <EmptyState title="—" /> : (
          <Table>
            <thead><tr><Th>{d.name}</Th><Th>{d.source}</Th><Th>{d.start}</Th><Th>{d.end}</Th><Th>{d.spend}</Th><Th /></tr></thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id}>
                  <Td className="font-medium">{c.name}</Td><Td>{k(d, `src_${c.source}`)}</Td>
                  <Td className="tabular text-muted">{c.startDate?.slice(0, 10) ?? '—'}</Td><Td className="tabular text-muted">{c.endDate?.slice(0, 10) ?? '—'}</Td>
                  <Td className="tabular">{fmtMoney(c.spendEgp, locale)}</Td>
                  <Td className="text-end"><Button size="sm" variant="ghost" onClick={() => setEdit(c)}>{locale === 'ar' ? 'تعديل' : 'Edit'}</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        {edit && <DialogContent title={edit === 'new' ? d.addCampaign : edit.name}><CampaignForm initial={edit === 'new' ? undefined : edit} onDone={() => { setEdit(null); void list.reload(); }} /></DialogContent>}
      </Dialog>
    </>
  );
}

function CampaignForm({ initial, onDone }: { initial?: Campaign; onDone: () => void }) {
  const d = useFin();
  const { api } = useSession();
  const a = useAction();
  const [f, setF] = useState({ name: initial?.name ?? '', source: initial?.source ?? 'FACEBOOK', startDate: initial?.startDate?.slice(0, 10) ?? '', endDate: initial?.endDate?.slice(0, 10) ?? '', spendEgp: initial?.spendEgp ?? '0' });
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const body = { ...f, spendEgp: Number(f.spendEgp || 0), startDate: f.startDate || null, endDate: f.endDate || null };
      if (await a.run(() => api(initial ? `/crm/campaigns/${initial.id}` : '/crm/campaigns', { method: initial ? 'PATCH' : 'POST', body }))) onDone();
    }}>
      <Field label={d.name} htmlFor="cn"><Input id="cn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
      <Field label={d.source} htmlFor="cs"><Select id="cs" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{SOURCES.map((s) => <option key={s} value={s}>{k(d, `src_${s}`)}</option>)}</Select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={d.start} htmlFor="c1"><Input id="c1" type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
        <Field label={d.end} htmlFor="c2"><Input id="c2" type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
      </div>
      <Field label={d.spend} htmlFor="sp"><Input id="sp" type="number" min={0} step="0.01" value={f.spendEgp} onChange={(e) => setF({ ...f, spendEgp: e.target.value })} /></Field>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <Button type="submit" className="w-full" loading={a.busy}>{initial ? (d.done) : d.addCampaign}</Button>
    </form>
  );
}
