import { Controller, Get, Inject, Ip, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type Redis from 'ioredis';
import type { PublicTracking } from '@lm/shared';
import { Public } from '../common/auth-context';
import { AppError, NotFound } from '../common/errors';
import { REDIS } from '../common/redis.module';
import { fromDateOnly, localDate } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { QueueViewsService } from '../queue/queue-views.service';
import { poolName } from './public.controller';

/**
 * No-login booking tracking. Whoever holds the link sees the time, the place and the queue position
 * for that one booking — never the patient's name, phone or anything clinical — because links get forwarded.
 */
@ApiTags('public')
@Controller('public/track')
export class PublicTrackController {
  constructor(
    private readonly db: PrismaService,
    private readonly views: QueueViewsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Public()
  @Get(':token')
  async track(@Param('token') token: string, @Ip() ip: string): Promise<PublicTracking> {
    if (!/^[A-Za-z0-9_-]{32}$/.test(token)) throw NotFound('Booking');
    const key = `track:ip:${ip}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 60);
    if (n > 60) throw new AppError('TOO_MANY_REQUESTS', 'Too many requests', 429);

    // Cross-tenant lookup by an unguessable token only; everything after runs inside the tenant.
    const found = await this.db.asSystem((tx) => tx.appointment.findUnique({ where: { trackToken: token }, select: { id: true, tenantId: true } }));
    if (!found) throw NotFound('Booking');

    return this.db.withTenant(found.tenantId, async (tx) => {
      const a = await tx.appointment.findUniqueOrThrow({
        where: { id: found.id },
        include: {
          tenant: { select: { slug: true, nameAr: true, nameEn: true, brandPrimary: true, publicBackground: true, timezone: true, status: true } },
          doctor: { select: { nameAr: true, nameEn: true, photoUrl: true, poolKey: true } },
          service: { select: { nameAr: true, nameEn: true } },
          branch: { select: { nameAr: true, nameEn: true, address: true, phone: true } },
          queueTicket: { select: { id: true } },
        },
      });
      if (a.tenant.status !== 'ACTIVE') throw NotFound('Booking');
      const serviceDate = fromDateOnly(a.serviceDate);
      const isToday = serviceDate === localDate(a.tenant.timezone);
      let queue: PublicTracking['queue'] = null;
      if (isToday && a.queueTicket) {
        const v = this.views.patient(await this.views.load(tx, found.tenantId, a.doctorId, serviceDate), a.queueTicket.id);
        if (v) queue = {
          myTicket: v.myTicket, myState: v.myState, currentTicket: v.currentTicket,
          patientsAhead: v.patientsAhead, estimatedWaitMinutes: v.estimatedWaitMinutes, paused: v.paused,
        };
      }
      return {
        reference: a.reference, status: a.status,
        clinic: { name: { ar: a.tenant.nameAr, en: a.tenant.nameEn }, brandPrimary: a.tenant.brandPrimary, publicBackground: a.tenant.publicBackground, slug: a.tenant.slug },
        doctor: { name: a.doctor.poolKey ? { ar: poolName(a.doctor.nameAr), en: poolName(a.doctor.nameEn) } : { ar: a.doctor.nameAr, en: a.doctor.nameEn }, photoUrl: a.doctor.photoUrl },
        service: { ar: a.service.nameAr, en: a.service.nameEn },
        branch: { name: { ar: a.branch.nameAr, en: a.branch.nameEn }, address: a.branch.address, phone: a.branch.phone },
        startAt: a.startAt.toISOString(), serviceDate, isToday, queue, updatedAt: new Date().toISOString(),
      };
    });
  }
}
