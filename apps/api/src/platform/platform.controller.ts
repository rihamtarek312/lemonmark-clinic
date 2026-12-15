import { Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { DateTime } from 'luxon';
import { z } from 'zod/v4';
import { DEFAULT_ROLES } from '@lm/shared';
import { CurrentPrincipal, PlatformOwner, Principal } from '../common/auth-context';
import { ApiZodBody, ZBody } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Conflict, NotFound, isUniqueViolation } from '../common/errors';

const CreateTenant = z.object({
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, 'lowercase letters, digits and dashes'),
  nameEn: z.string().min(2).max(120),
  nameAr: z.string().min(2).max(120),
  planCode: z.string().min(2),
  trialDays: z.number().int().min(0).max(90).default(14),
  owner: z.object({ email: z.string().email().toLowerCase(), fullName: z.string().min(2).max(120), temporaryPassword: z.string().min(12).max(200) }),
  firstBranch: z.object({ nameEn: z.string().min(1), nameAr: z.string().min(1), address: z.string().optional() }),
});
const StatusIn = z.object({ status: z.enum(['ONBOARDING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']) });

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const clinicCode = () => Array.from(randomBytes(6), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');

/**
 * SaaS owner portal API. Deliberately exposes no patient, appointment or clinical data —
 * only tenant metadata, plans and aggregate counts.
 */
@ApiTags('platform (SaaS owner)')
@ApiBearerAuth()
@Controller('platform')
export class PlatformController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @PlatformOwner()
  @Get('plans')
  plans() {
    return this.db.subscriptionPlan.findMany({ where: { active: true }, orderBy: { priceEgp: 'asc' } });
  }

  @PlatformOwner()
  @Get('tenants')
  tenants() {
    return this.db.asSystem(async (tx) => {
      const rows = await tx.tenant.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          subscriptions: { include: { plan: { select: { code: true, nameEn: true, nameAr: true } } }, orderBy: { startsAt: 'desc' }, take: 1 },
          _count: { select: { branches: true, doctors: true, memberships: true } },
        },
      });
      return rows.map((t) => ({
        id: t.id, slug: t.slug, clinicCode: t.clinicCode, name: { ar: t.nameAr, en: t.nameEn }, status: t.status, createdAt: t.createdAt,
        subscription: t.subscriptions[0] ? { status: t.subscriptions[0].status, endsAt: t.subscriptions[0].endsAt, plan: t.subscriptions[0].plan } : null,
        counts: { branches: t._count.branches, doctors: t._count.doctors, staff: t._count.memberships },
      }));
    });
  }

  /** Creates a clinic end to end — no code changes or redeploys required. */
  @PlatformOwner()
  @Post('tenants')
  @ApiZodBody(CreateTenant)
  async create(@CurrentPrincipal() p: Principal, @ZBody(CreateTenant) b: z.infer<typeof CreateTenant>) {
    const passwordHash = await argon2.hash(b.owner.temporaryPassword, { type: argon2.argon2id });
    try {
      return await this.db.asSystem(async (tx) => {
        const plan = await tx.subscriptionPlan.findUnique({ where: { code: b.planCode } });
        if (!plan) throw NotFound('Plan');
        const tenant = await tx.tenant.create({ data: { slug: b.slug, clinicCode: clinicCode(), nameEn: b.nameEn, nameAr: b.nameAr } });
        await tx.tenantSettings.create({ data: { tenantId: tenant.id } });
        const now = DateTime.now();
        await tx.subscription.create({
          data: { tenantId: tenant.id, planId: plan.id, status: b.trialDays ? 'TRIAL' : 'ACTIVE', startsAt: now.toJSDate(), endsAt: now.plus({ days: b.trialDays || 30 }).toJSDate() },
        });
        await tx.featureFlag.createMany({ data: plan.modules.map((key) => ({ tenantId: tenant.id, key })) });
        const roles: Record<string, string> = {};
        for (const [key, r] of Object.entries(DEFAULT_ROLES)) {
          const role = await tx.role.create({ data: { tenantId: tenant.id, key, nameEn: r.nameEn, nameAr: r.nameAr, isSystem: true, permissions: r.permissions } });
          roles[key] = role.id;
        }
        const branch = await tx.branch.create({ data: { tenantId: tenant.id, ...b.firstBranch } });
        const user = await tx.user.upsert({ where: { email: b.owner.email }, update: {}, create: { email: b.owner.email, fullName: b.owner.fullName, passwordHash } });
        await tx.tenantMembership.create({ data: { tenantId: tenant.id, userId: user.id, roleId: roles.CLINIC_OWNER } });
        await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.tenant_create', entityType: 'Tenant', entityId: tenant.id, metadata: { slug: b.slug, plan: plan.code } });
        return { id: tenant.id, slug: tenant.slug, clinicCode: tenant.clinicCode, branchId: branch.id, ownerUserId: user.id };
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw Conflict('SLUG_TAKEN', 'This clinic address is already in use');
      throw e;
    }
  }

  @PlatformOwner()
  @Patch('tenants/:id/status')
  @ApiZodBody(StatusIn)
  async status(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(StatusIn) b: z.infer<typeof StatusIn>) {
    // Suspension never deletes data; clinics keep read access to essential records (see SECURITY.md).
    return this.db.asSystem(async (tx) => {
      if (!(await tx.tenant.findUnique({ where: { id } }))) throw NotFound('Tenant');
      const t = await tx.tenant.update({ where: { id }, data: { status: b.status } });
      await this.audit.record(tx, { tenantId: null, actor: p, action: 'platform.tenant_status', entityType: 'Tenant', entityId: id, metadata: { status: b.status } });
      return { id, status: t.status };
    });
  }

  @PlatformOwner()
  @Get('audit')
  auditLog() {
    return this.db.asSystem((tx) =>
      tx.auditLog.findMany({ where: { tenantId: null }, orderBy: { createdAt: 'desc' }, take: 200 }),
    );
  }
}
