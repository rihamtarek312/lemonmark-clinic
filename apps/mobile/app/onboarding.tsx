import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { PublicClinic } from '@lm/shared';
import { Button, ErrorNote, Input, Screen, T } from '../src/ui/kit';
import { useApp } from '../src/lib/app-state';
import { api, ApiError } from '../src/lib/api';
import { colors, space } from '../src/theme';

export default function Onboarding() {
  const { t, locale, setLocale, setPendingClinicCode, pick } = useApp();
  const [step, setStep] = useState(0);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [found, setFound] = useState<PublicClinic | null>(null);
  const slides = [t.app.onboarding1, t.app.onboarding2, t.app.onboarding3];

  return (
    <Screen scroll={false} style={{ flex: 1, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Pressable accessibilityRole="button" onPress={() => setLocale(locale === 'ar' ? 'en' : 'ar')} hitSlop={12}>
          <T size={14} color={colors.muted}>{t.common.language}</T>
        </Pressable>
      </View>

      {step < slides.length ? (
        <View style={{ gap: space(6), paddingBottom: space(8) }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: colors.primary }} />
          <T weight="semibold" size={28} style={{ lineHeight: 40 }}>{slides[step]}</T>
          <View style={{ flexDirection: 'row', gap: space(1.5) }} accessibilityLabel={`${step + 1} / ${slides.length}`}>
            {slides.map((_, i) => <View key={i} style={{ height: 4, flex: 1, borderRadius: 2, backgroundColor: i <= step ? colors.primary : colors.line }} />)}
          </View>
          <Button title={step === slides.length - 1 ? t.app.getStarted : t.common.next} onPress={() => setStep(step + 1)} />
        </View>
      ) : (
        <View style={{ gap: space(4), paddingBottom: space(8) }}>
          <T weight="semibold" size={24}>{t.app.joinClinic}</T>
          <Input label={t.app.clinicCode} autoCapitalize="characters" autoCorrect={false} value={code} onChangeText={(v) => { setCode(v.toUpperCase()); setFound(null); }} style={{ letterSpacing: 2 }} />
          {found ? (
            <View style={{ backgroundColor: colors.soft, padding: space(3), borderRadius: 6 }}>
              <T weight="medium">{pick(found.name)}</T>
            </View>
          ) : null}
          {err ? <ErrorNote message={err} /> : null}
          <Button
            title={found ? t.app.join : t.common.next}
            loading={busy}
            disabled={code.trim().length < 4}
            onPress={async () => {
              if (found) {
                setPendingClinicCode(code.trim());
                return router.replace('/(auth)/phone');
              }
              setBusy(true);
              setErr(null);
              try {
                setFound(await api<PublicClinic>(`/public/clinics/by-code/${encodeURIComponent(code.trim())}`, { auth: false }));
              } catch (e) {
                setErr(e instanceof ApiError && e.status === 404 ? (locale === 'ar' ? 'لم نجد عيادة بهذا الكود' : 'No clinic found with this code') : t.common.error);
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      )}
    </Screen>
  );
}
