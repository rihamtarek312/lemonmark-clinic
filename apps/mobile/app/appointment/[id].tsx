import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { AppointmentView } from '@lm/shared';
import { Badge, Button, ErrorNote, Input, Loading, Panel, Row, Screen, T, Title } from '../../src/ui/kit';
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
          {a.status === 'COMPLETED' ? <Feedback appointmentId={a.id} /> : null}
        </>
      )}
    </Screen>
  );
}

/** One rating per completed visit. Ratings are shown to the clinic without the patient's name. */
function Feedback({ appointmentId }: { appointmentId: string }) {
  const { locale, clinic } = useApp();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const ar = locale === 'ar';
  if (state === 'done') return <Panel><T>{ar ? 'شكراً لرأيك 🌿' : 'Thank you for your feedback 🌿'}</T></Panel>;
  return (
    <Panel>
      <T weight="semibold">{ar ? 'قيّمي زيارتك' : 'Rate your visit'}</T>
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} / 5`} accessibilityState={{ selected: rating === n }} onPress={() => setRating(n)} hitSlop={6}>
            <T size={28} color={n <= rating ? colors.primary : colors.line}>★</T>
          </Pressable>
        ))}
      </View>
      <Input label={ar ? 'تعليق (اختياري)' : 'Comment (optional)'} value={comment} onChangeText={setComment} multiline maxLength={1000} />
      {state === 'error' ? <ErrorNote message={ar ? 'حدث خطأ، حاولي مرة أخرى.' : 'Something went wrong, please try again.'} /> : null}
      <Button
        title={ar ? 'إرسال' : 'Send'}
        disabled={!rating}
        loading={state === 'busy'}
        onPress={async () => {
          setState('busy');
          try {
            await api('/me/feedback', { method: 'POST', tenantId: clinic?.tenantId, body: { appointmentId, rating, comment: comment.trim() || undefined } });
            setState('done');
          } catch {
            setState('error');
          }
        }}
      />
    </Panel>
  );
}
