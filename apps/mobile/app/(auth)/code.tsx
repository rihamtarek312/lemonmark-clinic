import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, ErrorNote, Input, Screen, Title } from '../../src/ui/kit';
import { useApp, type ClinicRef } from '../../src/lib/app-state';
import { api, ApiError, saveSession } from '../../src/lib/api';

export default function Code() {
  const { t, setSignedIn, setClinic, pendingClinicCode } = useApp();
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ accessToken: string; refreshToken: string }>('/auth/patient/otp/verify', { method: 'POST', auth: false, body: { phone, code } });
      await saveSession(r.accessToken, r.refreshToken);
      setSignedIn(true);
      const mine = await api<ClinicRef[]>('/me/clinics');
      if (mine.length && !pendingClinicCode) {
        await setClinic(mine[0]);
        router.replace('/(tabs)/home');
      } else {
        router.replace('/(auth)/join');
      }
    } catch (e) {
      setErr(e instanceof ApiError && e.code === 'RATE_LIMITED' ? t.auth.tooMany : t.common.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title sub={`${t.auth.codeSent} ${phone}`}>{t.auth.code}</Title>
      <Input label={t.auth.code} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} style={{ letterSpacing: 8, writingDirection: 'ltr', textAlign: 'center', fontSize: 22 }} />
      {err ? <ErrorNote message={err} /> : null}
      <Button title={t.auth.verify} loading={busy} disabled={code.length !== 6} onPress={verify} />
      <Button variant="ghost" title={t.auth.resend} onPress={() => api('/auth/patient/otp/request', { method: 'POST', auth: false, body: { phone } }).catch(() => setErr(t.auth.tooMany))} />
    </Screen>
  );
}
