import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import type { PublicClinic, PublicDoctor, PublicService } from '@lm/shared';
import { Public } from '../common/auth-context';
import { NotFound } from '../common/errors';
import { ApiZodQuery, ZQuery, zDate, zUuid } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AvailabilityService } from '../booking/availability.service';

const SlotsQuery = z.object({ branchId: zUuid, doctorId: zUuid, serviceId: zUuid, date: zDate });

/**
 * Unauthenticated booking-site data. Only marketing-safe fields leave this controller
 * (names, titles, prices, free time slots) — never patients or appointments.
 */
@ApiTags('public')
@Controller('public/clinics')
export class PublicController {
  constructor(private readonly db: PrismaService, private readonly availability: AvailabilityService) {}

  private async resolve(by: { slug?: string; code?: string }) {
    const t = await this.db.tenant.findFirst({
      where: { status: 'ACTIVE', ...(by.slug ? { slug: by.slug.toLowerCase() } : { clinicCode: by.code!.toUpperCase() }) },
    });
    if (!t) throw NotFound('Clinic');
    return t;
  }

  private async clinic(t: Awaited<ReturnType<PublicController['resolve']>>): Promise<PublicClinic & { id: string }> {
    return this.db.withTenant(t.id, async (tx) => {
      const [branches, settings] = await Promise.all([
        tx.branch.findMany({ where: { tenantId: t.id, isActive: true }, orderBy: { createdAt: 'asc' } }),
        tx.tenantSettings.findUnique({ where: { tenantId: t.id } }),
      ]);
      return {
        id: t.id, slug: t.slug, name: { ar: t.nameAr, en: t.nameEn }, logoUrl: t.logoUrl, brandPrimary: t.brandPrimary,
        timezone: t.timezone, currency: t.currency, onlinePaymentEnabled: settings?.onlinePaymentEnabled ?? false,
        branches: branches.map((b) => ({ id: b.id, name: { ar: b.nameAr, en: b.nameEn }, address: b.address })),
      };
    });
  }

  @Public()
  @Get(':slug')
  async bySlug(@Param('slug') slug: string) {
    return this.clinic(await this.resolve({ slug }));
  }

  @Public()
  @Get('by-code/:code')
  async byCode(@Param('code') code: string) {
    return this.clinic(await this.resolve({ code }));
  }

  @Public()
  @Get(':slug/doctors')
  async doctors(@Param('slug') slug: string): Promise<PublicDoctor[]> {
    const t = await this.resolve({ slug });
    return this.db.withTenant(t.id, async (tx) => {
      const docs = await tx.doctor.findMany({
        where: { tenantId: t.id, isBookable: true },
        include: { services: { where: { service: { isActive: true, isPublic: true } } }, schedules: { select: { branchId: true } } },
        orderBy: { createdAt: 'asc' },
      });
      return docs.map((d) => ({
        id: d.id, name: { ar: d.nameAr, en: d.nameEn }, title: { ar: d.titleAr, en: d.titleEn },
        bio: d.bioAr || d.bioEn ? { ar: d.bioAr ?? '', en: d.bioEn ?? '' } : null,
        branchIds: [...new Set(d.schedules.map((s) => s.branchId))], serviceIds: d.services.map((s) => s.serviceId),
      }));
    });
  }

  @Public()
  @Get(':slug/services')
  async services(@Param('slug') slug: string): Promise<PublicService[]> {
    const t = await this.resolve({ slug });
    const rows = await this.db.withTenant(t.id, (tx) =>
      tx.service.findMany({ where: { tenantId: t.id, isActive: true, isPublic: true }, orderBy: { createdAt: 'asc' } }),
    );
    return rows.map((s) => ({ id: s.id, name: { ar: s.nameAr, en: s.nameEn }, durationMinutes: s.durationMinutes, priceEgp: s.priceEgp.toFixed(2) }));
  }

  @Public()
  @Get(':slug/availability')
  @ApiZodQuery(SlotsQuery)
  async slots(@Param('slug') slug: string, @ZQuery(SlotsQuery) q: z.infer<typeof SlotsQuery>) {
    const t = await this.resolve({ slug });
    return this.db.withTenant(t.id, async (tx) => {
      const svc = await tx.service.findFirst({ where: { tenantId: t.id, id: q.serviceId, isPublic: true } });
      if (!svc) throw NotFound('Service');
      return this.availability.slots(tx, { tenantId: t.id, ...q });
    });
  }
}
