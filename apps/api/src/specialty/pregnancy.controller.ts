import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { DateTime } from 'luxon';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ZBody, zDate } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Conflict, NotFound } from '../common/errors';
import { dateOnly, fromDateOnly, localDate } from '../common/time';
import { requireModule, userIdOf } from './modules';

const txt = (max = 4000) => z.string().trim().max(max).nullable().optional();
const Create = z.object({ lmp: zDate.nullable().optional(), riskNotes: txt() });
const Update = z.object({
  lmp: zDate.nullable().optional(),
  /** Setting this records the clinician who confirmed it. */
  eddConfirmed: zDate.nullable().optional(),
  eddSource: z.enum(['LMP', 'ULTRASOUND', 'IVF_TRANSFER', 'OTHER']).nullable().optional(),
  riskNotes: txt(), visibleToPatient: z.boolean().optional(),
});
const End = z.object({ outcome: z.string().trim().min(2).max(2000), endedAt: zDate });
const VisitIn = z.object({
  phase: z.enum(['ANTENATAL', 'POSTPARTUM']).default('ANTENATAL'), visitDate: zDate,
  gaWeeks: z.number().int().min(0).max(45).nullable().optional(), gaDays: z.number().int().min(0).max(6).nullable().optional(),
  bpSystolic: z.number().int().min(40).max(300).nullable().optional(), bpDiastolic: z.number().int().min(20).max(200).nullable().optional(),
  weightKg: z.number().min(20).max(300).nullable().optional(), fundalHeightCm: z.number().min(0).max(60).nullable().optional(),
  fetalHeartRate: z.number().int().min(50).max(250).nullable().optional(), presentation: txt(60), urineProtein: txt(40), notes: txt(),
});
const ScheduleIn = z.object({ title: z.string().trim().min(1).max(200), dueDate: zDate });
const SchedulePatch = z.object({ done: z.boolean() });
const DeliveryIn = z.object({
  deliveryDate: z.string().datetime({ offset: true }), mode: z.enum(['SVD', 'CS', 'ASSISTED', 'OTHER']), gestationWeeks: z.number().int().min(18).max(45).nullable().optional(),
  babies: z.array(z.object({ sex: z.enum(['F', 'M', 'U']), weightGrams: z.number().int().min(200).max(7000).nullable().optional(), apgar1: z.number().int().min(0).max(10).nullable().optional(), apgar5: z.number().int().min(0).max(10).nullable().optional(), notes: txt(500) })).min(1).max(6),
  complications: txt(), notes: txt(),
});

/**
 * Gestational age from a clinician-confirmed EDD (EDD − 280 days = day 0). Informational only;
 * must be validated clinically before production use.
 */
export function gestationalAge(edd: Date | null, on: Date = dateOnly(localDate('Africa/Cairo'))) {
  if (!edd) return null;
  const start = DateTime.fromJSDate(edd, { zone: 'utc' }).minus({ days: 280 });
  const days = Math.floor(DateTime.fromJSDate(on, { zone: 'utc' }).startOf('day').diff(start.startOf('day'), 'days').days);
  if (days < 0 || days > 320) return null;
  return { weeks: Math.floor(days / 7), days: days % 7 };
}
/** Naegele's rule (LMP + 280 days) — returned only as a suggestion for the clinician to confirm. */
export const suggestedEddFromLmp = (lmp: Date | null) => (lmp ? DateTime.fromJSDate(lmp, { zone: 'utc' }).plus({ days: 280 }).toISODate() : null);

const shape = (p: any) => ({
  ...p,
  lmp: p.lmp ? fromDateOnly(p.lmp) : null,
  eddConfirmed: p.eddConfirmed ? fromDateOnly(p.eddConfirmed) : null,
  eddSuggestedFromLmp: suggestedEddFromLmp(p.lmp),
  gestationalAge: gestationalAge(p.eddConfirmed),
});

@ApiTags('pregnancy')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('clinical')
export class PregnancyController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @Staff(P.CLINICAL_READ)
  @Get('patients/:id/pregnancies')
  list(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'pregnancy');
      const rows = await tx.pregnancy.findMany({
        where: { tenantId: t.tenantId, patientId: id },
        include: { visits: { orderBy: { visitDate: 'asc' } }, schedule: { orderBy: { dueDate: 'asc' } }, delivery: true },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(shape);
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('patients/:id/pregnancies')
  @ApiZodBody(Create)
  create(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Create) b: z.infer<typeof Create>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'pregnancy');
      if (!(await tx.patient.findFirst({ where: { tenantId: t.tenantId, id } }))) throw NotFound('Patient');
      if (await tx.pregnancy.findFirst({ where: { tenantId: t.tenantId, patientId: id, status: 'ACTIVE' } })) throw Conflict('ACTIVE_PREGNANCY_EXISTS', 'This patient already has an active pregnancy record');
      const preg = await tx.pregnancy.create({ data: { tenantId: t.tenantId, patientId: id, lmp: b.lmp ? dateOnly(b.lmp) : null, riskNotes: b.riskNotes, createdByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'pregnancy.create', entityType: 'Pregnancy', entityId: preg.id });
      return shape({ ...preg, visits: [], schedule: [], delivery: null });
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Patch('pregnancies/:id')
  @ApiZodBody(Update)
  update(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Update) b: z.infer<typeof Update>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'pregnancy');
      const preg = await tx.pregnancy.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!preg) throw NotFound('Pregnancy');
      if (preg.status !== 'ACTIVE') throw Conflict('INVALID_STATE', 'This pregnancy record is closed');
      const data: Record<string, unknown> = { riskNotes: b.riskNotes, visibleToPatient: b.visibleToPatient, eddSource: b.eddSource };
      if (b.lmp !== undefined) data.lmp = b.lmp ? dateOnly(b.lmp) : null;
      if (b.eddConfirmed !== undefined) {
        if (b.eddConfirmed && !b.eddSource && !preg.eddSource) throw new AppError('EDD_SOURCE_REQUIRED', 'State how the EDD was determined');
        Object.assign(data, b.eddConfirmed
          ? { eddConfirmed: dateOnly(b.eddConfirmed), eddConfirmedBy: userIdOf(p), eddConfirmedAt: new Date() }
          : { eddConfirmed: null, eddConfirmedBy: null, eddConfirmedAt: null });
      }
      const u = await tx.pregnancy.update({ where: { id }, data, include: { visits: { orderBy: { visitDate: 'asc' } }, schedule: { orderBy: { dueDate: 'asc' } }, delivery: true } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'pregnancy.update', entityType: 'Pregnancy', entityId: id, metadata: { fields: Object.keys(b) } });
      return shape(u);
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('pregnancies/:id/end')
  @HttpCode(200)
  @ApiZodBody(End)
  end(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(End) b: z.infer<typeof End>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.pregnancy.updateMany({ where: { tenantId: t.tenantId, id, status: 'ACTIVE' }, data: { status: 'ENDED', outcome: b.outcome, endedAt: dateOnly(b.endedAt) } });
      if (!r.count) throw NotFound('Active pregnancy');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'pregnancy.end', entityType: 'Pregnancy', entityId: id });
      return { ok: true };
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('pregnancies/:id/visits')
  @ApiZodBody(VisitIn)
  addVisit(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(VisitIn) b: z.infer<typeof VisitIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'pregnancy');
      const preg = await tx.pregnancy.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!preg) throw NotFound('Pregnancy');
      // GA defaults to the value derived from the confirmed EDD when the clinician leaves it blank.
      const ga = b.gaWeeks == null && preg.eddConfirmed ? gestationalAge(preg.eddConfirmed, dateOnly(b.visitDate)) : null;
      const v = await tx.antenatalVisit.create({
        data: { tenantId: t.tenantId, pregnancyId: id, ...b, visitDate: dateOnly(b.visitDate), gaWeeks: b.gaWeeks ?? ga?.weeks ?? null, gaDays: b.gaDays ?? ga?.days ?? null, recordedByUserId: userIdOf(p) },
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'pregnancy.visit_add', entityType: 'Pregnancy', entityId: id });
      return v;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('pregnancies/:id/schedule')
  @ApiZodBody(ScheduleIn)
  addSchedule(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string, @ZBody(ScheduleIn) b: z.infer<typeof ScheduleIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      if (!(await tx.pregnancy.findFirst({ where: { tenantId: t.tenantId, id } }))) throw NotFound('Pregnancy');
      return tx.pregnancyScheduleItem.create({ data: { tenantId: t.tenantId, pregnancyId: id, title: b.title, dueDate: dateOnly(b.dueDate) } });
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Patch('pregnancy-schedule/:itemId')
  @ApiZodBody(SchedulePatch)
  updateSchedule(@CurrentTenant() t: TenantContext, @Param('itemId', ParseUUIDPipe) itemId: string, @ZBody(SchedulePatch) b: z.infer<typeof SchedulePatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.pregnancyScheduleItem.updateMany({ where: { tenantId: t.tenantId, id: itemId }, data: b });
      if (!r.count) throw NotFound('Schedule item');
      return { ok: true };
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Delete('pregnancy-schedule/:itemId')
  @HttpCode(204)
  async deleteSchedule(@CurrentTenant() t: TenantContext, @Param('itemId', ParseUUIDPipe) itemId: string) {
    await this.db.withTenant(t.tenantId, (tx) => tx.pregnancyScheduleItem.deleteMany({ where: { tenantId: t.tenantId, id: itemId } }));
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('pregnancies/:id/delivery')
  @ApiZodBody(DeliveryIn)
  delivery(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(DeliveryIn) b: z.infer<typeof DeliveryIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const preg = await tx.pregnancy.findFirst({ where: { tenantId: t.tenantId, id, status: 'ACTIVE' } });
      if (!preg) throw NotFound('Active pregnancy');
      const d = await tx.deliveryRecord.create({ data: { tenantId: t.tenantId, pregnancyId: id, ...b, deliveryDate: new Date(b.deliveryDate), babies: b.babies, recordedByUserId: userIdOf(p) } });
      await tx.pregnancy.update({ where: { id }, data: { status: 'DELIVERED', endedAt: new Date(b.deliveryDate) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'pregnancy.delivery', entityType: 'Pregnancy', entityId: id });
      return d;
    });
  }
}
