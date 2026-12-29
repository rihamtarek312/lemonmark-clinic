import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import * as argon2 from 'argon2';
import { z } from 'zod/v4';
import { ALL_PERMISSIONS, PERMISSIONS as P, type Permission } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ZBody, zTime, zUuid } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Conflict, Forbidden, NotFound } from '../common/errors';

const Bi = { nameEn: z.string().trim().min(1).max(120), nameAr: z.string().trim().min(1).max(120) };
const BranchIn = z.object({ ...Bi, address: z.string().max(300).optional(), phone: z.string().max(30).optional(), isPublic: z.boolean().optional() });
const ServiceIn = z.object({
  ...Bi, durationMinutes: z.number().int().min(5).max(480), priceEgp: z.number().min(0).max(1_000_000), isPublic: z.boolean().default(true),
  categoryAr: z.string().trim().max(60).nullable().optional(), categoryEn: z.string().trim().max(60).nullable().optional(), sortOrder: z.number().int().min(0).max(999).optional(),
});
const ServicePatch = ServiceIn.partial().extend({ isActive: z.boolean().optional() });
const DoctorIn = z.object({
  ...Bi, titleEn: z.string().max(120), titleAr: z.string().max(120), bioEn: z.string().max(2000).optional(), bioAr: z.string().max(2000).optional(),
  serviceIds: z.array(zUuid).default([]), membershipId: zUuid.optional(),
});
const Weekly = z.object({
  branchId: zUuid,
  weekly: z.array(z.object({ weekday: z.number().int().min(1).max(7), startTime: zTime, endTime: zTime })).max(50)
    .refine((w) => w.every((s) => s.startTime < s.endTime), 'startTime must be before endTime'),
});
const ExceptionIn = z.object({ type: z.enum(['VACATION', 'BREAK', 'CLOSED']), startsAt: z.string().datetime({ offset: true }), endsAt: z.string().datetime({ offset: true }), reason: z.string().max(200).optional() })
  .refine((e) => new Date(e.startsAt) < new Date(e.endsAt), 'startsAt must be before endsAt');
const SettingsIn = z.object({
  nameEn: z.string().min(1).max(120).optional(), nameAr: z.string().min(1).max(120).optional(),
  brandPrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), brandSecondary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  defaultLocale: z.enum(['ar', 'en']).optional(),
  bookingWindowDays: z.number().int().min(1).max(365).optional(), minBookingNoticeMinutes: z.number().int().min(0).max(10080).optional(),
  cancellationNoticeHours: z.number().int().min(0).max(168).optional(), queueNotifyAhead: z.number().int().min(0).max(20).optional(),
  slotIntervalMinutes: z.number().int().min(5).max(120).optional(),
  publicBookingRequests: z.boolean().optional(),
  showPricesOnline: z.boolean().optional(),
});
const StaffIn = z.object({
  email: z.string().email().toLowerCase(), fullName: z.string().min(2).max(120), roleKey: z.string().min(2).max(40),
  temporaryPassword: z.string().min(12).max(200), branchIds: z.array(zUuid).default([]),
});
const RoleIn = z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]{2,39}$/), ...Bi, permissions: z.array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]])).min(1) });

@ApiTags('clinic setup')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('clinic')
export class ClinicController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  /** Branches, doctors, services and settings — needed by every staff screen. */
  @Staff()
  @Get('catalog')
  catalog(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const [tenant, settings, branches, doctors, services, flags] = await Promise.all([
        tx.tenant.findUniqueOrThrow({ where: { id: t.tenantId } }),
        tx.tenantSettings.findUnique({ where: { tenantId: t.tenantId } }),
        tx.branch.findMany({ where: { tenantId: t.tenantId }, orderBy: { createdAt: 'asc' } }),
        tx.doctor.findMany({ where: { tenantId: t.tenantId }, include: { services: true, schedules: true }, orderBy: { createdAt: 'asc' } }),
        tx.service.findMany({ where: { tenantId: t.tenantId }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
        tx.featureFlag.findMany({ where: { tenantId: t.tenantId, enabled: true }, select: { key: true } }),
      ]);
      return {
        tenant: { id: tenant.id, slug: tenant.slug, clinicCode: tenant.clinicCode, name: { ar: tenant.nameAr, en: tenant.nameEn }, status: tenant.status, timezone: tenant.timezone, currency: tenant.currency, brandPrimary: tenant.brandPrimary, brandSecondary: tenant.brandSecondary, background: tenant.publicBackground ?? '#FFFFFF', logoUrl: tenant.logoUrl, setupCompleted: !!tenant.setupCompletedAt, modules: flags.map((f) => f.key) },
        settings,
        branches: branches.map((b) => ({ id: b.id, name: { ar: b.nameAr, en: b.nameEn }, address: b.address, phone: b.phone, isActive: b.isActive, isPublic: b.isPublic })),
        doctors: doctors.map((d) => ({
          id: d.id, name: { ar: d.nameAr, en: d.nameEn }, title: { ar: d.titleAr, en: d.titleEn }, bio: { ar: d.bioAr ?? '', en: d.bioEn ?? '' }, membershipId: d.membershipId, isBookable: d.isBookable,
          serviceIds: d.services.map((s) => s.serviceId),
          schedule: d.schedules.map((s) => ({ branchId: s.branchId, weekday: s.weekday, startTime: s.startTime, endTime: s.endTime })),
        })),
        services: services.map((s) => ({ id: s.id, name: { ar: s.nameAr, en: s.nameEn }, durationMinutes: s.durationMinutes, priceEgp: s.priceEgp.toFixed(2), isActive: s.isActive, isPublic: s.isPublic, categoryAr: s.categoryAr, categoryEn: s.categoryEn, sortOrder: s.sortOrder })),
      };
    });
  }

  @Staff(P.TENANT_SETTINGS_MANAGE)
  @Patch('settings')
  @ApiZodBody(SettingsIn)
  settings(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(SettingsIn) b: z.infer<typeof SettingsIn>) {
    const { nameEn, nameAr, brandPrimary, brandSecondary, background, defaultLocale, ...s } = b;
    return this.db.withTenant(t.tenantId, async (tx) => {
      await tx.tenant.update({ where: { id: t.tenantId }, data: { nameEn, nameAr, brandPrimary, brandSecondary, publicBackground: background, defaultLocale } });
      const settings = await tx.tenantSettings.upsert({ where: { tenantId: t.tenantId }, create: { tenantId: t.tenantId, ...s }, update: s });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinic.settings_update', entityType: 'Tenant', entityId: t.tenantId, metadata: { fields: Object.keys(b) } });
      return settings;
    });
  }

  @Staff(P.BRANCH_MANAGE)
  @Post('branches')
  @ApiZodBody(BranchIn)
  addBranch(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(BranchIn) b: z.infer<typeof BranchIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const [tenant, count] = await Promise.all([
        tx.tenant.findUniqueOrThrow({ where: { id: t.tenantId }, include: { subscriptions: { include: { plan: true }, orderBy: { startsAt: 'desc' }, take: 1 } } }),
        tx.branch.count({ where: { tenantId: t.tenantId } }),
      ]);
      const limit = tenant.subscriptions[0]?.plan.maxBranches;
      if (limit !== undefined && count >= limit) throw new AppError('PLAN_LIMIT', 'Branch limit reached for this subscription plan', 402);
      const branch = await tx.branch.create({ data: { tenantId: t.tenantId, ...b } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'branch.create', entityType: 'Branch', entityId: branch.id });
      return branch;
    });
  }

  @Staff(P.SERVICE_MANAGE)
  @Post('services')
  @ApiZodBody(ServiceIn)
  addService(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(ServiceIn) b: z.infer<typeof ServiceIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const s = await tx.service.create({ data: { tenantId: t.tenantId, ...b } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'service.create', entityType: 'Service', entityId: s.id, metadata: { priceEgp: b.priceEgp } });
      return { ...s, priceEgp: s.priceEgp.toFixed(2) };
    });
  }

  @Staff(P.SERVICE_MANAGE)
  @Patch('services/:id')
  @ApiZodBody(ServicePatch)
  updateService(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(ServicePatch) b: z.infer<typeof ServicePatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.service.updateMany({ where: { tenantId: t.tenantId, id }, data: b });
      if (!r.count) throw NotFound('Service');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'service.update', entityType: 'Service', entityId: id, metadata: { fields: Object.keys(b), priceEgp: b.priceEgp } });
      return { ok: true };
    });
  }

  @Staff(P.DOCTOR_MANAGE)
  @Post('doctors')
  @ApiZodBody(DoctorIn)
  addDoctor(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(DoctorIn) b: z.infer<typeof DoctorIn>) {
    const { serviceIds, ...d } = b;
    return this.db.withTenant(t.tenantId, async (tx) => {
      const doctor = await tx.doctor.create({ data: { tenantId: t.tenantId, ...d } });
      if (serviceIds.length) await tx.doctorService.createMany({ data: serviceIds.map((serviceId) => ({ tenantId: t.tenantId, doctorId: doctor.id, serviceId })) });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'doctor.create', entityType: 'Doctor', entityId: doctor.id });
      return doctor;
    });
  }

  @Staff(P.SCHEDULE_MANAGE)
  @Put('doctors/:id/schedule')
  @ApiZodBody(Weekly)
  setSchedule(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Weekly) b: z.infer<typeof Weekly>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const doc = await tx.doctor.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!doc) throw NotFound('Doctor');
      await tx.doctorSchedule.deleteMany({ where: { tenantId: t.tenantId, doctorId: id, branchId: b.branchId } });
      await tx.doctorSchedule.createMany({ data: b.weekly.map((w) => ({ tenantId: t.tenantId, doctorId: id, branchId: b.branchId, ...w })) });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'schedule.replace', entityType: 'Doctor', entityId: id, metadata: { branchId: b.branchId, blocks: b.weekly.length } });
      return { ok: true };
    });
  }

  @Staff(P.SCHEDULE_MANAGE)
  @Post('doctors/:id/exceptions')
  @ApiZodBody(ExceptionIn)
  addException(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(ExceptionIn) b: z.infer<typeof ExceptionIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const doc = await tx.doctor.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!doc) throw NotFound('Doctor');
      const e = await tx.scheduleException.create({ data: { tenantId: t.tenantId, doctorId: id, type: b.type, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt), reason: b.reason } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'schedule.exception_add', entityType: 'Doctor', entityId: id });
      return e;
    });
  }

  /** Final step of the first-time setup wizard. */
  @Staff(P.TENANT_SETTINGS_MANAGE)
  @Post('setup/complete')
  @HttpCode(200)
  completeSetup(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const [b, d, s, sch] = await Promise.all([
        tx.branch.count({ where: { tenantId: t.tenantId } }), tx.doctor.count({ where: { tenantId: t.tenantId } }),
        tx.service.count({ where: { tenantId: t.tenantId } }), tx.doctorSchedule.count({ where: { tenantId: t.tenantId } }),
      ]);
      const missing = [!b && 'branch', !d && 'doctor', !s && 'service', !sch && 'working hours'].filter(Boolean);
      if (missing.length) throw new AppError('SETUP_INCOMPLETE', `Add at least one: ${missing.join(', ')}`);
      await tx.tenant.update({ where: { id: t.tenantId }, data: { status: 'ACTIVE', setupCompletedAt: new Date() } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinic.setup_complete', entityType: 'Tenant', entityId: t.tenantId });
      return { ok: true };
    });
  }

  @Staff(P.STAFF_MANAGE)
  @Get('staff')
  listStaff(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, (tx) =>
      tx.tenantMembership.findMany({
        where: { tenantId: t.tenantId },
        select: { id: true, isActive: true, branchIds: true, user: { select: { id: true, email: true, fullName: true } }, role: { select: { key: true, nameAr: true, nameEn: true } } },
      }),
    );
  }

  @Staff(P.STAFF_MANAGE)
  @Post('staff')
  @ApiZodBody(StaffIn)
  async addStaff(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(StaffIn) b: z.infer<typeof StaffIn>) {
    const passwordHash = await argon2.hash(b.temporaryPassword, { type: argon2.argon2id });
    return this.db.withTenant(t.tenantId, async (tx) => {
      const role = await tx.role.findFirst({ where: { tenantId: t.tenantId, key: b.roleKey } });
      if (!role) throw NotFound('Role');
      if (role.permissions.some((perm) => !t.permissions.has(perm))) throw Forbidden('You cannot assign a role with more permissions than your own');
      const user = await tx.user.upsert({ where: { email: b.email }, update: {}, create: { email: b.email, fullName: b.fullName, passwordHash } });
      const exists = await tx.tenantMembership.findFirst({ where: { tenantId: t.tenantId, userId: user.id } });
      if (exists) throw Conflict('ALREADY_MEMBER', 'This user is already a staff member of this clinic');
      const m = await tx.tenantMembership.create({ data: { tenantId: t.tenantId, userId: user.id, roleId: role.id, branchIds: b.branchIds } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'staff.add', entityType: 'TenantMembership', entityId: m.id, metadata: { role: role.key } });
      return { membershipId: m.id, userId: user.id };
    });
  }

  @Staff(P.ROLE_MANAGE)
  @Get('roles')
  roles(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, (tx) => tx.role.findMany({ where: { tenantId: t.tenantId }, orderBy: { createdAt: 'asc' } }));
  }

  @Staff(P.ROLE_MANAGE)
  @Post('roles')
  @ApiZodBody(RoleIn)
  addRole(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(RoleIn) b: z.infer<typeof RoleIn>) {
    if (b.permissions.some((perm) => !t.permissions.has(perm))) throw Forbidden('You cannot grant permissions you do not hold');
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.role.create({ data: { tenantId: t.tenantId, key: b.key, nameEn: b.nameEn, nameAr: b.nameAr, permissions: b.permissions } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'role.create', entityType: 'Role', entityId: r.id, metadata: { permissions: b.permissions } });
      return r;
    });
  }
}
