'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { Toggle, useSubmit } from '@/components/admin/forms';
import { Button, ErrorNote, Field, Input, Panel, PanelHeader, Select, Skeleton } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function ClinicSettingsPage() {
  const { t, locale } = useI18n();
  const { api, catalog, reloadCatalog } = useSession();
  const s = useSubmit();
  const [f, setF] = useState<Record<string, string>>({});
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    if (!catalog) return;
    const st = catalog.settings;
    setF({
      nameAr: catalog.tenant.name.ar, nameEn: catalog.tenant.name.en,
      brandPrimary: catalog.tenant.brandPrimary, brandSecondary: catalog.tenant.brandSecondary, background: catalog.tenant.background,
      bookingWindowDays: String(st?.bookingWindowDays ?? 30), minBookingNoticeMinutes: String(st?.minBookingNoticeMinutes ?? 60),
      cancellationNoticeHours: String(st?.cancellationNoticeHours ?? 12), slotIntervalMinutes: String(st?.slotIntervalMinutes ?? 15),
      queueNotifyAhead: String(st?.queueNotifyAhead ?? 2),
      publicBookingRequests: st?.publicBookingRequests ? '1' : '',
      showPricesOnline: st?.showPricesOnline === false ? '' : '1',
    });
  }, [catalog]);

  if (!catalog || !f.nameAr) return <Skeleton className="h-96" />;
  const num = (k: string) => Number(f[k]);
  const link = `${origin}/${locale}/book/${catalog.tenant.slug}`;

  return (
    <>
      <PageHeader title={t.admin.settings} actions={!catalog.tenant.setupCompleted && <Link className="text-sm text-primary hover:underline" href={`/${locale}/admin/setup`}>{t.admin.setup}</Link>} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <form
          className="space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await s.run(() => api('/clinic/settings', { method: 'PATCH', body: {
              nameAr: f.nameAr, nameEn: f.nameEn, brandPrimary: f.brandPrimary, brandSecondary: f.brandSecondary, background: f.background,
              bookingWindowDays: num('bookingWindowDays'), minBookingNoticeMinutes: num('minBookingNoticeMinutes'),
              cancellationNoticeHours: num('cancellationNoticeHours'), slotIntervalMinutes: num('slotIntervalMinutes'), queueNotifyAhead: num('queueNotifyAhead'),
              publicBookingRequests: f.publicBookingRequests === '1',
              showPricesOnline: f.showPricesOnline === '1',
            } }))) await reloadCatalog();
          }}
        >
          <Panel>
            <PanelHeader title={t.admin.branding} />
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <Field label={t.admin.clinicNameAr} htmlFor="nar"><Input id="nar" required value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
              <Field label={t.admin.clinicNameEn} htmlFor="nen"><Input id="nen" required dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
              {(['brandPrimary', 'brandSecondary', 'background'] as const).map((k) => (
                <Field key={k} label={k === 'brandPrimary' ? t.admin.primaryColor : k === 'brandSecondary' ? t.admin.secondaryColor : locale === 'ar' ? 'لون الخلفية' : 'Background color'} htmlFor={k}>
                  <div className="flex items-center gap-2">
                    <input type="color" aria-label={k} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.toUpperCase() })} className="h-9 w-12 cursor-pointer rounded-md border border-line-strong bg-surface p-1" />
                    <Input id={k} dir="ltr" className="tabular" value={f[k]} pattern="#[0-9a-fA-F]{6}" onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                  </div>
                </Field>
              ))}
            </div>
          </Panel>
          <Panel>
            <PanelHeader title={t.admin.booking} />
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              {([['bookingWindowDays', t.admin.bookingWindowDays], ['minBookingNoticeMinutes', t.admin.minNotice], ['cancellationNoticeHours', t.admin.cancelHours], ['queueNotifyAhead', t.admin.notifyAhead]] as const).map(([k, label]) => (
                <Field key={k} label={label} htmlFor={k}><Input id={k} inputMode="numeric" dir="ltr" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} /></Field>
              ))}
              <Field label={t.admin.slotInterval} htmlFor="slot">
                <Select id="slot" value={f.slotIntervalMinutes} onChange={(e) => setF({ ...f, slotIntervalMinutes: e.target.value })}>
                  {[5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Toggle
                  checked={f.publicBookingRequests === '1'}
                  onChange={(v) => setF({ ...f, publicBookingRequests: v ? '1' : '' })}
                  label={locale === 'ar' ? 'الحجز من الموقع بدون كود SMS (الاستقبال يأكد الحجز بالتليفون)' : 'Website booking without SMS code (reception confirms by phone)'}
                />
                <div className="mt-3">
                  <Toggle
                    checked={f.showPricesOnline === '1'}
                    onChange={(v) => setF({ ...f, showPricesOnline: v ? '1' : '' })}
                    label={locale === 'ar' ? 'إظهار الأسعار في الموقع والأبلكيشن' : 'Show prices on the website and app'}
                  />
                </div>
              </div>
            </div>
          </Panel>
          {s.error && <ErrorNote message={s.error} />}
          <div className="flex items-center gap-3">
            <Button type="submit" loading={s.busy}>{t.common.save}</Button>
            {s.saved && <span role="status" className="text-sm text-primary">{t.admin.saved}</span>}
          </div>
        </form>
        <div className="space-y-5">
          <Panel>
            <PanelHeader title={t.admin.clinicCode} />
            <div className="p-4">
              <p className="tabular text-3xl font-semibold tracking-[0.2em] text-primary" dir="ltr">{catalog.tenant.clinicCode}</p>
            </div>
          </Panel>
          <Panel>
            <PanelHeader title={t.admin.bookingLink} />
            <div className="flex items-center gap-2 p-4">
              <code className="min-w-0 flex-1 truncate text-xs" dir="ltr">{link}</code>
              <Button size="icon" variant="ghost" aria-label="Copy" onClick={() => navigator.clipboard.writeText(link)}><Copy /></Button>
            </div>
          </Panel>
          <Panel>
            <PanelHeader title={locale === 'ar' ? 'الدفع أونلاين' : 'Online payment'} />
            <div className="p-4"><Toggle checked={false} onChange={() => undefined} label={locale === 'ar' ? 'غير متاح حتى ربط Paymob' : 'Unavailable until Paymob is connected'} /></div>
          </Panel>
        </div>
      </div>
    </>
  );
}
