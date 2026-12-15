import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { AppointmentView } from '@lm/shared';
import { Badge, Button, Empty, ErrorNote, Loading, Panel, Screen, T, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';
import { api } from '../../src/lib/api';
import { useLoad } from '../../src/lib/use-load';
import { fmtDate, fmtTime } from '../../src/lib/format';
import { colors, space } from '../../src/theme';

export function ApptRow({ a }: { a: AppointmentView }) {
  const { t, locale, pick } = useApp();
  const tone = a.status === 'CANCELLED' || a.status === 'NO_SHOW' ? 'danger' : a.status === 'CHECKED_IN' ? 'primary' : 'neutral';
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/appointment/${a.id}`)} style={{ padding: space(4), gap: space(1), borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T weight="medium">{fmtDate(a.serviceDate, locale, { day: 'numeric', month: 'short', weekday: 'short' })}</T>
        <T>{fmtTime(a.startAt, locale)}</T>
      </View>
      <T size={13} color={colors.muted}>{pick(a.doctor.name)}</T>
      <Badge tone={tone} label={(t.state as Record<string, string>)[a.status]} />
    </Pressable>
  );
}

export default function Appointments() {
  const { t, locale, clinic } = useApp();
  const q = useLoad(() => api<{ upcoming: AppointmentView[]; past: AppointmentView[] }>('/me/appointments', { tenantId: clinic?.tenantId }), [clinic?.tenantId]);
  return (
    <Screen>
      <Title>{t.app.appointments}</Title>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorNote message={t.common.error} onRetry={q.reload} /> : (
        <>
          {q.data!.upcoming.length ? <Panel>{q.data!.upcoming.map((a) => <ApptRow key={a.id} a={a} />)}</Panel> : <Empty title={t.app.noUpcoming} action={<Button title={t.app.bookNow} onPress={() => router.push('/book')} />} />}
          {q.data!.past.length ? (
            <>
              <T weight="medium" size={13} color={colors.muted}>{locale === 'ar' ? 'السابقة' : 'Past'}</T>
              <Panel>{q.data!.past.slice(0, 20).map((a) => <ApptRow key={a.id} a={a} />)}</Panel>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
