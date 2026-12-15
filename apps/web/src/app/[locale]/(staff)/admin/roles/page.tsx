'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { useSubmit, type RoleRow } from '@/components/admin/forms';
import { Badge, Button, ErrorNote, Field, Input, Panel, PanelHeader, Skeleton } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';

const PERM_LABELS: Record<string, [string, string]> = {
  'tenant.settings.manage': ['إعدادات العيادة', 'Clinic settings'],
  'branch.manage': ['الفروع', 'Branches'],
  'staff.manage': ['فريق العمل', 'Staff'],
  'role.manage': ['الأدوار', 'Roles'],
  'service.manage': ['الخدمات والأسعار', 'Services & prices'],
  'schedule.manage': ['مواعيد العمل', 'Working hours'],
  'doctor.manage': ['الأطباء', 'Doctors'],
  'patient.register': ['تسجيل المرضى', 'Register patients'],
  'patient.demographics.read': ['بيانات التعريف', 'Patient identification'],
  'appointment.read': ['عرض المواعيد', 'View appointments'],
  'appointment.manage': ['إدارة المواعيد', 'Manage appointments'],
  'queue.read': ['عرض الطابور', 'View queue'],
  'queue.operate': ['تشغيل الطابور', 'Operate queue'],
  'queue.reorder': ['ترتيب الطابور', 'Reorder queue'],
  'queue.prioritize': ['الحالات العاجلة', 'Urgent priority'],
  'queue.control': ['إيقاف/تأخير الطابور', 'Pause / delay queue'],
  'clinical.read': ['قراءة السجل الطبي', 'Read medical records'],
  'clinical.write': ['كتابة السجل الطبي', 'Write medical records'],
  'finance.read': ['عرض المالية', 'View finance'],
  'finance.manage': ['إدارة المالية', 'Manage finance'],
  'crm.manage': ['التسويق والعملاء', 'CRM & marketing'],
  'audit.read': ['سجل النشاط', 'Activity log'],
};

function RoleEditor({ role, all, onDone }: { role?: RoleRow; all: string[]; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { api, can } = useSession();
  const s = useSubmit();
  const [f, setF] = useState({ key: role?.key ?? '', nameAr: role?.nameAr ?? '', nameEn: role?.nameEn ?? '', permissions: role?.permissions ?? [] });
  const readonly = role?.isSystem;
  const toggle = (p: string) => setF({ ...f, permissions: f.permissions.includes(p) ? f.permissions.filter((x) => x !== p) : [...f.permissions, p] });
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await s.run(() =>
          role ? api(`/clinic/roles/${role.id}`, { method: 'PATCH', body: { nameAr: f.nameAr, nameEn: f.nameEn, permissions: f.permissions } }) : api('/clinic/roles', { method: 'POST', body: f }),
        );
        if (ok) onDone();
      }}
    >
      {!role && <Field label={t.admin.roleKey} htmlFor="rk"><Input id="rk" required dir="ltr" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} /></Field>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.admin.nameAr} htmlFor="rar"><Input id="rar" required disabled={readonly} value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
        <Field label={t.admin.nameEn} htmlFor="ren"><Input id="ren" required disabled={readonly} dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">{t.admin.permissions}</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {all.map((p) => {
            const held = can(p);
            return (
              <label key={p} className={cn('flex items-center gap-2 rounded-md border border-line px-2.5 py-2 text-sm', (readonly || !held) && 'opacity-60')}>
                <input type="checkbox" className="accent-[var(--brand-primary)]" disabled={readonly || !held} checked={f.permissions.includes(p)} onChange={() => toggle(p)} />
                {PERM_LABELS[p]?.[locale === 'ar' ? 0 : 1] ?? p}
              </label>
            );
          })}
        </div>
      </fieldset>
      {s.error && <ErrorNote message={s.error} />}
      {!readonly && <Button type="submit" loading={s.busy}>{t.common.save}</Button>}
    </form>
  );
}

export default function RolesPage() {
  const { t, locale } = useI18n();
  const { api } = useSession();
  const roles = useAsync(() => api<RoleRow[]>('/clinic/roles'), []);
  const all = useAsync(() => api<string[]>('/clinic/permissions'), []);
  const [open, setOpen] = useState<RoleRow | 'new' | null>(null);
  return (
    <>
      <PageHeader title={t.admin.roles} actions={<Button onClick={() => setOpen('new')}><Plus aria-hidden />{t.admin.customRole}</Button>} />
      <Panel>
        <PanelHeader title={t.admin.roles} />
        {!roles.data ? <Skeleton className="m-4 h-40" /> : (
          <ul className="divide-y divide-line">
            {roles.data.map((r) => (
              <li key={r.id}>
                <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-canvas/60" onClick={() => setOpen(r)}>
                  <span>
                    <span className="block text-sm font-medium">{locale === 'ar' ? r.nameAr : r.nameEn}</span>
                    <span className="text-xs text-muted">{r.permissions.length} {t.admin.permissions}</span>
                  </span>
                  {r.isSystem && <Badge>{t.admin.systemRole}</Badge>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open && all.data && (
          <DialogContent side className="max-w-xl" title={open === 'new' ? t.admin.customRole : locale === 'ar' ? open.nameAr : open.nameEn}>
            <RoleEditor role={open === 'new' ? undefined : open} all={all.data} onDone={() => { setOpen(null); void roles.reload(); }} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
