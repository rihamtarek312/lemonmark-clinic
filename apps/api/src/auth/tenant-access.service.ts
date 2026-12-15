import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { TenantContext } from '../common/auth-context';
import { Forbidden } from '../common/errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class TenantAccessService {
  constructor(private readonly db: PrismaService) {}

  async staffContext(userId: string, tenantId: string): Promise<TenantContext> {
    if (!UUID.test(tenantId)) throw Forbidden('Unknown tenant');
    const m = await this.db.withTenant(tenantId, (tx) =>
      tx.tenantMembership.findFirst({
        where: { tenantId, userId, isActive: true, user: { isActive: true } },
        include: { role: true },
      }),
    );
    if (!m) throw Forbidden('No membership in this clinic');
    return {
      tenantId,
      membershipId: m.id,
      roleKey: m.role.key,
      permissions: new Set(m.role.permissions),
      branchIds: m.branchIds,
    };
  }

  async patientContext(accountId: string, tenantId: string): Promise<TenantContext> {
    if (!UUID.test(tenantId)) throw Forbidden('Unknown tenant');
    const p = await this.db.withTenant(tenantId, (tx) =>
      tx.patient.findFirst({ where: { tenantId, patientAccountId: accountId }, select: { id: true } }),
    );
    if (!p) throw Forbidden('Not a patient of this clinic');
    return { tenantId, permissions: new Set(), branchIds: [], patientId: p.id };
  }
}
