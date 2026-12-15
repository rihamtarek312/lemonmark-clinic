import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Badge, Empty, ErrorNote, Loading, Panel, Row, Screen, T, Title } from '../src/ui/kit';
import { useApp } from '../src/lib/app-state';
import { api } from '../src/lib/api';
import { useLoad } from '../src/lib/use-load';
import { fmtDate } from '../src/lib/format';
import { colors, space } from '../src/theme';

interface Journey { enabled: boolean; cycle: { cycleNumber: number; treatmentType: string; status: string; startDate: string | null; triggerAt: string | null; betaHcgDate: string | null; medications: { drugName: string; dose: string; route: string | null; timeOfDay: string | null; startDate: string; endDate: string | null; instructions: string | null }[] } | null }

const STEPS = ['PLANNED', 'STIMULATION', 'TRIGGERED', 'RETRIEVED', 'FERTILIZATION', 'TRANSFERRED', 'PREGNANCY_TEST', 'COMPLETED'];
const LABELS: Record<string, [string, string]> = {
  PLANNED: ['التحضير', 'Preparation'], STIMULATION: ['التنشيط', 'Stimulation'], TRIGGERED: ['إبرة التفجير', 'Trigger'], RETRIEVED: ['سحب البويضات', 'Retrieval'],
  FERTILIZATION: ['التلقيح', 'Fertilization'], TRANSFERRED: ['الإرجاع', 'Transfer'], FREEZE_ALL: ['التجميد', 'Freezing'], PREGNANCY_TEST: ['تحليل الحمل', 'Pregnancy test'], COMPLETED: ['انتهت', 'Completed'],
};

/** Medication schedule exactly as the clinician entered and approved it — never modified by the app. */
export default function IvfJourney() {
  const { t, locale, clinic } = useApp();
  const q = useLoad(() => api<Journey>('/me/ivf', { tenantId: clinic?.tenantId }), [clinic?.tenantId]);
  const c = q.data?.cycle;
  const idx = c ? STEPS.indexOf(c.status === 'FREEZE_ALL' ? 'TRANSFERRED' : c.status) : -1;
  const label = (s: string) => LABELS[s]?.[locale === 'ar' ? 0 : 1] ?? s;
  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={12}><T color={colors.muted}>{t.common.back}</T></Pressable>
      <Title>{t.ivf.tab}</Title>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorNote message={t.common.error} onRetry={q.reload} /> : !c ? <Empty title={t.common.empty} /> : (
        <>
          <Panel style={{ padding: space(4), gap: space(3) }}>
            <T weight="semibold">{t.ivf.cycle} {c.cycleNumber} · {c.treatmentType}</T>
            {STEPS.map((s, i) => (
              <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i <= idx ? colors.primary : colors.line }} />
                <T size={14} weight={i === idx ? 'semibold' : 'regular'} color={i <= idx ? colors.ink : colors.subtle}>{label(s)}</T>
              </View>
            ))}
          </Panel>
          {c.betaHcgDate ? <Panel><Row label={t.ivf.betaHcg} value={fmtDate(c.betaHcgDate, locale, { day: 'numeric', month: 'long' })} /></Panel> : null}
          <T weight="medium" size={13} color={colors.muted}>{t.ivf.meds}</T>
          {c.medications.length === 0 ? <Empty title={t.common.empty} /> : c.medications.map((m, i) => (
            <Panel key={i} style={{ padding: space(4), gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T weight="medium">{m.drugName}</T>
                {m.timeOfDay ? <Badge tone="primary" label={m.timeOfDay} /> : null}
              </View>
              <T size={14}>{m.dose}{m.route ? ` · ${m.route}` : ''}</T>
              <T size={12} color={colors.muted}>{fmtDate(m.startDate, locale, { day: 'numeric', month: 'short' })}{m.endDate ? ` → ${fmtDate(m.endDate, locale, { day: 'numeric', month: 'short' })}` : ''}</T>
              {m.instructions ? <T size={13}>{m.instructions}</T> : null}
            </Panel>
          ))}
          <T size={12} color={colors.muted}>{locale === 'ar' ? 'لا تغيّري أي جرعة دون الرجوع لطبيبك.' : 'Do not change any dose without speaking to your doctor.'}</T>
        </>
      )}
    </Screen>
  );
}
