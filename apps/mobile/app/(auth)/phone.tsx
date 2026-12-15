import { useState } from 'react';
import { router } from 'expo-router';
import { Button, ErrorNote, Input, Screen, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';
import { api, ApiError } from '../../src/lib/api';

export default function Phone() {
  const { t } = useApp();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Screen>
      <Title>{t.auth.phone}</Title>
      <Input label={t.auth.phone} hint="01xxxxxxxxx" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" value={phone} onChangeText={setPhone} style={{ writingDirection: 'ltr', textAlign: 'left' }} />
      {err ? <ErrorNote message={err} /> : null}
      <Button
        title={t.auth.sendCode}
        loading={busy}
        disabled={phone.replace(/\D/g, '').length < 10}
        onPress={async () => {
          setBusy(true);
          setErr(null);
          try {
            await api('/auth/patient/otp/request', { method: 'POST', auth: false, body: { phone } });
            router.push({ pathname: '/(auth)/code', params: { phone } });
          } catch (e) {
            setErr(e instanceof ApiError && (e.code === 'RATE_LIMITED' || e.code === 'OTP_COOLDOWN') ? t.auth.tooMany : e instanceof ApiError && e.code === 'VALIDATION_FAILED' ? t.auth.phone : t.common.error);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
