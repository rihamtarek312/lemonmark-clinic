import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { io } from 'socket.io-client';
import type { PatientQueueView, PublicQueueSnapshot } from '@lm/shared';
import { Badge, Empty, ErrorNote, Loading, Panel, Row, Screen, T, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';
import { api, API_URL, getAccess, refresh } from '../../src/lib/api';
import { useLoad } from '../../src/lib/use-load';
import { fmtNum, fmtTime } from '../../src/lib/format';
import { colors, space } from '../../src/theme';

interface Status {
  checkedIn: boolean;
  view: PatientQueueView | null;
  appointment: { id: string; reference: string; startAt: string; queue: PublicQueueSnapshot } | null;
}

export default function Queue() {
  const { t, locale, clinic } = useApp();
  const status = useLoad(() => api<Status>('/me/queue', { tenantId: clinic?.tenantId }), [clinic?.tenantId]);
  const [live, setLive] = useState<PatientQueueView | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!clinic) return;
    let socket: ReturnType<typeof io> | null = null;
    let closed = false;
    (async () => {
      const token = getAccess() ?? (await refresh());
      if (closed || !token) return;
      socket = io(`${API_URL}/queue`, { auth: { token }, transports: ['websocket'] });
      socket.on('connect', () => socket!.emit('patient:subscribe', { tenantId: clinic.tenantId }, () => setConnected(true)));
      socket.on('disconnect', () => setConnected(false));
      socket.on('patient:queue', (v: PatientQueueView) => setLive(v));
      socket.on('connect_error', async () => {
        const fresh = await refresh();
        if (socket && fresh) socket.auth = { token: fresh };
      });
    })();
    return () => {
      closed = true;
      socket?.close();
    };
  }, [clinic]);

  // A live push for a newly checked-in ticket supersedes the "not checked in" REST state.
  const view = live ?? status.data?.view ?? null;
  const myTurn = view && (view.myState === 'CALLED' || view.myState === 'IN_CONSULTATION');

  return (
    <Screen>
      <Title sub={<T size={12} color={connected ? colors.primary : colors.subtle}>● {connected ? (locale === 'ar' ? 'مباشر' : 'Live') : (locale === 'ar' ? 'جارٍ الاتصال' : 'Connecting')}</T>}>{t.queue.title}</Title>
      {status.loading && !status.data ? <Loading /> : status.error ? <ErrorNote message={t.common.error} onRetry={status.reload} /> : view ? (
        <>
          <Panel style={{ padding: space(5), alignItems: 'center', gap: space(2), backgroundColor: myTurn ? colors.primary : colors.surface }}>
            <T size={13} color={myTurn ? colors.soft : colors.muted}>{t.queue.yourTicket}</T>
            <T weight="semibold" size={64} color={myTurn ? '#fff' : colors.primary} accessibilityLiveRegion="polite">{view.myTicket}</T>
            {myTurn ? <T weight="medium" color="#fff">{t.queue.yourTurn}</T> : <Badge tone="primary" label={(t.state as Record<string, string>)[view.myState]} />}
          </Panel>
          <Panel>
            <Row label={t.queue.nowServing} value={view.currentTicket ?? '—'} />
            <Row label={t.queue.ahead} value={fmtNum(view.patientsAhead, locale)} />
            {view.estimatedWaitMinutes !== null ? <Row label={t.queue.eta} value={`${t.common.approx} ${fmtNum(view.estimatedWaitMinutes, locale)} ${t.common.minutes}`} /> : null}
          </Panel>
          {view.paused ? <Badge tone="warning" label={t.queue.paused} /> : null}
          {view.delayMinutes > 0 ? <T size={13} color={colors.warning}>{t.queue.doctorDelayed} {fmtNum(view.delayMinutes, locale)} {t.common.minutes}</T> : null}
          <T size={12} color={colors.muted}>{t.queue.etaNote}</T>
        </>
      ) : status.data?.appointment ? (
        <>
          <Panel>
            <Row label={t.queue.notCheckedIn} value={fmtTime(status.data.appointment.startAt, locale)} />
            <Row label={t.queue.nowServing} value={status.data.appointment.queue.currentTicket ?? '—'} />
            <Row label={t.queue.waiting} value={fmtNum(status.data.appointment.queue.waitingCount, locale)} />
          </Panel>
          <T size={13} color={colors.muted}>{locale === 'ar' ? 'سجّلي وصولك عند الاستقبال للحصول على رقم دورك.' : 'Check in at reception to get your ticket number.'}</T>
        </>
      ) : (
        <View><Empty title={locale === 'ar' ? 'لا يوجد لديك موعد اليوم' : 'You have no appointment today'} /></View>
      )}
    </Screen>
  );
}
