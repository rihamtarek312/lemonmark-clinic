'use client';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { BranchForm } from '@/components/admin/forms';
import { Badge, Button, Panel, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession, type Catalog } from '@/lib/session';
import { pick } from '@/lib/utils';

export default function BranchesPage() {
  const { t, locale } = useI18n();
  const { catalog } = useSession();
  const [edit, setEdit] = useState<Catalog['branches'][number] | 'new' | null>(null);
  return (
    <>
      <PageHeader title={t.admin.branches} actions={<Button onClick={() => setEdit('new')}><Plus aria-hidden />{t.admin.add}</Button>} />
      <Panel>
        {!catalog ? <Skeleton className="m-4 h-40" /> : (
          <Table>
            <thead><tr><Th>{t.booking.branch}</Th><Th>{t.admin.address}</Th><Th>{t.admin.phone}</Th><Th>{t.platform.status}</Th><Th /></tr></thead>
            <tbody>
              {catalog.branches.map((b) => (
                <tr key={b.id} className="hover:bg-canvas/60">
                  <Td className="font-medium">{pick(b.name, locale)}</Td>
                  <Td className="text-muted">{b.address ?? '—'}</Td>
                  <Td className="tabular" dir="ltr">{b.phone ?? '—'}</Td>
                  <Td><Badge tone={b.isActive ? 'primary' : 'neutral'}>{b.isActive ? t.admin.active : t.admin.inactive}</Badge></Td>
                  <Td className="text-end"><Button size="sm" variant="ghost" onClick={() => setEdit(b)}><Pencil aria-hidden />{t.admin.edit}</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        {edit && (
          <DialogContent side title={edit === 'new' ? t.admin.add : pick(edit.name, locale)}>
            <BranchForm initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
