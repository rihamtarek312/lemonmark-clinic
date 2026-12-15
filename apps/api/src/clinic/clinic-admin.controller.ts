import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import { ALL_PERMISSIONS, PERMISSIONS as P, type Permission } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zUuid } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Forbidden, NotFound } from '../common/errors';

const BranchPatch = z.object({
  nameEn: z.string().trim().min(1).max(120).optional(), nameAr: z.string().trim().min(1).max(120).optional(),
  address: z.string().max(300).nullable().optional(), phone: z.string().max(30).nullable().optional(), isActive: z.boolean().optional(), isPublic: z.boolean().optional(),
});
const DoctorPatch = z.object({
  nameEn: z.string().trim().min(1).max(120).optional(), nameAr: z.string().trim().min(1).max(120).optional(),
  titleEn: z.string().max(120).optional(), titleAr: z.string().max(120).optional(),
  bioEn: z.string().max(2000).nullable().optional(), bioAr: z.string().max(2000).nullable().optional(),
  isBookable: z.boolean().optional(), serviceIds: z.array(zUuid).optional(), membershipId: zUuid.nullable().optional(),
});
const StaffPatch = z.object({ roleKey: z.string().min(2).max(40).optional(), isActive: z.boolean().optional(), branchIds: z.array(zUuid).optional(), resetMfa: z.literal(true).optional() });
const RolePatch = z.object({
  nameEn: z.string().trim().min(1).max(120).optional(), nameAr: z.string().trim().min(1).max(120).optional(),
  permissions: z.array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]])).min(1).optional(),
});
const AuditQuery = z.object({ action: z.string().max(60).optional(), before: z.string().datetime({ offset: true }).optional() });

/** Clinic administration — edits, deactivation and audit review. All changes are audited. */
@ApiTags('clinic setup')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('clinic')
export class ClinicAdminController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @Staff()
  @Get('permissions')
  permissions() {
    return ALL_PERMISSIONS;
  }

  @Staff(P.BRANCH_MANAGE)
  @Patch('branches/:id')
  @ApiZodBody(BranchPatch)
  updateBranch(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(BranchPatch) b: z.infer<typeof BranchPatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.branch.updateMany({ where: { tenantId: t.tenantId, id }, data: b });
      if (!r.count) throw NotFound('Branch');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'branch.update', entityType: 'Branch', entityId: id, metadata: { fields: Object.keys(b) } });
      return { ok: true };
    });
  }

  @Staff(P.DOCTOR_MANAGE)
  @Patch('doctors/:id')
  @ApiZodBody(DoctorPatch)
  updateDoctor(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(DoctorPatch) b: z.infer<typeof DoctorPatch>) {
    const { serviceIds, ...data } = b;
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.doctor.updateMany({ where: { tenantId: t.tenantId, id }, data });
      if (!r.count) throw NotFound('Doctor');
      if (serviceIds) {
        await tx.doctorService.deleteMany({ where: { tenantId: t.tenantId, doctorId: id } });
        if (serviceIds.length) await tx.doctorService.createMany({ data: serviceIds.map((serviceId) => ({ tenantId: t.tenantId, doctorId: id, serviceId })) });
      }
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'doctor.update', entityType: 'Doctor', entityId: id, metadata: { fields: Object.keys(b) } });
      return { ok: true };
    });
  }

  @Staff(P.APPOINTMENT_READ)
  @Get('doctors/:id/exceptions')
  exceptions(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(t.tenantId, (tx) =>
      tx.scheduleException.findMany({ where: { tenantId: t.tenantId, doctorId: id, endsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' } }),
    );
  }

  @Staff(P.SCHEDULE_MANAGE)
  @Delete('doctors/:id/exceptions/:exceptionId')
  @HttpCode(204)
  async deleteException(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('exceptionId', ParseUUIDPipe) exId: string) {
    await this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.scheduleException.deleteMany({ where: { tenantId: t.tenantId, doctorId: id, id: exId } });
      if (!r.count) throw NotFound('Exception');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'schedule.exception_remove', entityType: 'Doctor', entityId: id });
    });
  }

  /** Change role / branches / deactivate. Guards against privilege escalation and orphaning the clinic. */
  @Staff(P.STAFF_MANAGE)
  @Patch('staff/:membershipId')
  @ApiZodBody(StaffPatch)
  updateStaff(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('membershipId', ParseUUIDPipe) id: string, @ZBody(StaffPatch) b: z.infer<typeof StaffPatch>) {
    if (id === t.membershipId && (b.roleKey !== undefined || b.isActive === false || b.resetMfa)) throw Forbidden('You cannot change your own role or deactivate yourself');
    return this.db.withTenant(t.tenantId, async (tx) => {
      const m = await tx.tenantMembership.findFirst({ where: { tenantId: t.tenantId, id }, include: { role: true } });
      if (!m) throw NotFound('Staff member');
      if (m.role.permissions.some((perm) => !t.permissions.has(perm))) throw Forbidden('You cannot edit a member with more permissions than your own');
      let roleId: string | undefined;
      if (b.roleKey) {
        const role = await tx.role.findFirst({ where: { tenantId: t.tenantId, key: b.roleKey } });
        if (!role) throw NotFound('Role');
        if (role.permissions.some((perm) => !t.permissions.has(perm))) throw Forbidden('You cannot assign a role with more permissions than your own');
        roleId = role.id;
      }
      const losingOwner = m.role.key === 'CLINIC_OWNER' && (b.isActive === false || (b.roleKey && b.roleKey !== 'CLINIC_OWNER'));
      if (losingOwner) {
        const owners = await tx.tenantMembership.count({ where: { tenantId: t.tenantId, isActive: true, role: { key: 'CLINIC_OWNER' } } });
        if (owners <= 1) throw new AppError('LAST_OWNER', 'The clinic must keep at least one active owner');
      }
      await tx.tenantMembership.update({ where: { id: m.id }, data: { roleId, isActive: b.isActive, branchIds: b.branchIds } });
      // Lost phone: the user re-enrols at next sign-in. Sessions are revoked so the change takes effect now.
      if (b.resetMfa) {
        await tx.user.update({ where: { id: m.userId }, data: { mfaEnabled: false, mfaSecret: null } });
        await tx.refreshToken.updateMany({ where: { userId: m.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      if (b.isActive === false) await tx.refreshToken.updateMany({ where: { userId: m.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'staff.update', entityType: 'TenantMembership', entityId: m.id, metadata: { role: b.roleKey, isActive: b.isActive, resetMfa: b.resetMfa } });
      return { ok: true };
    });
  }

  @Staff(P.ROLE_MANAGE)
  @Patch('roles/:id')
  @ApiZodBody(RolePatch)
  updateRole(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(RolePatch) b: z.infer<typeof RolePatch>) {
    if (b.permissions?.some((perm) => !t.permissions.has(perm))) throw Forbidden('You cannot grant permissions you do not hold');
    return this.db.withTenant(t.tenantId, async (tx) => {
      const role = await tx.role.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!role) throw NotFound('Role');
      if (role.isSystem && b.permissions) throw new AppError('SYSTEM_ROLE', 'Default roles cannot be changed; create a custom role instead');
      await tx.role.update({ where: { id }, data: b });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'role.update', entityType: 'Role', entityId: id, metadata: { permissions: b.permissions } });
      return { ok: true };
    });
  }

  @Staff(P.AUDIT_READ)
  @Get('audit')
  @ApiZodQuery(AuditQuery)
  auditLog(@CurrentTenant() t: TenantContext, @ZQuery(AuditQuery) q: z.infer<typeof AuditQuery>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const rows = await tx.auditLog.findMany({
        where: { tenantId: t.tenantId, ...(q.action ? { action: { startsWith: q.action } } : {}), ...(q.before ? { createdAt: { lt: new Date(q.before) } } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      const userIds = [...new Set(rows.filter((r) => r.actorType === 'USER' && r.actorId).map((r) => r.actorId!))];
      const users = await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } });
      const names = new Map(users.map((u) => [u.id, u.fullName]));
      return rows.map((r) => ({ ...r, actorName: r.actorId ? names.get(r.actorId) ?? null : null }));
    });
  }
}
