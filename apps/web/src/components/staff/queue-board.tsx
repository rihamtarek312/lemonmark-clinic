'use client';
import { useState } from 'react';
import { ArrowUp, BellRing, ChevronsRight, Pause, Play, RotateCcw, SkipForward, Siren, Stethoscope, CheckCheck, UserX } from 'lucide-react';
import { canTransition, PERMISSIONS as P, type QueueAction, type StaffQueueTicket, type StaffQueueView } from '@lm/shared';
import { Badge, Button, EmptyState, ErrorNote, Input, Panel, PanelHeader, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { errorMessage, useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { ApiError } from '@/lib/api';
import { cn, fmtNumber, fmtTime, pick } from '@/lib/utils';
import { StatusBadge } from './status';

const minutesSince = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)) : 0);

export function useQueueActions(doctorId: string | null) {
  const { api } = useSession();
  const { t } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? errorMessage(e.code, t) : t.common.error);
    } finally {
      setBusy(null);
    }
  };
  return {
    busy, error, clearError: () => setError(null),
    callNext: () => run('next', () => api(`/queue/doctors/${doctorId}/call-next`, { method: 'POST' })),
    act: (ticketId: string, action: Exclude<QueueAction, 'CHECK_IN'>) => run(`${ticketId}:${action}`, () => api(`/queue/tickets/${ticketId}/action`, { method: 'POST', body: { action } })),
    control: (body: { paused?: boolean; delayMinutes?: number }) => run('control', () => api(`/queue/doctors/${doctorId}/control`, { method: 'POST', body })),
    prioritize: (ticketId: string, reason: string) => run(`${ticketId}:prio`, () => api(`/queue/tickets/${ticketId}/prioritize`, { method: 'POST', body: { reason } })),
    reorder: (ticketId: string, beforeTicketId: string) => run(`${ticketId}:reorder`, () => api(`/queue/tickets/${ticketId}/reorder`, { method: 'POST', body: { beforeTicketId } })),
  };
}

export function NowServing({ view, doctorId, compact }: { view: StaffQueueView; doctorId: string; compact?: boolean }) {
  const { t, locale } = useI18n();
  const { can } = useSession();
  const a = useQueueActions(doctorId);
  const current = view.tickets.find((x) => x.state === 'IN_CONSULTATION' || x.state === 'CALLED');
  const waiting = view.tickets.filter((x) => x.state === 'WAITING').length;
  const operate = can(P.QUEUE_OPERATE);

  return (
    <Panel>
      <PanelHeader
        title={t.queue.nowServing}
        actions={view.paused ? <Badge tone="warning">{t.queue.paused}</Badge> : view.delayMinutes > 0 ? <Badge tone="warning">{t.queue.delay}: {fmtNumber(view.delayMinutes, locale)} {t.common.minutes}</Badge> : null}
      />
      <div className={cn('flex flex-wrap items-center gap-6 px-4', compact ? 'py-4' : 'py-6')}>
        <div className="min-w-24">
          <p className={cn('tabular font-semibold leading-none text-primary', compact ? 'text-4xl' : 'text-6xl')} aria-live="polite">
            {current ? current.label : '—'}
          </p>
          <p className="mt-2 text-xs text-muted">{t.queue.waiting}: <span className="tabular font-medium text-ink">{fmtNumber(waiting, locale)}</span></p>
        </div>
        <div className="min-w-0 flex-1">
          {current ? (
            <>
              <p className="truncate text-[15px] font-medium" dir="auto">{current.patient.fullName}</p>
              <p className="mt-0.5 text-xs text-muted">
                {pick(current.serviceName, locale)} · <span dir="ltr">{current.patient.mrn}</span>
              </p>
              <div className="mt-2 flex items-center gap-2">
                <StatusBadge status={current.state} />
                {current.callCount > 1 && <span className="text-xs text-muted">×{fmtNumber(current.callCount, locale)}</span>}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">{t.queue.noOneCalled}</p>
          )}
        </div>
        {operate && (
          <div className="flex flex-wrap items-center gap-2">
            {current && canTransition(current.state, 'RECALL') && (
              <Button variant="secondary" size="sm" onClick={() => a.act(current.id, 'RECALL')} loading={a.busy === `${current.id}:RECALL`}>
                <BellRing aria-hidden /> {t.queue.recall}
              </Button>
            )}
            {current && canTransition(current.state, 'START') && !compact && (
              <Button variant="secondary" size="sm" onClick={() => a.act(current.id, 'START')} loading={a.busy === `${current.id}:START`}>
                <Stethoscope aria-hidden /> {t.queue.start}
              </Button>
            )}
            {current && canTransition(current.state, 'COMPLETE') && !compact && (
              <Button variant="secondary" size="sm" onClick={() => a.act(current.id, 'COMPLETE')} loading={a.busy === `${current.id}:COMPLETE`}>
                <CheckCheck aria-hidden /> {t.queue.complete}
              </Button>
            )}
            <Button size={compact ? 'md' : 'lg'} onClick={a.callNext} loading={a.busy === 'next'} disabled={view.paused || waiting === 0}>
              <ChevronsRight className="rtl:rotate-180" aria-hidden /> {t.queue.callNext}
            </Button>
          </div>
        )}
      </div>
      {a.error && <div className="px-4 pb-4"><ErrorNote message={a.error} /></div>}
    </Panel>
  );
}

export function QueueControls({ view, doctorId }: { view: StaffQueueView; doctorId: string }) {
  const { t } = useI18n();
  const { can } = useSession();
  const a = useQueueActions(doctorId);
  const [delay, setDelay] = useState(String(view.delayMinutes || ''));
  if (!can(P.QUEUE_CONTROL)) return null;
  return (
    <Panel>
      <PanelHeader title={t.queue.title} />
      <div className="space-y-4 p-4">
        <Button variant={view.paused ? 'primary' : 'secondary'} className="w-full" onClick={() => a.control({ paused: !view.paused })} loading={a.busy === 'control'}>
          {view.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          {view.paused ? t.queue.resume : t.queue.pause}
        </Button>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            a.control({ delayMinutes: Math.max(0, Math.min(600, Number(delay) || 0)) });
          }}
        >
          <div className="flex-1">
            <label htmlFor="delay" className="mb-1.5 block text-[13px] font-medium">{t.queue.delayMinutes}</label>
            <Input id="delay" inputMode="numeric" value={delay} onChange={(e) => setDelay(e.target.value.replace(/\D/g, ''))} dir="ltr" />
          </div>
          <Button type="submit" variant="secondary">{t.queue.setDelay}</Button>
        </form>
        {a.error && <ErrorNote message={a.error} />}
      </div>
    </Panel>
  );
}

export function LineTable({ view, doctorId, limit }: { view: StaffQueueView; doctorId: string; limit?: number }) {
  const { t, locale } = useI18n();
  const { can } = useSession();
  const a = useQueueActions(doctorId);
  const [urgent, setUrgent] = useState<StaffQueueTicket | null>(null);
  const [reason, setReason] = useState('');
  const waiting = view.tickets.filter((x) => x.state === 'WAITING');
  const rows = limit ? waiting.slice(0, limit) : waiting;
  const operate = can(P.QUEUE_OPERATE);

  if (!waiting.length) return <EmptyState title={t.common.empty} />;
  return (
    <>
      {a.error && <div className="p-3"><ErrorNote message={a.error} /></div>}
      <Table>
        <thead>
          <tr>
            <Th className="w-12">#</Th>
            <Th>{t.queue.ticket}</Th>
            <Th>{t.patient.name}</Th>
            {!limit && <Th>{t.booking.service}</Th>}
            <Th>{t.queue.waiting}</Th>
            {operate && !limit && <Th className="text-end"><span className="sr-only">Actions</span></Th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={x.id} className="hover:bg-canvas/60">
              <Td className="tabular text-muted">{fmtNumber(i + 1, locale)}</Td>
              <Td>
                <span className="tabular font-semibold">{x.label}</span>
                {x.priority > 0 && <Badge tone="danger" className="ms-2"><Siren className="size-3" aria-hidden />{t.queue.urgent}</Badge>}
              </Td>
              <Td>
                <p className="font-medium" dir="auto">{x.patient.fullName}</p>
                <p className="text-xs text-muted" dir="ltr">{x.patient.mrn}</p>
              </Td>
              {!limit && <Td className="text-muted">{pick(x.serviceName, locale)}</Td>}
              <Td className="tabular text-muted">{fmtNumber(minutesSince(x.checkedInAt), locale)} {t.common.minutes}</Td>
              {operate && !limit && (
                <Td>
                  <div className="flex justify-end gap-1">
                    {can(P.QUEUE_REORDER) && i > 0 && (
                      <Button size="icon" variant="ghost" title={locale === 'ar' ? 'تقديم' : 'Move up'} aria-label={locale === 'ar' ? 'تقديم' : 'Move up'} onClick={() => a.reorder(x.id, rows[i - 1].id)}>
                        <ArrowUp />
                      </Button>
                    )}
                    {can(P.QUEUE_PRIORITIZE) && x.priority === 0 && (
                      <Button size="icon" variant="ghost" title={t.queue.urgent} aria-label={t.queue.urgent} onClick={() => setUrgent(x)}>
                        <Siren />
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => a.act(x.id, 'CALL')} disabled={view.paused} loading={a.busy === `${x.id}:CALL`}>
                      <BellRing aria-hidden /> {locale === 'ar' ? 'نداء' : 'Call'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => a.act(x.id, 'SKIP')} loading={a.busy === `${x.id}:SKIP`}>
                      <SkipForward className="rtl:rotate-180" aria-hidden /> {t.queue.skip}
                    </Button>
                  </div>
                </Td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
      <Dialog open={!!urgent} onOpenChange={(o) => !o && setUrgent(null)}>
        {urgent && (
          <DialogContent title={`${t.queue.urgent} — ${urgent.label}`} description={urgent.patient.fullName}>
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                await a.prioritize(urgent.id, reason);
                setUrgent(null);
                setReason('');
              }}
            >
              <label htmlFor="reason" className="block text-[13px] font-medium">{t.queue.urgentReason}</label>
              <Input id="reason" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button type="submit" className="w-full" loading={a.busy === `${urgent.id}:prio`}>{t.common.confirm}</Button>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

export function DoneList({ view, doctorId }: { view: StaffQueueView; doctorId: string }) {
  const { t, locale } = useI18n();
  const { can } = useSession();
  const a = useQueueActions(doctorId);
  const done = view.tickets.filter((x) => ['COMPLETED', 'SKIPPED', 'NO_SHOW', 'CANCELLED'].includes(x.state));
  if (!done.length) return <EmptyState title={t.common.empty} />;
  return (
    <ul className="divide-y divide-line">
      {done.map((x) => (
        <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="tabular w-10 font-semibold text-muted">{x.label}</span>
            <span className="truncate text-sm" dir="auto">{x.patient.fullName}</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={x.state} />
            {x.state === 'SKIPPED' && can(P.QUEUE_OPERATE) && (
              <>
                <Button size="sm" variant="ghost" onClick={() => a.act(x.id, 'RESTORE')} loading={a.busy === `${x.id}:RESTORE`}>
                  <RotateCcw aria-hidden /> {t.queue.restore}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => a.act(x.id, 'NO_SHOW')}>
                  <UserX aria-hidden /> {t.queue.noShow}
                </Button>
              </>
            )}
            {x.calledAt && <span className="hidden text-xs text-muted sm:inline">{fmtTime(x.calledAt, locale)}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}
