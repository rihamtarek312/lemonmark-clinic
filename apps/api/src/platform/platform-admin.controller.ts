import { Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DateTime } from 'luxon';
import { z } from 'zod/v4';
import { CurrentPrincipal, PlatformOwner, Principal } from '../common/auth-context';
import { ApiZodBody, ZBody } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Conflict, NotFound, isUniqueViolation } from '../common/errors';

export const MODULES = ['booking', 'queue', 'emr', 'pregnancy', 'ivf', 'surgeries', 'finance', 'crm'] as const;

const PlanIn = z.object({
  code: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/),
  nameEn: z.string().min(1).max(80), nameAr: z.string().min(1).max(80),
  priceEgp: z.number().min(0).max(10_000_000), billingPeriod: z.enum(['MONTHLY', 'YEARLY']),
  maxDoctors: z.number().int().min(1).max(1000), maxBranches: z.number().int().min(1).max(500), maxStaff: z.number().int().min(1).max(5000),
  modules: z.array(z.enum(MODULES)).min(1),
});
const PlanPatch = PlanIn.omit({ code: true }).partial().extend({ active: z.boolean().optional() });
const Renew = z.object({
  planCode: z.string().min(2),
  status: z.enum(['TRIAL', 'ACTIVE']).default('ACTIVE'),
  months: z.number().int().min(1).max(36).default(1),
  graceDays: z.number().int().min(0).max(60).default(7),
});
const FlagsIn = z.object({ modules: z.array(z.enum(MODULES)) });
const BrandingIn = z.object({
  nameEn: z.string().min(2).max(120).optional(), nameAr: z.string().min(2).max(120).optional(),
  brandPrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), brandSecondary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  logoUrl: z.string().url().max(500).nullable().optional(),
});
const DomainIn = z.object({ hostname: z.string().toLowerCase().regex(/^(?=.{4,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/), isPrimary: z.boolean().default(false) });

/** SaaS owner: plans, subscriptions, modules, branding, domains and platform metrics. No patient data. */
@ApiTags('platform (SaaS owner)')
@ApiBearerAuth()
@Controller('platform')
export class PlatformAdminController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @PlatformOwner()
  @Get('overview')
  overview() {
    return this.db.asSystem(async (tx) => {
      const [byStatus, subs, recent] = await Promise.all([
        tx.tenant.groupBy({ by: ['status'], _count: { _all: true } }),
        tx.subscription.findMany({ orderBy: { startsAt: 'desc' }, include: { plan: true } }),
        tx.auditLog.count({ where: { tenantId: null, action: 'auth.login_failed', createdAt: { gte: DateTime.now().minus({ days: 1 }).toJSDate() } } }),
      ]);
      // Latest subscription per tenant.
      const latest = new Map<string, (typeof subs)[number]>();
      for (const s of subs) if (!latest.has(s.tenantId)) latest.set(s.tenantId, s);
      const now = new Date();
      const in14 = DateTime.now().plus({ days: 14 }).toJSDate();
      let mrr = 0;
      let active = 0, trial = 0, expiring = 0, expired = 0;
      for (const s of latest.values()) {
        const live = s.endsAt > now;
        if (s.status === 'ACTIVE' && live) {
          active++;
          mrr += Number(s.plan.priceEgp) / (s.plan.billingPeriod === 'YEARLY' ? 12 : 1);
        }
        if (s.status === 'TRIAL' && live) trial++;
        if (live && s.endsAt < in14) expiring++;
        if (!live) expired++;
      }
      return {
        tenants: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
        subscriptions: { active, trial, expiringIn14Days: expiring, expired },
        mrrEgp: Math.round(mrr),
        failedLoginsLast24h: recent,
        system: { api: 'ok', database: 'ok', time: now.toISOString() },
      };
    });
  }

  @PlatformOwner()
  @Get('plans/all')
  allPlans() {
    return this.db.subscriptionPlan.findMany({ orderBy: { priceEgp: 'asc' } });
  }

  @PlatformOwner()
  @Post('plans')
  @ApiZodBody(PlanIn)
  async createPlan(@CurrentPrincipal() p: Principal, @ZBody(PlanIn) b: z.infer<typeof PlanIn>) {
    try {
      return await this.db.asSystem(async (tx) => {
        const plan = await tx.subscriptionPlan.create({ data: b });
        await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.plan_create', entityType: 'SubscriptionPlan', entityId: plan.id, metadata: { code: b.code } });
        return plan;
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw Conflict('PLAN_CODE_TAKEN', 'Plan code already exists');
      throw e;
    }
  }

  @PlatformOwner()
  @Patch('plans/:id')
  @ApiZodBody(PlanPatch)
  updatePlan(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(PlanPatch) b: z.infer<typeof PlanPatch>) {
    return this.db.asSystem(async (tx) => {
      if (!(await tx.subscriptionPlan.findUnique({ where: { id } }))) throw NotFound('Plan');
      const plan = await tx.subscriptionPlan.update({ where: { id }, data: b });
      await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.plan_update', entityType: 'SubscriptionPlan', entityId: id, metadata: { fields: Object.keys(b) } });
      return plan;
    });
  }

  @PlatformOwner()
  @Get('tenants/:id')
  tenant(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.asSystem(async (tx) => {
      const t = await tx.tenant.findUnique({
        where: { id },
        include: {
          subscriptions: { include: { plan: { select: { code: true, nameEn: true, nameAr: true, priceEgp: true } } }, orderBy: { startsAt: 'desc' } },
          featureFlags: true, domains: true, settings: true,
          branches: { select: { id: true, nameEn: true, nameAr: true, isActive: true } },
          _count: { select: { doctors: true, memberships: true, patients: true, appointments: true } },
          memberships: { where: { role: { key: 'CLINIC_OWNER' } }, select: { user: { select: { email: true, fullName: true } } } },
        },
      });
      if (!t) throw NotFound('Tenant');
      // Aggregate counts only — no patient records leave this endpoint.
      return {
        id: t.id, slug: t.slug, clinicCode: t.clinicCode, name: { ar: t.nameAr, en: t.nameEn }, status: t.status,
        brandPrimary: t.brandPrimary, brandSecondary: t.brandSecondary, logoUrl: t.logoUrl, createdAt: t.createdAt, setupCompletedAt: t.setupCompletedAt,
        owners: t.memberships.map((m) => m.user),
        subscriptions: t.subscriptions, modules: t.featureFlags.filter((f) => f.enabled).map((f) => f.key), domains: t.domains,
        branches: t.branches, counts: { doctors: t._count.doctors, staff: t._count.memberships, patients: t._count.patients, appointments: t._count.appointments },
      };
    });
  }

  /** Renew or change plan. Never deletes data; expiry only changes the subscription status. */
  @PlatformOwner()
  @Post('tenants/:id/subscription')
  @ApiZodBody(Renew)
  renew(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Renew) b: z.infer<typeof Renew>) {
    return this.db.asSystem(async (tx) => {
      const [tenant, plan, current] = await Promise.all([
        tx.tenant.findUnique({ where: { id } }),
        tx.subscriptionPlan.findUnique({ where: { code: b.planCode } }),
        tx.subscription.findFirst({ where: { tenantId: id }, orderBy: { endsAt: 'desc' } }),
      ]);
      if (!tenant) throw NotFound('Tenant');
      if (!plan) throw NotFound('Plan');
      const start = current && current.endsAt > new Date() ? DateTime.fromJSDate(current.endsAt) : DateTime.now();
      const end = start.plus({ months: b.months });
      const sub = await tx.subscription.create({
        data: { tenantId: id, planId: plan.id, status: b.status, startsAt: start.toJSDate(), endsAt: end.toJSDate(), graceEndsAt: end.plus({ days: b.graceDays }).toJSDate() },
      });
      // Align enabled modules with the plan (manual overrides can follow via /modules).
      await tx.featureFlag.deleteMany({ where: { tenantId: id } });
      await tx.featureFlag.createMany({ data: plan.modules.map((key) => ({ tenantId: id, key })) });
      await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.subscription_renew', entityType: 'Tenant', entityId: id, metadata: { plan: plan.code, months: b.months } });
      return sub;
    });
  }

  @PlatformOwner()
  @Patch('tenants/:id/modules')
  @ApiZodBody(FlagsIn)
  modules(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(FlagsIn) b: z.infer<typeof FlagsIn>) {
    return this.db.asSystem(async (tx) => {
      if (!(await tx.tenant.findUnique({ where: { id } }))) throw NotFound('Tenant');
      await tx.featureFlag.deleteMany({ where: { tenantId: id } });
      await tx.featureFlag.createMany({ data: b.modules.map((key) => ({ tenantId: id, key })) });
      await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.modules_update', entityType: 'Tenant', entityId: id, metadata: { modules: b.modules } });
      return { modules: b.modules };
    });
  }

  @PlatformOwner()
  @Patch('tenants/:id/branding')
  @ApiZodBody(BrandingIn)
  branding(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(BrandingIn) b: z.infer<typeof BrandingIn>) {
    return this.db.asSystem(async (tx) => {
      if (!(await tx.tenant.findUnique({ where: { id } }))) throw NotFound('Tenant');
      await tx.tenant.update({ where: { id }, data: b });
      await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.branding_update', entityType: 'Tenant', entityId: id, metadata: { fields: Object.keys(b) } });
      return { ok: true };
    });
  }

  @PlatformOwner()
  @Post('tenants/:id/domains')
  @ApiZodBody(DomainIn)
  async addDomain(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(DomainIn) b: z.infer<typeof DomainIn>) {
    try {
      return await this.db.asSystem(async (tx) => {
        if (!(await tx.tenant.findUnique({ where: { id } }))) throw NotFound('Tenant');
        if (b.isPrimary) await tx.tenantDomain.updateMany({ where: { tenantId: id }, data: { isPrimary: false } });
        // verified=false until DNS ownership is confirmed (verification job: see docs/TASKS.md).
        const d = await tx.tenantDomain.create({ data: { tenantId: id, hostname: b.hostname, isPrimary: b.isPrimary } });
        await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.domain_add', entityType: 'Tenant', entityId: id, metadata: { hostname: b.hostname } });
        return d;
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw Conflict('DOMAIN_TAKEN', 'This domain is already in use');
      throw e;
    }
  }
}
