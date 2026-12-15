'use client';
import { useState } from 'react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Button, ErrorNote, Field, Input, Panel, PanelHeader } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

/** Account security. The platform owner can turn the sign-in verification code off for their own account. */
export default function AccountPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const { api, profile } = useSession();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const owner = profile.platformRole === 'SAAS_OWNER';
  const enabled = profile.mfaEnabled && !done;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api('/auth/mfa/disable', { method: 'POST', body: { password, code: code || undefined } });
      setDone(true);
    } catch (x) {
      const c = x instanceof ApiError ? x.code : '';
      setErr(c === 'INVALID_CREDENTIALS' ? (ar ? 'كلمة المرور غلط.' : 'Wrong password.')
        : c === 'MFA_INVALID' ? (ar ? 'الكود غلط أو اتستخدم قبل كده. استني الكود الجاي.' : 'Wrong or already-used code. Wait for the next one.')
          : c === 'RATE_LIMITED' ? (ar ? 'محاولات كتير. جربي بعد 15 دقيقة.' : 'Too many attempts. Try again in 15 minutes.')
            : (ar ? 'حصلت مشكلة. جربي تاني.' : 'Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={ar ? 'أمان الحساب' : 'Account security'} />
      <Panel className="max-w-lg">
        <PanelHeader title={ar ? 'كود التحقق عند الدخول' : 'Sign-in verification code'} />
        <div className="space-y-4 p-4">
          <p className="flex items-center gap-2 text-sm">
            {enabled ? <ShieldCheck className="size-4 text-primary" aria-hidden /> : <ShieldOff className="size-4 text-muted" aria-hidden />}
            {enabled ? (ar ? 'مفعّل: بيتطلب كود من تطبيق المصادقة مع كل دخول.' : 'On: a code from your authenticator app is asked at every sign-in.')
              : (ar ? 'متوقف: الدخول بكلمة المرور بس.' : 'Off: sign-in with password only.')}
          </p>
          {!owner && <p className="text-sm text-muted">{ar ? 'الكود مطلوب لحسابك حسب دورك في العيادة.' : 'Your role in the clinic requires the code.'}</p>}
          {owner && enabled && (
            <form onSubmit={submit} className="space-y-4">
              <p className="text-sm text-muted">{ar ? 'لإيقافه اكتبي كلمة المرور وكود حالي من التطبيق. ده بيأثر على حسابك بس، والدكتور هيفضل بالكود.' : 'To turn it off, enter your password and a current code. This affects your account only.'}</p>
              <Field label={ar ? 'كلمة المرور' : 'Password'} htmlFor="pw"><Input id="pw" type="password" autoComplete="current-password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              <Field label={ar ? 'كود التحقق' : 'Verification code'} htmlFor="code"><Input id="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} className="tabular tracking-[0.4em]" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
              {err && <ErrorNote message={err} />}
              <Button type="submit" variant="secondary" loading={busy} disabled={code.length !== 6}>{ar ? 'إيقاف كود التحقق' : 'Turn off verification code'}</Button>
            </form>
          )}
          {done && <p className="text-sm">{ar ? 'تم. من الدخول الجاي هتدخلي بكلمة المرور بس.' : 'Done. From your next sign-in, password only.'}</p>}
        </div>
      </Panel>
    </>
  );
}
