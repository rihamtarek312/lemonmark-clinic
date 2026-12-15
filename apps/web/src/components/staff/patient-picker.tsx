'use client';
import { MaritalFields, maritalBody, emptyMarital, type MaritalValue } from '@/components/patients/marital';
import { useEffect, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import { PERMISSIONS as P } from '@lm/shared';
import { Button, ErrorNote, Field, Input } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

export interface PatientLite {
  id: string;
  mrn: string;
  fullName: string;
  phone: string;
}

export function PatientPicker({ value, onChange }: { value: PatientLite | null; onChange: (p: PatientLite | null) => void }) {
  const { t, locale } = useI18n();
  const { api, can } = useSession();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PatientLite[]>([]);
  const [mode, setMode] = useState<'search' | 'new'>('search');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [marital, setMarital] = useState<MaritalValue>(emptyMarital);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== 'search' || q.trim().length < 2) return setResults([]);
    const id = setTimeout(() => {
      api<PatientLite[]>('/patients', { query: { q } }).then(setResults).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(id);
  }, [q, mode, api]);

  if (value)
    return (
      <div className="flex items-center justify-between rounded-md border border-line bg-soft/50 px-3 py-2.5">
        <div>
          <p className="text-sm font-medium">{value.fullName}</p>
          <p className="text-xs text-muted" dir="ltr">{value.mrn} · {value.phone}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>{locale === 'ar' ? 'تغيير' : 'Change'}</Button>
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-md bg-canvas p-1" role="tablist">
        {(['search', 'new'] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn('h-8 flex-1 rounded-sm text-[13px] text-muted', mode === m && 'bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]')}
          >
            {m === 'search' ? t.patient.existing : t.patient.newPatient}
          </button>
        ))}
      </div>
      {mode === 'search' ? (
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <Input className="ps-9" placeholder={locale === 'ar' ? 'الاسم أو الموبايل أو رقم الملف' : 'Name, mobile or file no.'} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t.common.search} />
          </div>
          {results.length > 0 && (
            <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto rounded-md border border-line">
              {results.map((p) => (
                <li key={p.id}>
                  <button className="flex w-full items-center justify-between px-3 py-2 text-start hover:bg-canvas" onClick={() => onChange(p)}>
                    <span className="text-sm">{p.fullName}</span>
                    <span className="text-xs text-muted" dir="ltr">{p.phone}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : can(P.PATIENT_REGISTER) ? (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              const p = await api<PatientLite>('/patients', { method: 'POST', body: { fullName: name, phone, ...(dob ? { dateOfBirth: dob } : {}), ...maritalBody(marital) } });
              onChange(p);
            } catch (e) {
              setErr(e instanceof ApiError && e.code === 'VALIDATION_FAILED' ? (locale === 'ar' ? 'تأكدي من الاسم ورقم الموبايل' : 'Check the name and mobile number') : t.common.error);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={t.booking.fullName} htmlFor="pname"><Input id="pname" required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t.auth.phone} htmlFor="pphone" hint="01xxxxxxxxx"><Input id="pphone" required inputMode="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label={t.booking.dob} htmlFor="pdob"><Input id="pdob" type="date" dir="ltr" value={dob} onChange={(e) => setDob(e.target.value)} /></Field>
          <MaritalFields value={marital} onChange={setMarital} idPrefix="pp" />
          {err && <ErrorNote message={err} />}
          <Button type="submit" variant="secondary" className="w-full" loading={busy}><UserPlus aria-hidden />{t.patient.register}</Button>
        </form>
      ) : null}
    </div>
  );
}
