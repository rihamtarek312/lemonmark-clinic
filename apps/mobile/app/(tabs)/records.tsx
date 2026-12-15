import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Empty, ErrorNote, Loading, Panel, Screen, T, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';
import { api } from '../../src/lib/api';
import { useLoad } from '../../src/lib/use-load';
import { colors, radius, space } from '../../src/theme';

interface Records {
  prescriptions: { id: string; issuedAt: string; notes: string | null; doctor: { ar: string; en: string }; items: { drugName: string; strength: string | null; dose: string; frequency: string; duration: string | null; instructions: string | null }[] }[];
  labs: { id: string; testName: string; value: string; unit: string | null; referenceRange: string | null; flag: string | null; takenAt: string }[];
  ultrasounds: { id: string; kind: string; findings: string; impression: string | null; performedAt: string }[];
}
type Tab = 'rx' | 'labs' | 'us';

/** Only items the clinic has released: final prescriptions and results a clinician chose to share. */
export default function RecordsScreen() {
  const { t, locale, clinic, pick } = useApp();
  const q = useLoad(() => api<Records>('/me/records', { tenantId: clinic?.tenantId }), [clinic?.tenantId]);
  const [tab, setTab] = useState<Tab>('rx');
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  const tabs: [Tab, string][] = [['rx', t.clinical.prescriptions], ['labs', t.clinical.labs], ['us', t.clinical.ultrasound]];

  return (
    <Screen>
      <Title>{t.app.records}</Title>
      <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, padding: 3, borderWidth: 0.5, borderColor: colors.line }} accessibilityRole="tablist">
        {tabs.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)}
            style={{ flex: 1, paddingVertical: space(2), alignItems: 'center', borderRadius: radius.sm, backgroundColor: tab === k ? colors.soft : 'transparent' }}>
            <T size={13} weight={tab === k ? 'semibold' : 'regular'} color={tab === k ? colors.primary : colors.muted}>{label}</T>
          </Pressable>
        ))}
      </View>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorNote message={t.common.error} onRetry={q.reload} /> : (
        <>
          {tab === 'rx' && (q.data!.prescriptions.length === 0 ? <Empty title={t.common.empty} hint={t.app.recordsSoon} /> : q.data!.prescriptions.map((r) => (
            <Panel key={r.id} style={{ padding: space(4), gap: space(2) }}>
              <T weight="semibold">{fmt(r.issuedAt)}</T>
              <T size={13} color={colors.muted}>{pick(r.doctor)}</T>
              {r.items.map((i, k) => (
                <View key={k} style={{ paddingTop: space(2), borderTopWidth: 0.5, borderTopColor: colors.line }}>
                  <T weight="medium">{i.drugName}{i.strength ? ` ${i.strength}` : ''}</T>
                  <T size={14} color={colors.muted}>{i.dose} — {i.frequency}{i.duration ? ` — ${i.duration}` : ''}</T>
                  {i.instructions ? <T size={13}>{i.instructions}</T> : null}
                </View>
              ))}
            </Panel>
          )))}
          {tab === 'labs' && (q.data!.labs.length === 0 ? <Empty title={t.common.empty} hint={t.app.recordsSoon} /> : (
            <Panel>
              {q.data!.labs.map((l) => (
                <View key={l.id} style={{ padding: space(4), borderBottomWidth: 0.5, borderBottomColor: colors.line, gap: 2 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T weight="medium">{l.testName}</T>
                    <T>{l.value} {l.unit ?? ''}</T>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <T size={12} color={colors.muted}>{fmt(l.takenAt)}{l.referenceRange ? ` · ${l.referenceRange}` : ''}</T>
                    {l.flag ? <Badge tone="warning" label={l.flag} /> : null}
                  </View>
                </View>
              ))}
            </Panel>
          ))}
          {tab === 'us' && (q.data!.ultrasounds.length === 0 ? <Empty title={t.common.empty} hint={t.app.recordsSoon} /> : q.data!.ultrasounds.map((u) => (
            <Panel key={u.id} style={{ padding: space(4), gap: space(2) }}>
              <T weight="semibold">{fmt(u.performedAt)}</T>
              <T size={14}>{u.findings}</T>
              {u.impression ? <T size={14} color={colors.muted}>{u.impression}</T> : null}
            </Panel>
          )))}
          <T size={12} color={colors.muted}>{locale === 'ar' ? 'لأي استفسار عن نتائجك تواصلي مع طبيبك.' : 'Please discuss your results with your doctor.'}</T>
        </>
      )}
    </Screen>
  );
}
