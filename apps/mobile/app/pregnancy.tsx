import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Empty, ErrorNote, Loading, Panel, Row, Screen, T, Title } from '../src/ui/kit';
import { useApp } from '../src/lib/app-state';
import { api } from '../src/lib/api';
import { useLoad } from '../src/lib/use-load';
import { fmtDate, fmtNum } from '../src/lib/format';
import { colors, space } from '../src/theme';

interface Tracker { enabled: boolean; pregnancy: { eddConfirmed: string | null; gestationalAge: { weeks: number; days: number } | null; upcoming: { title: string; dueDate: string }[]; visits: { date: string; gaWeeks: number | null }[] } | null }

/** Shows only what the doctor shared: confirmed due date, gestational age, and the follow-up plan. */
export default function PregnancyTracker() {
  const { t, locale, clinic } = useApp();
  const q = useLoad(() => api<Tracker>('/me/pregnancy', { tenantId: clinic?.tenantId }), [clinic?.tenantId]);
  const p = q.data?.pregnancy;
  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={12}><T color={colors.muted}>{t.common.back}</T></Pressable>
      <Title>{t.preg.tab}</Title>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorNote message={t.common.error} onRetry={q.reload} /> : !p ? <Empty title={t.common.empty} /> : (
        <>
          <Panel style={{ padding: space(5), alignItems: 'center', gap: space(1) }}>
            <T size={13} color={colors.muted}>{t.preg.ga}</T>
            <T weight="semibold" size={40} color={colors.primary}>{p.gestationalAge ? `${fmtNum(p.gestationalAge.weeks, locale)}${t.preg.weeksShort} ${fmtNum(p.gestationalAge.days, locale)}${t.preg.daysShort}` : '—'}</T>
            {p.eddConfirmed ? <T size={14}>{t.preg.eddConfirmed}: {fmtDate(p.eddConfirmed, locale, { day: 'numeric', month: 'long', year: 'numeric' })}</T> : null}
          </Panel>
          {p.upcoming.length ? (
            <>
              <T weight="medium" size={13} color={colors.muted}>{t.preg.schedule}</T>
              <Panel>{p.upcoming.map((u, i) => <Row key={i} label={u.title} value={fmtDate(u.dueDate, locale, { day: 'numeric', month: 'short' })} />)}</Panel>
            </>
          ) : null}
          <View><T size={12} color={colors.muted}>{locale === 'ar' ? 'هذه المعلومات من طبيبك. لأي عرض مقلق تواصلي مع العيادة فورًا.' : 'This information comes from your doctor. Contact the clinic promptly about any worrying symptom.'}</T></View>
        </>
      )}
    </Screen>
  );
}
