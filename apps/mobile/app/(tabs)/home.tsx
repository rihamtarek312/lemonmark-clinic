import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { AppointmentView } from '@lm/shared';
import { Badge, Button, ErrorNote, Loading, Panel, Screen, T, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';
import { api } from '../../src/lib/api';
import { useLoad } from '../../src/lib/use-load';
import { fmtDate, fmtTime } from '../../src/lib/format';
import { colors, space } from '../../src/theme';

export default function Home() {
  const { t, locale, clinic, pick } = useApp();
  const appts = useLoad(() => api<{ upcoming: AppointmentView[] }>('/me/appointments', { tenantId: clinic?.tenantId }), [clinic?.tenantId]);
  const next = appts.data?.upcoming[0];

  return (
    <Screen>
      <Title sub={pick(clinic?.name)}>{`${t.app.welcome}${clinic?.patient?.fullName ? `، ${clinic.patient.fullName.split(' ')[0]}` : ''}`}</Title>

      <T weight="medium" size={13} color={colors.muted}>{t.app.upcoming}</T>
      {appts.loading && !appts.data ? <Loading /> : appts.error ? <ErrorNote message={t.common.error} onRetry={appts.reload} /> : next ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/appointment/${next.id}`)}>
          <Panel style={{ padding: space(4), gap: space(2) }}>
            <T weight="semibold" size={18}>{fmtDate(next.serviceDate, locale)}</T>
            <T size={15}>{fmtTime(next.startAt, locale)} · {pick(next.doctor.name)}</T>
            <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
              <Badge tone={next.status === 'CHECKED_IN' ? 'primary' : 'neutral'} label={(t.state as Record<string, string>)[next.status]} />
              <T size={12} color={colors.muted} style={{ writingDirection: 'ltr' }}>{next.reference}</T>
            </View>
          </Panel>
        </Pressable>
      ) : (
        <Panel style={{ padding: space(4) }}><T color={colors.muted}>{t.app.noUpcoming}</T></Panel>
      )}

      <Button title={t.app.bookNow} onPress={() => router.push('/book')} />
      {next && next.status === 'CHECKED_IN' ? <Button variant="secondary" title={t.queue.title} onPress={() => router.push('/(tabs)/queue')} /> : null}
    </Screen>
  );
}
