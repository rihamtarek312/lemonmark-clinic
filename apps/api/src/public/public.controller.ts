import { Controller, Get, HttpCode, Inject, Ip, Param, Post } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type Redis from 'ioredis';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import type { PublicClinic, PublicDoctor, PublicService } from '@lm/shared';
import { Public } from '../common/auth-context';
import { AppError, NotFound } from '../common/errors';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zPhone, zUuid } from '../common/zod';
import { REDIS } from '../common/redis.module';
import { AppointmentsService } from '../booking/appointments.service';
import { PrismaService } from '../prisma/prisma.service';
import { AvailabilityService } from '../booking/availability.service';

const SlotsQuery = z.object({ branchId: zUuid, doctorId: zUuid, serviceId: zUuid, date: zDate });
const RequestIn = z.object({
  branchId: zUuid, doctorId: zUuid, serviceId: zUuid, startAt: z.string().datetime({ offset: true }),
  fullName: z.string().trim().min(3).max(120), phone: zPhone,
  /** Honeypot: real visitors never fill this hidden field. */
  website: z.string().max(200).optional(),
});

/**
 * Unauthenticated booking-site data. Only marketing-safe fields leave this controller
 * (names, titles, prices, free time slots) — never patients or appointments.
 */
@ApiTags('public')
@Controller('public/clinics')
export class PublicController {
  constructor(
    private readonly db: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly appts: AppointmentsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private async limit(key: string, max: number, ttlSeconds: number) {
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, ttlSeconds);
    if (n > max) throw new AppError('TOO_MANY_REQUESTS', 'Too many booking requests, please call the clinic', 429);
  }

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
        tx.branch.findMany({ where: { tenantId: t.id, isActive: true, isPublic: true }, orderBy: { createdAt: 'asc' } }),
        tx.tenantSettings.findUnique({ where: { tenantId: t.id } }),
      ]);
      return {
        id: t.id, slug: t.slug, name: { ar: t.nameAr, en: t.nameEn }, logoUrl: t.logoUrl, brandPrimary: t.brandPrimary,
        timezone: t.timezone, currency: t.currency, onlinePaymentEnabled: settings?.onlinePaymentEnabled ?? false,
        bookingRequests: settings?.publicBookingRequests ?? false,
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
        include: { services: { where: { service: { isActive: true, isPublic: true } } }, schedules: { where: { branch: { isActive: true, isPublic: true } }, select: { branchId: true, weekday: true } } },
        orderBy: { createdAt: 'asc' },
      });
      return docs.map((d) => ({
        id: d.id, name: { ar: d.nameAr, en: d.nameEn }, title: { ar: d.titleAr, en: d.titleEn },
        bio: d.bioAr || d.bioEn ? { ar: d.bioAr ?? '', en: d.bioEn ?? '' } : null,
        branchIds: [...new Set(d.schedules.map((s) => s.branchId))], serviceIds: d.services.map((s) => s.serviceId),
        workdays: [...new Map(d.schedules.map((s) => [`${s.branchId}:${s.weekday}`, { branchId: s.branchId, weekday: s.weekday }])).values()],
      }));
    });
  }

  @Public()
  @Get(':slug/services')
  async services(@Param('slug') slug: string): Promise<PublicService[]> {
    const t = await this.resolve({ slug });
    const [rows, settings] = await this.db.withTenant(t.id, (tx) => Promise.all([
      tx.service.findMany({ where: { tenantId: t.id, isActive: true, isPublic: true }, orderBy: { createdAt: 'asc' } }),
      tx.tenantSettings.findUnique({ where: { tenantId: t.id } }),
    ]));
    const show = settings?.showPricesOnline ?? true;
    return rows.map((s) => ({ id: s.id, name: { ar: s.nameAr, en: s.nameEn }, durationMinutes: s.durationMinutes, priceEgp: show ? s.priceEgp.toFixed(2) : null }));
  }

  @Public()
  @Get(':slug/availability')
  @ApiZodQuery(SlotsQuery)
  async slots(@Param('slug') slug: string, @ZQuery(SlotsQuery) q: z.infer<typeof SlotsQuery>) {
    const t = await this.resolve({ slug });
    return this.db.withTenant(t.id, async (tx) => {
      const svc = await tx.service.findFirst({ where: { tenantId: t.id, id: q.serviceId, isPublic: true } });
      if (!svc) throw NotFound('Service');
      if (!(await tx.branch.findFirst({ where: { tenantId: t.id, id: q.branchId, isActive: true, isPublic: true }, select: { id: true } }))) throw NotFound('Branch');
      return this.availability.slots(tx, { tenantId: t.id, ...q });
    });
  }

  /**
   * Website booking without SMS verification (only when the clinic turned it on).
   * The visit is held as BOOKED (unconfirmed) and reception confirms it by phone.
   * The response carries only the booking reference — nothing about an existing patient file.
   */
  @Public()
  @Post(':slug/booking-requests')
  @HttpCode(201)
  @ApiZodBody(RequestIn)
  async request(@Param('slug') slug: string, @Ip() ip: string, @ZBody(RequestIn) b: z.infer<typeof RequestIn>) {
    const t = await this.resolve({ slug });
    const enabled = await this.db.withTenant(t.id, (tx) => tx.tenantSettings.findUnique({ where: { tenantId: t.id } }));
    if (!enabled?.publicBookingRequests) throw new AppError('BOOKING_REQUESTS_DISABLED', 'Online booking requests are not enabled for this clinic', 403);
    const publicBranch = await this.db.withTenant(t.id, (tx) => tx.branch.findFirst({ where: { tenantId: t.id, id: b.branchId, isActive: true, isPublic: true }, select: { id: true } }));
    if (!publicBranch) throw NotFound('Branch');
    if (b.website) return { reference: 'BK-' + 'X'.repeat(6), status: 'BOOKED' }; // silently drop bots
    await this.limit(`bookreq:ip:${t.id}:${ip}`, 10, 3600);
    await this.limit(`bookreq:phone:${t.id}:${b.phone}`, 3, 86400);
    const { patientId, isNew } = await this.db.withTenant(t.id, async (tx) => {
      const existing = await tx.patient.findFirst({ where: { tenantId: t.id, phone: b.phone }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (existing) return { patientId: existing.id, isNew: false };
      const mrn = `P${new Date().getFullYear().toString().slice(2)}${String(randomInt(0, 1_000_000)).padStart(6, '0')}`;
      const p = await tx.patient.create({ data: { tenantId: t.id, mrn, fullName: b.fullName, phone: b.phone } });
      return { patientId: p.id, isNew: true };
    });
    // A failed request must not leave an empty patient file behind.
    const a = await this.appts.book(
      t.id,
      { branchId: b.branchId, doctorId: b.doctorId, serviceId: b.serviceId, startAt: b.startAt, patientId, source: 'WEBSITE', paymentMethod: 'CLINIC', notes: `Website request — name given: ${b.fullName}` },
      { kind: 'system' },
      { staff: false },
    ).catch(async (e) => {
      if (isNew) await this.db.withTenant(t.id, (tx) => tx.patient.deleteMany({ where: { tenantId: t.id, id: patientId, appointments: { none: {} } } })).catch(() => undefined);
      throw e;
    });
    return { reference: a.reference, status: a.status, startAt: a.startAt };
  }
}
