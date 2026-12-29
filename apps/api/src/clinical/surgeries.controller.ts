import { Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { DateTime } from 'luxon';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zUuid } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError, NotFound } from '../common/errors';
import { Prisma } from '../generated/prisma/client';
import { requireModule, userIdOf } from '../specialty/modules';

const ANESTHESIA = ['GENERAL', 'SPINAL', 'EPIDURAL', 'LOCAL', 'SEDATION', 'NONE'] as const;
const text = (n = 4000) => z.string().trim().max(n).nullable().optional();
const SurgeryIn = z.object({
  doctorId: zUuid.optional(),
  procedure: z.string().trim().min(2).max(200),
  facility: text(200),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  anesthesia: z.enum(ANESTHESIA).nullable().optional(),
  indication: text(),
  preOpNotes: text(),
  priceEgp: z.number().min(0).max(10_000_000).nullable().optional(),
});
const SurgeryPatch = SurgeryIn.partial().extend({
  status: z.enum(['PLANNED', 'SCHEDULED', 'DONE', 'CANCELLED']).optional(),
  operativeNotes: text(), postOpNotes: text(), complications: text(),
  dischargedAt: z.string().datetime({ offset: true }).nullable().optional(),
  cancelReason: text(300),
});
const ScheduleQuery = z.object({ from: zDate, to: zDate });

/**
 * Surgeries (operations). Clinical notes are visible only with clinical.read; the front-desk
 * schedule (appointment.read) shows date, patient, procedure and place — no notes.
 */
@ApiTags('surgeries')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('surgeries')
export class SurgeriesController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @Staff(P.CLINICAL_READ)
  @Get('patients/:patientId')
  list(@CurrentTenant() t: TenantContext, @Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'surgeries');
      return tx.surgery.findMany({ where: { tenantId: t.tenantId, patientId }, orderBy: [{ scheduledAt: 'desc' }, { createdAt: 'desc' }] });
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('patients/:patientId')
  @ApiZodBody(SurgeryIn)
  create(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('patientId', ParseUUIDPipe) patientId: string, @ZBody(SurgeryIn) b: z.infer<typeof SurgeryIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'surgeries');
      const patient = await tx.patient.findFirst({ where: { tenantId: t.tenantId, id: patientId }, select: { id: true } });
      if (!patient) throw NotFound('Patient');
      const doctorId = b.doctorId
        ?? (await tx.doctor.findFirst({ where: { tenantId: t.tenantId, membershipId: t.membershipId }, select: { id: true } }))?.id
        ?? (await tx.doctor.findFirst({ where: { tenantId: t.tenantId }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id;
      if (!doctorId) throw NotFound('Doctor');
      if (!(await tx.doctor.findFirst({ where: { tenantId: t.tenantId, id: doctorId }, select: { id: true } }))) throw NotFound('Doctor');
      const s = await tx.surgery.create({
        data: {
          tenantId: t.tenantId, patientId, doctorId, procedure: b.procedure, facility: b.facility, anesthesia: b.anesthesia,
          indication: b.indication, preOpNotes: b.preOpNotes, createdByUserId: userIdOf(p),
          scheduledAt: b.scheduledAt ? new Date(b.scheduledAt) : null, status: b.scheduledAt ? 'SCHEDULED' : 'PLANNED',
          priceEgp: b.priceEgp != null ? new Prisma.Decimal(b.priceEgp) : null,
        },
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'surgery.create', entityType: 'Surgery', entityId: s.id });
      return s;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Patch(':id')
  @ApiZodBody(SurgeryPatch)
  update(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(SurgeryPatch) b: z.infer<typeof SurgeryPatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const cur = await tx.surgery.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!cur) throw NotFound('Surgery');
      if (b.status === 'CANCELLED' && !(b.cancelReason ?? cur.cancelReason)) throw new AppError('REASON_REQUIRED', 'A cancellation reason is required');
      if (b.status === 'DONE' && !(b.operativeNotes ?? cur.operativeNotes)) throw new AppError('OPERATIVE_NOTES_REQUIRED', 'Operative notes are required to mark the surgery done');
      const { scheduledAt, dischargedAt, priceEgp, ...rest } = b;
      const s = await tx.surgery.update({
        where: { id },
        data: {
          ...rest,
          ...(scheduledAt !== undefined ? { scheduledAt: scheduledAt ? new Date(scheduledAt) : null } : {}),
          ...(dischargedAt !== undefined ? { dischargedAt: dischargedAt ? new Date(dischargedAt) : null } : {}),
          ...(priceEgp !== undefined ? { priceEgp: priceEgp != null ? new Prisma.Decimal(priceEgp) : null } : {}),
          ...(scheduledAt && cur.status === 'PLANNED' && !b.status ? { status: 'SCHEDULED' as const } : {}),
        },
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'surgery.update', entityType: 'Surgery', entityId: id, metadata: { fields: Object.keys(b), status: s.status } });
      return s;
    });
  }

  /** Operating list for the front desk: who, what, where and when — no clinical notes. */
  @Staff(P.APPOINTMENT_READ)
  @Get('schedule')
  @ApiZodQuery(ScheduleQuery)
  schedule(@CurrentTenant() t: TenantContext, @ZQuery(ScheduleQuery) q: z.infer<typeof ScheduleQuery>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'surgeries');
      const tz = (await tx.tenant.findUniqueOrThrow({ where: { id: t.tenantId }, select: { timezone: true } })).timezone;
      return tx.surgery.findMany({
        where: {
          tenantId: t.tenantId, status: { in: ['PLANNED', 'SCHEDULED', 'DONE'] },
          OR: [
            { scheduledAt: { gte: DateTime.fromISO(q.from, { zone: tz }).startOf('day').toJSDate(), lte: DateTime.fromISO(q.to, { zone: tz }).endOf('day').toJSDate() } },
            { scheduledAt: null, status: 'PLANNED' },
          ],
        },
        select: { id: true, procedure: true, facility: true, scheduledAt: true, status: true, anesthesia: true, doctorId: true, patient: { select: { id: true, fullName: true, mrn: true, phone: true } } },
        orderBy: [{ scheduledAt: 'asc' }],
        take: 300,
      });
    });
  }
}
