import { useState } from 'react';
import { Pressable } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { AppointmentView } from '@lm/shared';
import { Badge, Button, ErrorNote, Loading, Panel, Row, Screen, T, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';
import { api, ApiError } from '../../src/lib/api';
import { useLoad } from '../../src/lib/use-load';
import { fmtDate, fmtTime } from '../../src/lib/format';
import { colors } from '../../src/theme';

/** Appointment details; also the booking-confirmation screen when opened with ?new=1. */
export default function AppointmentDetails() {
  const { id, new: isNew } = useLocalSearchParams<{ id: string; new?: string }>();
  const { t, locale, clinic, pick } = useApp();
  const q = useLoad(async () => {
    const r = await api<{ upcoming: AppointmentView[]; past: AppointmentView[] }>('/me/appointments', { tenantId: clinic?.tenantId });
    return [...r.upcoming, ...r.past].find((a) => a.id === id) ?? null;
  }, [id, clinic?.tenantId]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const a = q.data;

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => (isNew ? router.replace('/(tabs)/home') : router.back())} hitSlop={12}>
        <T color={colors.muted}>{t.common.back}</T>
      </Pressable>
      {q.loading && !a ? <Loading /> : !a ? <ErrorNote message={t.common.error} onRetry={q.reload} /> : (
        <>
          <Title sub={isNew ? t.booking.confirmed : undefined}>{fmtDate(a.serviceDate, locale)}</Title>
          <Badge tone={a.status === 'CANCELLED' ? 'danger' : 'primary'} label={(t.state as Record<string, string>)[a.status]} />
          <Panel>
            <Row label={t.booking.reference} value={a.reference} />
            <Row label={t.booking.slot} value={fmtTime(a.startAt, locale)} />
            <Row label={t.booking.doctor} value={pick(a.doctor.name)} />
            <Row label={t.booking.service} value={pick(a.service.name)} />
            <Row label={t.booking.branch} value={pick(a.branch.name)} />
          </Panel>
          {err ? <ErrorNote message={err} /> : null}
          {['BOOKED', 'CONFIRMED'].includes(a.status) ? (
            <Button
              variant="danger"
              title={t.booking.cancelBooking}
              loading={busy}
              onPress={async () => {
                setBusy(true);
                setErr(null);
                try {
                  await api(`/me/appointments/${a.id}/cancel`, { method: 'POST', tenantId: clinic?.tenantId, body: {} });
                  await q.reload();
                } catch (e) {
                  setErr(e instanceof ApiError && e.code === 'CANCELLATION_WINDOW_PASSED' ? (locale === 'ar' ? 'الإلغاء من التطبيق غير متاح الآن، من فضلك اتصلي بالعيادة.' : 'Online cancellation has closed; please call the clinic.') : t.common.error);
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}
