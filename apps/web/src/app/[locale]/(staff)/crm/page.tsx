'use client';
import { useState } from 'react';
import { Link2, MessageCircle, Phone, Plus, StickyNote } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Badge, Button, ErrorNote, Field, Input, Select, Skeleton } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { useFin, k, STAGES, SOURCES } from '@/components/finance/i18n';
import { useAction } from '@/components/finance/common';

interface Campaign { id: string; name: string; source: string }
interface Lead { id: string; fullName: string; phone: string; source: string; stage: string; campaign: { id: string; name: string } | null; tasks: { dueAt: string; title: string }[]; updatedAt: string }
interface LeadFull extends Lead { closedReason: string | null; activities: { id: string; type: string; note: string | null; createdAt: string }[] }

export default function PipelinePage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api } = useSession();
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const leads = useAsync(() => api<Lead[]>('/crm/leads', { query: { q: q.trim() || undefined, mine: mine ? '1' : undefined } }), [q, mine]);
  const campaigns = useAsync(() => api<Campaign[]>('/crm/campaigns'), []);
  const now = Date.now();
  return (
    <>
      <PageHeader
        title={d.pipeline}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label={d.search} placeholder={d.search} value={q} onChange={(e) => setQ(e.target.value)} className="w-52" />
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />{d.mine}</label>
            <Button onClick={() => setOpen('new')}><Plus aria-hidden />{d.newLead}</Button>
          </div>
        }
      />
      {leads.error ? <ErrorNote message={leads.error.message} onRetry={leads.reload} /> : !leads.data ? <Skeleton className="h-80" /> : (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {STAGES.map((s) => {
            const col = leads.data!.filter((l) => l.stage === s);
            return (
              <section key={s} aria-label={k(d, `s_${s}`)} className="w-60 shrink-0 rounded-lg bg-canvas p-2">
                <h2 className="mb-2 flex items-center justify-between px-1 text-sm font-medium">{k(d, `s_${s}`)}<Badge tone="neutral">{new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-GB').format(col.length)}</Badge></h2>
                <ul className="space-y-2">
                  {col.map((l) => {
                    const task = l.tasks[0];
                    return (
                      <li key={l.id}>
                        <button onClick={() => setOpen(l.id)} className="w-full rounded-md border border-line bg-surface p-2.5 text-start text-sm shadow-sm hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                          <p className="font-medium">{l.fullName}</p>
                          <p className="text-xs text-muted" dir="ltr">{l.phone}</p>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            <Badge tone="info">{k(d, `src_${l.source}`)}</Badge>
                            {l.campaign && <Badge tone="neutral">{l.campaign.name}</Badge>}
                            {task && <Badge tone={new Date(task.dueAt).getTime() < now ? 'danger' : 'warning'}>{new Date(task.dueAt).getTime() < now ? d.overdue : d.due}</Badge>}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open === 'new' && <DialogContent side title={d.newLead}><NewLead campaigns={campaigns.data ?? []} onDone={() => { setOpen(null); void leads.reload(); }} /></DialogContent>}
        {open && open !== 'new' && <DialogContent side title={d.pipeline}><LeadDrawer id={open} campaigns={campaigns.data ?? []} onChange={() => void leads.reload()} /></DialogContent>}
      </Dialog>
    </>
  );
}

function NewLead({ campaigns, onDone }: { campaigns: Campaign[]; onDone: () => void }) {
  const d = useFin();
  const { api } = useSession();
  const a = useAction();
  const [f, setF] = useState({ fullName: '', phone: '', source: 'FACEBOOK', campaignId: '' });
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api('/crm/leads', { method: 'POST', body: { ...f, campaignId: f.campaignId || null } }))) onDone(); }}>
      <Field label={d.name} htmlFor="ln"><Input id="ln" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required /></Field>
      <Field label={d.phone} htmlFor="lp"><Input id="lp" dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
      <Field label={d.source} htmlFor="ls"><Select id="ls" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{SOURCES.map((s) => <option key={s} value={s}>{k(d, `src_${s}`)}</option>)}</Select></Field>
      <Field label={d.campaign} htmlFor="lc">
        <Select id="lc" value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })}>
          <option value="">{d.none}</option>
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <Button type="submit" className="w-full" loading={a.busy}>{d.newLead}</Button>
    </form>
  );
}

function LeadDrawer({ id, campaigns, onChange }: { id: string; campaigns: Campaign[]; onChange: () => void }) {
  const { locale } = useI18n();
  const d = useFin();
  const { api } = useSession();
  const lead = useAsync(() => api<LeadFull>(`/crm/leads/${id}`), [id]);
  const a = useAction();
  const [note, setNote] = useState('');
  const [ref, setRef] = useState('');
  const [task, setTask] = useState({ title: '', dueAt: '' });
  const refresh = () => { void lead.reload(); onChange(); };
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  if (!lead.data) return <Skeleton className="h-60" />;
  const l = lead.data;
  const log = (type: string) => a.run(() => api(`/crm/leads/${id}/activities`, { method: 'POST', body: { type, note: note || undefined } })).then((ok) => { if (ok) { setNote(''); refresh(); } });
  return (
    <div className="space-y-5">
      <div>
        <p className="text-lg font-semibold">{l.fullName}</p>
        <a className="text-sm text-primary" dir="ltr" href={`tel:${l.phone}`}>{l.phone}</a>
        <p className="mt-1 text-xs text-muted">{k(d, `src_${l.source}`)}{l.campaign ? ` · ${l.campaign.name}` : ''}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={d.stage} htmlFor="st">
          <Select id="st" value={l.stage} onChange={(e) => void a.run(() => api(`/crm/leads/${id}`, { method: 'PATCH', body: { stage: e.target.value } })).then(refresh)}>
            {STAGES.map((s) => <option key={s} value={s}>{k(d, `s_${s}`)}</option>)}
          </Select>
        </Field>
        <Field label={d.campaign} htmlFor="cp">
          <Select id="cp" value={l.campaign?.id ?? ''} onChange={(e) => void a.run(() => api(`/crm/leads/${id}`, { method: 'PATCH', body: { campaignId: e.target.value || null } })).then(refresh)}>
            <option value="">{d.none}</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      </div>
      <div className="space-y-2">
        <Input aria-label={d.logNote} placeholder={d.logNote} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => void log('CALL')}><Phone aria-hidden />{d.logCall}</Button>
          <Button size="sm" variant="secondary" onClick={() => void log('WHATSAPP')}><MessageCircle aria-hidden />{d.logWhatsapp}</Button>
          <Button size="sm" variant="secondary" disabled={!note.trim()} onClick={() => void log('NOTE')}><StickyNote aria-hidden />{d.logNote}</Button>
        </div>
      </div>
      <form className="flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api(`/crm/leads/${id}/link`, { method: 'POST', body: { appointmentReference: ref } }))) { setRef(''); refresh(); } }}>
        <Field label={d.bookingRef} htmlFor="br"><Input id="br" dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} required minLength={4} /></Field>
        <Button type="submit" variant="soft"><Link2 aria-hidden />{d.link}</Button>
      </form>
      <form className="grid grid-cols-[1fr_auto] items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api('/crm/tasks', { method: 'POST', body: { title: task.title, dueAt: new Date(task.dueAt).toISOString(), leadId: id } }))) { setTask({ title: '', dueAt: '' }); refresh(); } }}>
        <Field label={d.addTask} htmlFor="tt"><Input id="tt" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} required /></Field>
        <span />
        <Input aria-label={d.due} type="datetime-local" value={task.dueAt} onChange={(e) => setTask({ ...task, dueAt: e.target.value })} required />
        <Button type="submit" variant="soft"><Plus aria-hidden />{d.addTask}</Button>
      </form>
      {a.error && <p role="alert" className="text-sm text-danger">{a.error}</p>}
      <div>
        <h3 className="mb-2 text-sm font-medium">{d.activity}</h3>
        <ol className="space-y-2 border-s border-line ps-3">
          {l.activities.map((x) => (
            <li key={x.id} className="text-sm">
              <p><span className={cn('font-medium', x.type === 'STAGE' && 'text-primary')}>{k(d, `a_${x.type}`)}</span>{x.note ? ` — ${x.note}` : ''}</p>
              <p className="text-xs text-muted">{fmt(x.createdAt)}</p>
            </li>
          ))}
          {!l.activities.length && <li className="text-sm text-muted">—</li>}
        </ol>
      </div>
    </div>
  );
}
