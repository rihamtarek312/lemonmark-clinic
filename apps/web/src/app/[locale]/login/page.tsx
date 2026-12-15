'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { Button, ErrorNote, Field, Input } from '@/components/ui/primitives';
import { LocaleSwitch } from '@/components/locale-switch';
import { errorMessage, useI18n } from '@/lib/i18n';
import { API_URL, setAccessToken } from '@/lib/api';

type Stage = 'password' | 'totp' | 'enrol';

function LoginForm() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [secret, setSecret] = useState<{ secret: string; qr: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = (d: { accessToken: string; profile: { platformRole: string; memberships: unknown[] } }) => {
    setAccessToken('staff', d.accessToken);
    router.replace(d.profile.platformRole === 'SAAS_OWNER' && d.profile.memberships.length === 0 ? `/${locale}/platform` : `/${locale}/reception`);
  };

  const fail = (code: string) => {
    setError(code === 'MFA_INVALID' ? t.mfa.invalid : code === 'MFA_SETUP_EXPIRED' || (code === 'UNAUTHORIZED' && stage === 'enrol') ? t.mfa.expired : errorMessage(code, t));
    setBusy(false);
  };

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await fetch('/api/session/staff/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, ...(stage === 'totp' ? { totp: code } : {}) }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (d?.error?.code === 'MFA_REQUIRED') {
        setStage('totp');
        setBusy(false);
        return;
      }
      return fail(d?.error?.code ?? 'ERROR');
    }
    if (d.mfaEnrollmentRequired) {
      setSetupToken(d.setupToken);
      setStage('enrol');
      setBusy(false);
      return;
    }
    finish(d);
  }

  // Fetch a fresh secret when the enrolment step opens.
  useEffect(() => {
    if (stage !== 'enrol' || !setupToken) return;
    (async () => {
      const r = await fetch(`${API_URL}/v1/auth/mfa/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ setupToken }) });
      const d = await r.json();
      if (!r.ok) return fail(d?.error?.code ?? 'ERROR');
      setSecret({ secret: d.secret, qr: await QRCode.toDataURL(d.otpauthUri, { margin: 1, width: 192, color: { dark: '#202B29', light: '#FFFFFF' } }) });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, setupToken]);

  async function submitEnrol(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await fetch('/api/session/staff/mfa-enable', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ setupToken, code }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return fail(d?.error?.code ?? 'ERROR');
    finish(d);
  }

  return (
    <main className="flex min-h-dvh flex-col">
      <div className="flex justify-end p-4">
        <LocaleSwitch />
      </div>
      <div className="flex flex-1 items-start justify-center px-4 pt-[8vh]">
        <div className="w-full max-w-sm">
          <div className="mb-6 h-1 w-10 rounded-full bg-primary" aria-hidden />
          {stage !== 'enrol' ? (
            <>
              <h1 className="mb-8 text-xl font-semibold">{stage === 'totp' ? t.mfa.title : t.auth.staffLogin}</h1>
              <form onSubmit={submitLogin} className="space-y-4" noValidate>
                {stage === 'password' ? (
                  <>
                    <Field label={t.auth.email} htmlFor="email">
                      <Input id="email" type="email" autoComplete="username" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} />
                    </Field>
                    <Field label={t.auth.password} htmlFor="password">
                      <Input id="password" type="password" autoComplete="current-password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} />
                    </Field>
                  </>
                ) : (
                  <Field label={t.mfa.code} htmlFor="totp" hint={t.mfa.enterCode}>
                    <Input id="totp" inputMode="numeric" autoComplete="one-time-code" autoFocus dir="ltr" maxLength={6} className="tabular tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                  </Field>
                )}
                {error && <ErrorNote message={error} />}
                <Button type="submit" className="w-full" size="lg" loading={busy} disabled={stage === 'totp' && code.length !== 6}>
                  {t.auth.signIn}
                </Button>
              </form>
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold">{t.mfa.setupTitle}</h1>
              <p className="mt-1 text-sm text-muted">{t.mfa.setupIntro}</p>
              <ol className="mt-6 space-y-5 text-sm">
                <li><span className="tabular me-2 text-muted">1.</span>{t.mfa.step1}</li>
                <li>
                  <span className="tabular me-2 text-muted">2.</span>{t.mfa.step2}
                  {secret ? (
                    <div className="mt-3 flex flex-col items-center gap-2 rounded-lg border border-line bg-surface p-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={secret.qr} alt="QR" width={192} height={192} />
                      <p className="text-xs text-muted">{t.mfa.manualKey}</p>
                      <code className="tabular break-all text-center text-xs" dir="ltr">{secret.secret.match(/.{1,4}/g)?.join(' ')}</code>
                    </div>
                  ) : (
                    <div className="mt-3 h-56 animate-pulse rounded-lg bg-line/60" />
                  )}
                </li>
                <li>
                  <span className="tabular me-2 text-muted">3.</span>{t.mfa.step3}
                  <form onSubmit={submitEnrol} className="mt-3 space-y-3">
                    <Input aria-label={t.mfa.code} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} className="tabular tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                    {error && <ErrorNote message={error} />}
                    <Button type="submit" className="w-full" size="lg" loading={busy} disabled={code.length !== 6 || !secret}>{t.mfa.enable}</Button>
                  </form>
                </li>
              </ol>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
