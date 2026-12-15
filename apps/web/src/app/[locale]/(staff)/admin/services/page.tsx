'use client';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { ServiceForm } from '@/components/admin/forms';
import { Badge, Button, EmptyState, Panel, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession, type Catalog } from '@/lib/session';
import { fmtMoney, fmtNumber, pick } from '@/lib/utils';

export default function ServicesPage() {
  const { t, locale } = useI18n();
  const { catalog } = useSession();
  const [edit, setEdit] = useState<Catalog['services'][number] | 'new' | null>(null);
  return (
    <>
      <PageHeader title={t.admin.services} actions={<Button onClick={() => setEdit('new')}><Plus aria-hidden />{t.admin.add}</Button>} />
      <Panel>
        {!catalog ? <Skeleton className="m-4 h-40" /> : !catalog.services.length ? <EmptyState title={t.common.empty} /> : (
          <Table>
            <thead><tr><Th>{t.booking.service}</Th><Th>{t.booking.duration}</Th><Th>{t.booking.price}</Th><Th>{t.platform.status}</Th><Th /></tr></thead>
            <tbody>
              {catalog.services.map((s) => (
                <tr key={s.id} className="hover:bg-canvas/60">
                  <Td><p className="font-medium">{pick(s.name, locale)}</p><p className="text-xs text-muted">{pick(s.name, locale === 'ar' ? 'en' : 'ar')}</p></Td>
                  <Td className="tabular">{fmtNumber(s.durationMinutes, locale)} {t.common.minutes}</Td>
                  <Td className="tabular">{fmtMoney(s.priceEgp, locale)}</Td>
                  <Td className="space-x-1 rtl:space-x-reverse">
                    <Badge tone={s.isActive ? 'primary' : 'neutral'}>{s.isActive ? t.admin.active : t.admin.inactive}</Badge>
                    {s.isPublic && <Badge>{locale === 'ar' ? 'أونلاين' : 'Online'}</Badge>}
                  </Td>
                  <Td className="text-end"><Button size="sm" variant="ghost" onClick={() => setEdit(s)}><Pencil aria-hidden />{t.admin.edit}</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        {edit && (
          <DialogContent side title={edit === 'new' ? t.admin.add : pick(edit.name, locale)}>
            <ServiceForm initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
