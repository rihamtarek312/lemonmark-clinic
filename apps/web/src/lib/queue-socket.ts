'use client';
import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { PublicQueueSnapshot, StaffQueueView } from '@lm/shared';
import { API_URL, getAccessToken, refreshAccess } from './api';

type Status = 'connecting' | 'live' | 'offline';

/** Live staff queue for one doctor/day. Falls back to the last REST snapshot while reconnecting. */
export function useStaffQueue(tenantId: string, doctorId: string | null, date: string, initial: StaffQueueView | null) {
  const [view, setView] = useState<StaffQueueView | null>(initial);
  const [status, setStatus] = useState<Status>('connecting');

  useEffect(() => setView(initial), [initial]);

  useEffect(() => {
    if (!doctorId) return;
    let socket: Socket | null = null;
    let closed = false;
    (async () => {
      const token = getAccessToken('staff') ?? (await refreshAccess('staff'));
      if (closed) return;
      socket = io(`${API_URL}/queue`, { auth: { token }, transports: ['websocket'] });
      const subscribe = () =>
        socket!.emit('staff:subscribe', { tenantId, doctorId, date }, (v: StaffQueueView) => {
          if (v && 'tickets' in v) setView(v);
          setStatus('live');
        });
      socket.on('connect', subscribe);
      socket.on('staff:queue', (v: StaffQueueView) => setView(v));
      socket.on('disconnect', () => setStatus('offline'));
      socket.on('connect_error', async () => {
        setStatus('offline');
        const t = await refreshAccess('staff');
        if (socket && t) socket.auth = { token: t };
      });
    })();
    return () => {
      closed = true;
      socket?.close();
    };
  }, [tenantId, doctorId, date]);

  return { view, status, setView };
}

/** Anonymous waiting-room display: ticket numbers only. */
export function usePublicQueue(slug: string, doctorId: string) {
  const [snap, setSnap] = useState<PublicQueueSnapshot | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  useEffect(() => {
    const s = io(`${API_URL}/queue`, { transports: ['websocket'] });
    s.on('connect', () =>
      s.emit('public:subscribe', { slug, doctorId }, (v: PublicQueueSnapshot) => {
        if (v && 'waitingCount' in v) setSnap(v);
        setStatus('live');
      }),
    );
    s.on('public:queue', setSnap);
    s.on('disconnect', () => setStatus('offline'));
    return () => {
      s.close();
    };
  }, [slug, doctorId]);
  return { snap, status };
}
