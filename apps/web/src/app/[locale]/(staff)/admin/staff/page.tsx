'use client';
import { useState } from 'react';
import { KeyRound, Plus } from 'lucide-react';
import { PageHeader } from '@/components/staff/shell';
import { StaffForm, useSubmit, type RoleRow } from '@/components/admin/forms';
import { Badge, Button, ErrorNote, Panel, Select, Skeleton, Table, Td, Th } from '@/components/ui/primitives';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';

interface Member { id: string; isActive: boolean; branchIds: string[]; user: { id: string; email: string; fullName: string }; role: { key: string; nameAr: string; nameEn: string } }

export default function StaffPage() {
  const { t, locale } = useI18n();
  const { api, profile } = useSession();
  const list = useAsync(() => api<Member[]>('/clinic/staff'), []);
  const roles = useAsync(() => api<RoleRow[]>('/clinic/roles').catch(() => [] as RoleRow[]), []);
  const s = useSubmit();
  const [adding, setAdding] = useState(false);
  const patch = async (id: string, body: object) => {
    await s.run(() => api(`/clinic/staff/${id}`, { method: 'PATCH', body }));
    void list.reload();
  };

  return (
    <>
      <PageHeader title={t.admin.staff} actions={<Button onClick={() => setAdding(true)} disabled={!roles.data?.length}><Plus aria-hidden />{t.admin.add}</Button>} />
      {s.error && <div className="mb-4"><ErrorNote message={s.error} /></div>}
      <Panel>
        {!list.data ? <Skeleton className="m-4 h-40" /> : (
          <Table>
            <thead><tr><Th>{t.booking.fullName}</Th><Th>{t.admin.role}</Th><Th>{t.platform.status}</Th><Th /></tr></thead>
            <tbody>
              {list.data.map((m) => {
                const me = m.user.id === profile.id;
                return (
                  <tr key={m.id} className="hover:bg-canvas/60">
                    <Td><p className="font-medium">{m.user.fullName}</p><p className="text-xs text-muted" dir="ltr">{m.user.email}</p></Td>
                    <Td>
                      <Select aria-label={t.admin.role} className="w-48" value={m.role.key} disabled={me} onChange={(e) => patch(m.id, { roleKey: e.target.value })}>
                        {roles.data?.map((r) => <option key={r.id} value={r.key}>{locale === 'ar' ? r.nameAr : r.nameEn}</option>)}
                      </Select>
                    </Td>
                    <Td><Badge tone={m.isActive ? 'primary' : 'neutral'}>{m.isActive ? t.admin.active : t.admin.inactive}</Badge></Td>
                    <Td className="text-end">
                      <div className="flex justify-end gap-1">
                        {!me && <><Button size="sm" variant="ghost" title={t.admin.resetMfa} onClick={() => patch(m.id, { resetMfa: true })}><KeyRound aria-hidden />{t.admin.resetMfa}</Button>
                        <Button size="sm" variant={m.isActive ? 'ghost' : 'secondary'} className={m.isActive ? 'text-danger hover:bg-danger-soft' : ''} onClick={() => patch(m.id, { isActive: !m.isActive })}>
                          {m.isActive ? t.admin.deactivate : t.admin.activate}
                        </Button></>}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Panel>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent side title={t.admin.add}>
          {roles.data && <StaffForm roles={roles.data} onDone={() => { setAdding(false); void list.reload(); }} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
