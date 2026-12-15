'use client';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Badge, Button, EmptyState, Panel, Skeleton } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useFin, k } from '@/components/finance/i18n';

interface Task { id: string; title: string; dueAt: string; lead: { id: string; fullName: string; phone: string; stage: string } | null }

export default function TasksPage() {
  const { locale } = useI18n();
  const d = useFin();
  const { api } = useSession();
  const [mine, setMine] = useState(true);
  const list = useAsync(() => api<Task[]>('/crm/tasks', { query: { mine: mine ? '1' : undefined } }), [mine]);
  const now = Date.now();
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  return (
    <>
      <PageHeader title={d.tasks} actions={<label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />{d.mine}</label>} />
      <Panel>
        {!list.data ? <Skeleton className="m-4 h-40" /> : !list.data.length ? <EmptyState title={locale === 'ar' ? 'لا توجد متابعات مفتوحة' : 'No open follow-ups'} /> : (
          <ul className="divide-y divide-line">
            {list.data.map((t) => {
              const late = new Date(t.dueAt).getTime() < now;
              return (
                <li key={t.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{t.title}</p>
                    {t.lead && <p className="text-sm text-muted">{t.lead.fullName} · <a className="text-primary" dir="ltr" href={`tel:${t.lead.phone}`}>{t.lead.phone}</a> · {k(d, `s_${t.lead.stage}`)}</p>}
                  </div>
                  <Badge tone={late ? 'danger' : 'neutral'}>{late ? d.overdue : ''} {fmt(t.dueAt)}</Badge>
                  <Button size="sm" variant="soft" onClick={async () => { await api(`/crm/tasks/${t.id}`, { method: 'PATCH', body: { done: true } }); void list.reload(); }}><Check aria-hidden />{d.done}</Button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
