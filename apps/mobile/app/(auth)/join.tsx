import { useState } from 'react';
import { router } from 'expo-router';
import { Button, ErrorNote, Input, Screen, Title } from '../../src/ui/kit';
import { useApp, type ClinicRef } from '../../src/lib/app-state';
import { api, ApiError } from '../../src/lib/api';

/** Links the verified phone to a clinic. Reception-registered files with the same phone are linked automatically. */
export default function Join() {
  const { t, locale, pendingClinicCode, setPendingClinicCode, setClinic } = useApp();
  const [clinicCode, setClinicCode] = useState(pendingClinicCode ?? '');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <Screen>
      <Title>{t.app.joinClinic}</Title>
      {!pendingClinicCode ? <Input label={t.app.clinicCode} autoCapitalize="characters" value={clinicCode} onChangeText={(v) => setClinicCode(v.toUpperCase())} /> : null}
      <Input label={t.booking.fullName} autoComplete="name" textContentType="name" value={fullName} onChangeText={setFullName} />
      {err ? <ErrorNote message={err} /> : null}
      <Button
        title={t.app.join}
        loading={busy}
        disabled={fullName.trim().length < 2 || clinicCode.trim().length < 4}
        onPress={async () => {
          setBusy(true);
          setErr(null);
          try {
            const c = await api<ClinicRef>('/me/clinics/join', { method: 'POST', body: { clinicCode: clinicCode.trim(), fullName: fullName.trim() } });
            await setClinic(c);
            setPendingClinicCode(null);
            router.replace('/(tabs)/home');
          } catch (e) {
            setErr(e instanceof ApiError && e.status === 404 ? (locale === 'ar' ? 'لم نجد عيادة بهذا الكود' : 'No clinic found with this code') : t.common.error);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
