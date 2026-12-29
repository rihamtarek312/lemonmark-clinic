'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, ErrorNote, Field, Input, Select } from '@/components/ui/primitives';
import { errorMessage, useI18n } from '@/lib/i18n';
import { useSession, type Catalog } from '@/lib/session';
import { ApiError } from '@/lib/api';
import { cn, pick } from '@/lib/utils';

export function useSubmit() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await fn();
      setSaved(true);
      return true;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      setError(code === 'VALIDATION_FAILED' ? (t.common.required + ' / ' + (e as ApiError).message) : code === 'FORBIDDEN' || code === 'LAST_OWNER' || code === 'SYSTEM_ROLE' || code === 'PLAN_LIMIT' || code === 'ALREADY_MEMBER' || code === 'SETUP_INCOMPLETE' ? (e as ApiError).message : errorMessage(code, t));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, saved, run, setError };
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-primary' : 'bg-line-strong')}
      >
        <span className={cn('absolute top-0.5 size-4 rounded-full bg-surface transition-all', checked ? 'start-[18px]' : 'start-0.5')} />
      </button>
      {label}
    </label>
  );
}

type Service = Catalog['services'][number];
export function ServiceForm({ initial, onDone }: { initial?: Service; onDone: () => void }) {
  const { t } = useI18n();
  const { api, reloadCatalog } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({
    nameAr: initial?.name.ar ?? '', nameEn: initial?.name.en ?? '',
    durationMinutes: String(initial?.durationMinutes ?? 20), priceEgp: initial?.priceEgp ?? '0',
    isPublic: initial?.isPublic ?? true, isActive: initial?.isActive ?? true,
    categoryAr: initial?.categoryAr ?? '', categoryEn: initial?.categoryEn ?? '',
  });
  const { locale } = useI18n();
  const ar = locale === 'ar';
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = { nameAr: f.nameAr, nameEn: f.nameEn, durationMinutes: Number(f.durationMinutes), priceEgp: Number(f.priceEgp), isPublic: f.isPublic, categoryAr: f.categoryAr.trim() || null, categoryEn: f.categoryEn.trim() || null, ...(initial ? { isActive: f.isActive } : {}) };
        if (await s.run(() => api(initial ? `/clinic/services/${initial.id}` : '/clinic/services', { method: initial ? 'PATCH' : 'POST', body }))) {
          await reloadCatalog();
          onDone();
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.admin.nameAr} htmlFor="sar"><Input id="sar" required value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
        <Field label={t.admin.nameEn} htmlFor="sen"><Input id="sen" required dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
        <Field label={t.admin.durationMinutes} htmlFor="sdur"><Input id="sdur" required inputMode="numeric" dir="ltr" value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label={ar ? 'القسم (عربي) — مثلًا: ليزر' : 'Category (Arabic)'} htmlFor="scar"><Input id="scar" value={f.categoryAr} onChange={(e) => setF({ ...f, categoryAr: e.target.value })} /></Field>
        <Field label={ar ? 'القسم (إنجليزي) — مثلًا: Laser' : 'Category (English)'} htmlFor="scen"><Input id="scen" dir="ltr" value={f.categoryEn} onChange={(e) => setF({ ...f, categoryEn: e.target.value })} /></Field>
        <Field label={t.admin.priceEgp} htmlFor="sprice"><Input id="sprice" required inputMode="decimal" dir="ltr" value={f.priceEgp} onChange={(e) => setF({ ...f, priceEgp: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
      </div>
      <Toggle checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })} label={t.admin.publicBooking} />
      {initial && <Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label={t.admin.active} />}
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.common.save}</Button>
    </form>
  );
}

type Doctor = Catalog['doctors'][number];
export function DoctorForm({ initial, onDone }: { initial?: Doctor; onDone: (id: string) => void }) {
  const { t, locale } = useI18n();
  const { api, catalog, reloadCatalog } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({
    nameAr: initial?.name.ar ?? '', nameEn: initial?.name.en ?? '', titleAr: initial?.title.ar ?? '', titleEn: initial?.title.en ?? '',
    bioAr: initial?.bio.ar ?? '', bioEn: initial?.bio.en ?? '', isBookable: initial?.isBookable ?? true,
    serviceIds: initial?.serviceIds ?? catalog?.services.filter((x) => x.isActive).map((x) => x.id) ?? [],
  });
  const toggleService = (id: string) => setF({ ...f, serviceIds: f.serviceIds.includes(id) ? f.serviceIds.filter((x) => x !== id) : [...f.serviceIds, id] });
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        let id = initial?.id ?? '';
        const body = { ...f, bioAr: f.bioAr || undefined, bioEn: f.bioEn || undefined };
        const ok = await s.run(async () => {
          if (initial) await api(`/clinic/doctors/${initial.id}`, { method: 'PATCH', body });
          else id = (await api<{ id: string }>('/clinic/doctors', { method: 'POST', body: { ...body, isBookable: undefined } })).id;
        });
        if (ok) {
          await reloadCatalog();
          onDone(id);
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.admin.nameAr} htmlFor="dar"><Input id="dar" required value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
        <Field label={t.admin.nameEn} htmlFor="den"><Input id="den" required dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
        <Field label={t.admin.titleAr} htmlFor="tar"><Input id="tar" value={f.titleAr} onChange={(e) => setF({ ...f, titleAr: e.target.value })} /></Field>
        <Field label={t.admin.titleEn} htmlFor="ten"><Input id="ten" dir="ltr" value={f.titleEn} onChange={(e) => setF({ ...f, titleEn: e.target.value })} /></Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">{t.admin.services}</legend>
        <div className="flex flex-wrap gap-2">
          {catalog?.services.filter((x) => x.isActive).map((x) => (
            <button key={x.id} type="button" aria-pressed={f.serviceIds.includes(x.id)} onClick={() => toggleService(x.id)}
              className={cn('h-8 rounded-md border px-3 text-[13px]', f.serviceIds.includes(x.id) ? 'border-primary bg-soft text-primary' : 'border-line-strong text-muted')}>
              {pick(x.name, locale)}
            </button>
          ))}
        </div>
      </fieldset>
      {initial && <Toggle checked={f.isBookable} onChange={(v) => setF({ ...f, isBookable: v })} label={t.admin.bookable} />}
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.common.save}</Button>
    </form>
  );
}

interface Shift { weekday: number; startTime: string; endTime: string }
/** ISO weekdays starting Saturday (Egyptian week). */
const WEEK = [6, 7, 1, 2, 3, 4, 5];

export function HoursEditor({ doctor, branchId, onDone }: { doctor: Doctor; branchId: string; onDone?: () => void }) {
  const { t, locale } = useI18n();
  const { api, reloadCatalog } = useSession();
  const s = useSubmit();
  const [shifts, setShifts] = useState<Shift[]>(doctor.schedule.filter((x) => x.branchId === branchId).map(({ weekday, startTime, endTime }) => ({ weekday, startTime, endTime })));
  const dayName = (wd: number) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, wd))); // 2024-01-01 is Monday
  const update = (i: number, patch: Partial<Shift>) => setShifts(shifts.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-3">
      <div className="divide-y divide-line rounded-md border border-line">
        {WEEK.map((wd) => {
          const rows = shifts.map((x, i) => ({ x, i })).filter(({ x }) => x.weekday === wd);
          return (
            <div key={wd} className="flex flex-wrap items-start gap-3 px-3 py-2.5">
              <p className="w-24 pt-2 text-sm font-medium">{dayName(wd)}</p>
              <div className="flex flex-1 flex-col gap-2">
                {rows.length === 0 && <p className="pt-2 text-sm text-subtle">{t.admin.dayOff}</p>}
                {rows.map(({ x, i }) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input type="time" dir="ltr" aria-label={t.admin.from} className="w-32" value={x.startTime} onChange={(e) => update(i, { startTime: e.target.value })} />
                    <span className="text-muted">–</span>
                    <Input type="time" dir="ltr" aria-label={t.admin.to} className="w-32" value={x.endTime} onChange={(e) => update(i, { endTime: e.target.value })} />
                    <Button type="button" size="icon" variant="ghost" aria-label={t.common.cancel} onClick={() => setShifts(shifts.filter((_, j) => j !== i))}><Trash2 /></Button>
                  </div>
                ))}
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShifts([...shifts, { weekday: wd, startTime: rows.length ? '17:00' : '10:00', endTime: rows.length ? '21:00' : '14:00' }])}>
                <Plus aria-hidden />{t.admin.addShift}
              </Button>
            </div>
          );
        })}
      </div>
      {s.error && <ErrorNote message={s.error} />}
      {s.saved && <p role="status" className="text-sm text-primary">{t.admin.saved}</p>}
      <Button
        loading={s.busy}
        onClick={async () => {
          if (await s.run(() => api(`/clinic/doctors/${doctor.id}/schedule`, { method: 'PUT', body: { branchId, weekly: shifts } }))) {
            await reloadCatalog();
            onDone?.();
          }
        }}
      >
        {t.common.save}
      </Button>
    </div>
  );
}

export function BranchForm({ initial, onDone }: { initial?: Catalog['branches'][number]; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { api, reloadCatalog } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({ nameAr: initial?.name.ar ?? '', nameEn: initial?.name.en ?? '', address: initial?.address ?? '', phone: initial?.phone ?? '', isActive: initial?.isActive ?? true, isPublic: initial?.isPublic ?? true });
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = { nameAr: f.nameAr, nameEn: f.nameEn, address: f.address || undefined, phone: f.phone || undefined, isPublic: f.isPublic, ...(initial ? { isActive: f.isActive } : {}) };
        if (await s.run(() => api(initial ? `/clinic/branches/${initial.id}` : '/clinic/branches', { method: initial ? 'PATCH' : 'POST', body }))) {
          await reloadCatalog();
          onDone();
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.admin.nameAr} htmlFor="bar"><Input id="bar" required value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
        <Field label={t.admin.nameEn} htmlFor="ben"><Input id="ben" required dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
        <Field label={t.admin.address} htmlFor="badr"><Input id="badr" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label={t.admin.phone} htmlFor="bph"><Input id="bph" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <Toggle checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })} label={locale === 'ar' ? 'يظهر في الحجز من الموقع والأبلكيشن' : 'Shown on the website and app booking'} />
      {initial && <Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label={t.admin.active} />}
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.common.save}</Button>
    </form>
  );
}

export interface RoleRow { id: string; key: string; nameAr: string; nameEn: string; isSystem: boolean; permissions: string[] }

export function StaffForm({ roles, onDone }: { roles: RoleRow[]; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { api } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({ fullName: '', email: '', roleKey: roles.find((r) => r.key === 'RECEPTIONIST')?.key ?? roles[0]?.key ?? '', temporaryPassword: '' });
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await s.run(() => api('/clinic/staff', { method: 'POST', body: f }))) onDone();
      }}
    >
      <Field label={t.booking.fullName} htmlFor="sfn"><Input id="sfn" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
      <Field label={t.admin.email} htmlFor="sem"><Input id="sem" type="email" required dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      <Field label={t.admin.role} htmlFor="srole">
        <Select id="srole" value={f.roleKey} onChange={(e) => setF({ ...f, roleKey: e.target.value })}>
          {roles.map((r) => <option key={r.id} value={r.key}>{locale === 'ar' ? r.nameAr : r.nameEn}</option>)}
        </Select>
      </Field>
      <Field label={t.admin.tempPassword} htmlFor="spw"><Input id="spw" type="text" autoComplete="new-password" required minLength={12} dir="ltr" value={f.temporaryPassword} onChange={(e) => setF({ ...f, temporaryPassword: e.target.value })} /></Field>
      {s.error && <ErrorNote message={s.error} />}
      <Button type="submit" loading={s.busy}>{t.admin.add}</Button>
    </form>
  );
}
