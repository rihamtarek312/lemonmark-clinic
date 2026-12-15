import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import { CurrentPrincipal, CurrentTenant, PatientAuth, Principal, TenantContext } from '../common/auth-context';
import { ApiZodBody, ZBody, zDate, zUuid } from '../common/zod';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsService } from '../booking/appointments.service';
import { QueueService } from '../queue/queue.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Forbidden, NotFound } from '../common/errors';
import { createPatient } from '../patients/patients.controller';
import { fromDateOnly, localDate } from '../common/time';
import { gestationalAge } from '../specialty/pregnancy.controller';

const Join = z
  .object({ clinicCode: z.string().trim().min(4).max(12).optional(), slug: z.string().trim().min(2).max(80).optional(), fullName: z.string().trim().min(2).max(120), dateOfBirth: zDate.optional() })
  .refine((v) => v.clinicCode || v.slug, 'clinicCode or slug is required');
const Book = z.object({
  branchId: zUuid, doctorId: zUuid, serviceId: zUuid, startAt: z.string().datetime({ offset: true }),
  paymentMethod: z.enum(['CLINIC', 'ONLINE']).default('CLINIC'),
  source: z.enum(['PATIENT_APP', 'WEBSITE']).default('PATIENT_APP'),
  notes: z.string().max(300).optional(),
});
const Cancel = z.object({ reason: z.string().max(300).optional() });
const Prefs = z.object({ preferredLocale: z.enum(['ar', 'en']) });
const WaitingAdd = z.object({ doctorId: zUuid, serviceId: zUuid, desiredDate: zDate });
const FeedbackIn = z.object({ appointmentId: zUuid, rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() });

/** Patient-facing API. A patient only ever sees her own records, in clinics she has joined. */
@ApiTags('patient portal')
@ApiBearerAuth()
@Controller('me')
export class PatientPortalController {
  constructor(
    private readonly db: PrismaService,
    private readonly appts: AppointmentsService,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
  ) {}

  private accountId(p: Principal) {
    if (p.kind !== 'patient') throw Forbidden();
    return p.accountId;
  }

  /** Clinics this account has joined (cross-tenant list of the account's own links only). */
  @PatientAuth({ tenant: false })
  @Get('clinics')
  async clinics(@CurrentPrincipal() p: Principal) {
    const accountId = this.accountId(p);
    return this.db.asSystem(async (tx) => {
      const rows = await tx.patient.findMany({
        where: { patientAccountId: accountId, tenant: { status: 'ACTIVE' } },
        select: { id: true, fullName: true, mrn: true, tenant: { select: { id: true, slug: true, nameAr: true, nameEn: true, brandPrimary: true, logoUrl: true } } },
      });
      return rows.map((r) => ({
        tenantId: r.tenant.id, slug: r.tenant.slug, name: { ar: r.tenant.nameAr, en: r.tenant.nameEn },
        brandPrimary: r.tenant.brandPrimary, logoUrl: r.tenant.logoUrl, patient: { id: r.id, fullName: r.fullName, mrn: r.mrn },
      }));
    });
  }

  /** Join a clinic via its code (mobile) or slug (booking website). Links an existing file with the same phone if one exists. */
  @PatientAuth({ tenant: false })
  @Post('clinics/join')
  @ApiZodBody(Join)
  async join(@CurrentPrincipal() p: Principal, @ZBody(Join) b: z.infer<typeof Join>) {
    const accountId = this.accountId(p);
    const tenant = await this.db.tenant.findFirst({
      where: { status: 'ACTIVE', ...(b.clinicCode ? { clinicCode: b.clinicCode.toUpperCase() } : { slug: b.slug!.toLowerCase() }) },
    });
    if (!tenant) throw NotFound('Clinic');
    const account = await this.db.patientAccount.findUniqueOrThrow({ where: { id: accountId } });
    return this.db.withTenant(tenant.id, async (tx) => {
      let patient = await tx.patient.findFirst({ where: { tenantId: tenant.id, patientAccountId: accountId } });
      if (!patient) {
        // Reception may already have registered this phone number: link the most recent unlinked file.
        const existing = await tx.patient.findFirst({ where: { tenantId: tenant.id, phone: account.phone, patientAccountId: null }, orderBy: { createdAt: 'desc' } });
        if (existing) {
          patient = await tx.patient.update({ where: { id: existing.id }, data: { patientAccountId: accountId } });
        } else {
          const created = await createPatient(tx, tenant.id, { fullName: b.fullName, phone: account.phone, dateOfBirth: b.dateOfBirth, patientAccountId: accountId });
          patient = await tx.patient.findUniqueOrThrow({ where: { id: created.id } });
        }
        await this.audit.record(tx, { tenantId: tenant.id, actor: p, action: 'patient.join_clinic', entityType: 'Patient', entityId: patient.id });
      }
      return { tenantId: tenant.id, slug: tenant.slug, name: { ar: tenant.nameAr, en: tenant.nameEn }, patient: { id: patient.id, fullName: patient.fullName, mrn: patient.mrn } };
    });
  }

  @PatientAuth({ tenant: false })
  @Patch('preferences')
  @ApiZodBody(Prefs)
  async prefs(@CurrentPrincipal() p: Principal, @ZBody(Prefs) b: z.infer<typeof Prefs>) {
    await this.db.patientAccount.update({ where: { id: this.accountId(p) }, data: { preferredLocale: b.preferredLocale } });
    return { ok: true };
  }

  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Get('appointments')
  async appointments(@CurrentTenant() t: TenantContext) {
    const tz = (await this.db.tenant.findUniqueOrThrow({ where: { id: t.tenantId }, select: { timezone: true } })).timezone;
    const all = await this.appts.list(t.tenantId, { patientId: t.patientId! }, false);
    const today = localDate(tz);
    return {
      upcoming: all.filter((a) => a.serviceDate >= today && ['BOOKED', 'CONFIRMED', 'CHECKED_IN'].includes(a.status)),
      past: all.filter((a) => !(a.serviceDate >= today && ['BOOKED', 'CONFIRMED', 'CHECKED_IN'].includes(a.status))).reverse(),
    };
  }

  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Post('appointments')
  @ApiZodBody(Book)
  book(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(Book) b: z.infer<typeof Book>) {
    return this.appts.book(t.tenantId, { ...b, patientId: t.patientId! }, p, { staff: false });
  }

  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Post('appointments/:id/cancel')
  @HttpCode(200)
  @ApiZodBody(Cancel)
  cancel(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Cancel) b: z.infer<typeof Cancel>) {
    return this.appts.cancel(t.tenantId, id, p, b.reason, t.patientId);
  }

  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Post('waiting-list')
  @ApiZodBody(WaitingAdd)
  async waiting(@CurrentTenant() t: TenantContext, @ZBody(WaitingAdd) b: z.infer<typeof WaitingAdd>) {
    const e = await this.appts.addToWaitingList(t.tenantId, { ...b, patientId: t.patientId! });
    return { id: e.id };
  }

  /**
   * Records the clinic has released to the patient: final prescriptions, and lab / ultrasound
   * results a clinician explicitly shared. Drafts, notes and unshared results never appear here.
   */
  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Get('records')
  records(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const [prescriptions, labs, ultrasounds] = await Promise.all([
        tx.prescription.findMany({
          where: { tenantId: t.tenantId, patientId: t.patientId!, status: 'FINAL', encounter: { status: 'FINALIZED' } },
          orderBy: { issuedAt: 'desc' },
          select: {
            id: true, issuedAt: true, notes: true,
            items: { orderBy: { position: 'asc' }, select: { drugName: true, strength: true, dose: true, route: true, frequency: true, duration: true, instructions: true } },
            encounter: { select: { doctor: { select: { nameAr: true, nameEn: true } } } },
          },
        }),
        tx.labResult.findMany({ where: { tenantId: t.tenantId, patientId: t.patientId!, visibleToPatient: true }, orderBy: { takenAt: 'desc' }, select: { id: true, testName: true, value: true, unit: true, referenceRange: true, flag: true, takenAt: true } }),
        tx.ultrasoundRecord.findMany({ where: { tenantId: t.tenantId, patientId: t.patientId!, visibleToPatient: true }, orderBy: { performedAt: 'desc' }, select: { id: true, kind: true, findings: true, impression: true, performedAt: true } }),
      ]);
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'patient.records_view', entityType: 'Patient', entityId: t.patientId });
      return {
        prescriptions: prescriptions.map((r) => ({ id: r.id, issuedAt: r.issuedAt, notes: r.notes, items: r.items, doctor: { ar: r.encounter.doctor.nameAr, en: r.encounter.doctor.nameEn } })),
        labs, ultrasounds,
      };
    });
  }

  /** Rate a completed visit (one rating per visit). */
  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Post('feedback')
  @ApiZodBody(FeedbackIn)
  feedback(@CurrentTenant() t: TenantContext, @ZBody(FeedbackIn) b: z.infer<typeof FeedbackIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { tenantId: t.tenantId, id: b.appointmentId, patientId: t.patientId!, status: 'COMPLETED' } });
      if (!a) throw NotFound('Completed visit');
      const existing = await tx.patientFeedback.findFirst({ where: { tenantId: t.tenantId, appointmentId: a.id } });
      if (existing) return { ok: true };
      await tx.patientFeedback.create({ data: { tenantId: t.tenantId, patientId: t.patientId!, appointmentId: a.id, rating: b.rating, comment: b.comment } });
      return { ok: true };
    });
  }

  /** Pregnancy tracker: only the clinician-confirmed EDD and items the doctor chose to share. */
  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Get('pregnancy')
  pregnancy(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const enabled = await tx.featureFlag.findFirst({ where: { tenantId: t.tenantId, key: 'pregnancy', enabled: true } });
      if (!enabled) return { enabled: false, pregnancy: null };
      const preg = await tx.pregnancy.findFirst({
        where: { tenantId: t.tenantId, patientId: t.patientId!, status: 'ACTIVE', visibleToPatient: true },
        include: { schedule: { where: { done: false }, orderBy: { dueDate: 'asc' } }, visits: { orderBy: { visitDate: 'desc' }, select: { visitDate: true, gaWeeks: true, gaDays: true } } },
      });
      if (!preg) return { enabled: true, pregnancy: null };
      return { enabled: true, pregnancy: {
        eddConfirmed: preg.eddConfirmed ? fromDateOnly(preg.eddConfirmed) : null,
        gestationalAge: gestationalAge(preg.eddConfirmed),
        upcoming: preg.schedule.map((s) => ({ title: s.title, dueDate: fromDateOnly(s.dueDate) })),
        visits: preg.visits.map((v) => ({ date: fromDateOnly(v.visitDate), gaWeeks: v.gaWeeks, gaDays: v.gaDays })),
      } };
    });
  }

  /** IVF journey: cycle stage, the clinician-approved medication schedule and test date — no lab details. */
  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Get('ivf')
  ivf(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const enabled = await tx.featureFlag.findFirst({ where: { tenantId: t.tenantId, key: 'ivf', enabled: true } });
      if (!enabled) return { enabled: false, cycle: null };
      const c = await tx.ivfCycle.findFirst({
        where: { tenantId: t.tenantId, patientId: t.patientId!, visibleToPatient: true, status: { notIn: ['CANCELLED'] } },
        orderBy: { cycleNumber: 'desc' },
        include: { medications: { where: { active: true }, orderBy: { startDate: 'asc' } } },
      });
      if (!c) return { enabled: true, cycle: null };
      return { enabled: true, cycle: {
        cycleNumber: c.cycleNumber, treatmentType: c.treatmentType, status: c.status,
        startDate: c.startDate ? fromDateOnly(c.startDate) : null,
        triggerAt: c.triggerAt, betaHcgDate: c.betaHcgDate ? fromDateOnly(c.betaHcgDate) : null,
        medications: c.medications.map((m) => ({ drugName: m.drugName, dose: m.dose, route: m.route, timeOfDay: m.timeOfDay, startDate: fromDateOnly(m.startDate), endDate: m.endDate ? fromDateOnly(m.endDate) : null, instructions: m.instructions })),
      } };
    });
  }

  @PatientAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: true })
  @Get('queue')
  queueStatus(@CurrentTenant() t: TenantContext) {
    if (!t.patientId) throw new AppError('NO_PATIENT', 'No patient record');
    return this.queue.patientStatus(t.tenantId, t.patientId);
  }
}
