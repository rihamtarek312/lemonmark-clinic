import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zUuid } from '../common/zod';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Conflict, NotFound } from '../common/errors';
import { dateOnly, fromDateOnly, localDate } from '../common/time';

const txt = (max = 4000) => z.string().trim().max(max).nullable().optional();
const HistoryIn = z.object({
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullable().optional(),
  allergies: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  chronicConditions: txt(), surgicalHistory: txt(), familyHistory: txt(), gynecologicHistory: txt(), obstetricSummary: txt(500),
  gravida: z.number().int().min(0).max(30).nullable().optional(), para: z.number().int().min(0).max(30).nullable().optional(),
  abortions: z.number().int().min(0).max(30).nullable().optional(), currentMedications: txt(), notes: txt(),
});
const EncounterCreate = z.object({ patientId: zUuid, appointmentId: zUuid.optional(), doctorId: zUuid.optional() });
const Item = z.object({
  drugName: z.string().trim().min(1).max(200), strength: txt(100), dose: z.string().trim().min(1).max(100), route: txt(60),
  frequency: z.string().trim().min(1).max(120), duration: txt(120), instructions: txt(500),
});
const EncounterPatch = z.object({
  chiefComplaint: txt(2000), examination: txt(), assessment: txt(), plan: txt(),
  bpSystolic: z.number().int().min(40).max(300).nullable().optional(), bpDiastolic: z.number().int().min(20).max(200).nullable().optional(),
  pulse: z.number().int().min(20).max(250).nullable().optional(), temperatureC: z.number().min(30).max(45).nullable().optional(),
  weightKg: z.number().min(1).max(400).nullable().optional(), heightCm: z.number().min(30).max(250).nullable().optional(),
  followUpDate: zDate.nullable().optional(),
  diagnoses: z.array(z.object({ code: txt(20), description: z.string().trim().min(1).max(300), isPrimary: z.boolean().default(false) })).max(20).optional(),
  prescription: z.object({ notes: txt(1000), items: z.array(Item).max(30) }).optional(),
  labTests: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  labNotes: txt(1000),
});
const Amend = z.object({ reason: z.string().trim().min(5).max(500) });
const LabResultIn = z.object({
  labOrderId: zUuid.optional(), testName: z.string().trim().min(1).max(120), value: z.string().trim().min(1).max(120),
  unit: txt(40), referenceRange: txt(80), flag: z.enum(['LOW', 'HIGH', 'ABNORMAL', 'CRITICAL']).nullable().optional(),
  takenAt: z.string().datetime({ offset: true }), visibleToPatient: z.boolean().default(false),
});
const UltrasoundIn = z.object({
  encounterId: zUuid.optional(), kind: z.enum(['PELVIC', 'TRANSVAGINAL', 'OBSTETRIC', 'FOLLICULAR', 'BREAST', 'OTHER']),
  findings: z.string().trim().min(1).max(6000), impression: txt(2000), performedAt: z.string().datetime({ offset: true }), visibleToPatient: z.boolean().default(false),
});
const Share = z.object({ visibleToPatient: z.boolean() });
const WorklistQuery = z.object({ date: zDate.optional(), doctorId: zUuid.optional() });

const isLocked = (e: unknown) => /immutable|append-only/i.test(String((e as Error)?.message ?? ''));

const encounterInclude = {
  diagnoses: { orderBy: { isPrimary: 'desc' as const } },
  prescriptions: { include: { items: { orderBy: { position: 'asc' as const } } } },
  labOrders: { include: { results: true } },
  ultrasounds: true,
  doctor: { select: { id: true, nameAr: true, nameEn: true } },
};

/**
 * Electronic medical record. Every chart open is audited. Finalized documents are immutable
 * (database triggers) — corrections are amendments with a reason. No diagnosis, dose or treatment
 * is ever suggested or computed by the system.
 */
@ApiTags('clinical (EMR)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('clinical')
export class ClinicalController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async myDoctorId(tx: Tx, t: TenantContext): Promise<string | null> {
    const d = await tx.doctor.findFirst({ where: { tenantId: t.tenantId, membershipId: t.membershipId }, select: { id: true } });
    return d?.id ?? null;
  }

  private async locked<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (isLocked(e)) throw Conflict('RECORD_LOCKED', 'This record is finalized; create an amendment instead');
      throw e;
    }
  }

  /** Doctor's worklist: today's appointments and queue for the signed-in doctor (or a chosen doctor). */
  @Staff(P.CLINICAL_READ, P.APPOINTMENT_READ)
  @Get('worklist')
  @ApiZodQuery(WorklistQuery)
  worklist(@CurrentTenant() t: TenantContext, @ZQuery(WorklistQuery) q: z.infer<typeof WorklistQuery>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const tz = (await tx.tenant.findUniqueOrThrow({ where: { id: t.tenantId }, select: { timezone: true } })).timezone;
      const date = q.date ?? localDate(tz);
      const doctorId = q.doctorId ?? (await this.myDoctorId(tx, t)) ?? (await tx.doctor.findFirst({ where: { tenantId: t.tenantId }, orderBy: { createdAt: 'asc' } }))?.id;
      if (!doctorId) return { date, doctorId: null, items: [] };
      const appts = await tx.appointment.findMany({
        where: { tenantId: t.tenantId, doctorId, serviceDate: dateOnly(date), status: { notIn: ['CANCELLED', 'RESCHEDULED'] } },
        include: { patient: { select: { id: true, fullName: true, mrn: true, dateOfBirth: true } }, service: { select: { nameAr: true, nameEn: true } }, queueTicket: { select: { label: true, state: true } } },
        orderBy: { startAt: 'asc' },
      });
      const walkIns = await tx.queueTicket.findMany({
        where: { tenantId: t.tenantId, doctorId, serviceDate: dateOnly(date), appointmentId: null },
        include: { patient: { select: { id: true, fullName: true, mrn: true, dateOfBirth: true } } },
      });
      const encounters = await tx.encounter.findMany({
        where: { tenantId: t.tenantId, doctorId, patientId: { in: [...appts.map((a) => a.patientId), ...walkIns.map((w) => w.patientId)] }, encounterDate: { gte: dateOnly(date) } },
        select: { id: true, patientId: true, appointmentId: true, status: true },
      });
      const encFor = (patientId: string, appointmentId: string | null) =>
        encounters.find((e) => e.appointmentId === appointmentId && e.patientId === patientId) ?? encounters.find((e) => e.patientId === patientId);
      return {
        date, doctorId,
        items: [
          ...appts.map((a) => ({
            appointmentId: a.id, startAt: a.startAt.toISOString(), patient: a.patient, service: { ar: a.service.nameAr, en: a.service.nameEn },
            status: a.status, ticket: a.queueTicket, encounter: encFor(a.patientId, a.id) ?? null,
          })),
          ...walkIns.map((w) => ({
            appointmentId: null, startAt: (w.checkedInAt ?? w.createdAt).toISOString(), patient: w.patient, service: { ar: 'حضور مباشر', en: 'Walk-in' },
            status: 'CHECKED_IN', ticket: { label: w.label, state: w.state }, encounter: encFor(w.patientId, null) ?? null,
          })),
        ],
      };
    });
  }

  @Staff(P.CLINICAL_READ)
  @Get('patients/:id/chart')
  chart(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { tenantId: t.tenantId, id }, select: { id: true, fullName: true, mrn: true, phone: true, dateOfBirth: true, emergencyContact: true, maritalStatus: true, husbandName: true, marriageDate: true } });
      if (!patient) throw NotFound('Patient');
      const [history, encounters, labResults, ultrasounds, appointments] = await Promise.all([
        tx.medicalHistoryVersion.findFirst({ where: { tenantId: t.tenantId, patientId: id }, orderBy: { version: 'desc' } }),
        tx.encounter.findMany({
          where: { tenantId: t.tenantId, patientId: id },
          orderBy: { encounterDate: 'desc' },
          include: { diagnoses: true, doctor: { select: { nameAr: true, nameEn: true } }, prescriptions: { include: { items: { orderBy: { position: 'asc' } } } } },
          take: 100,
        }),
        tx.labResult.findMany({ where: { tenantId: t.tenantId, patientId: id }, orderBy: { takenAt: 'desc' }, take: 200 }),
        tx.ultrasoundRecord.findMany({ where: { tenantId: t.tenantId, patientId: id }, orderBy: { performedAt: 'desc' }, take: 100 }),
        tx.appointment.findMany({ where: { tenantId: t.tenantId, patientId: id, status: { in: ['BOOKED', 'CONFIRMED'] }, startAt: { gte: new Date() } }, orderBy: { startAt: 'asc' }, take: 5, select: { id: true, startAt: true, reference: true } }),
      ]);
      // Every chart access is recorded (who opened which record, when).
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.chart_view', entityType: 'Patient', entityId: id });
      return { patient: { ...patient, dateOfBirth: patient.dateOfBirth ? fromDateOnly(patient.dateOfBirth) : null }, history, encounters, labResults, ultrasounds, upcoming: appointments };
    });
  }

  @Staff(P.CLINICAL_READ)
  @Get('patients/:id/history/versions')
  historyVersions(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(t.tenantId, (tx) => tx.medicalHistoryVersion.findMany({ where: { tenantId: t.tenantId, patientId: id }, orderBy: { version: 'desc' } }));
  }

  /** Saves a new version of the medical background (previous versions are kept). */
  @Staff(P.CLINICAL_WRITE)
  @Put('patients/:id/history')
  @ApiZodBody(HistoryIn)
  saveHistory(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(HistoryIn) b: z.infer<typeof HistoryIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      if (!(await tx.patient.findFirst({ where: { tenantId: t.tenantId, id } }))) throw NotFound('Patient');
      const last = await tx.medicalHistoryVersion.findFirst({ where: { tenantId: t.tenantId, patientId: id }, orderBy: { version: 'desc' }, select: { version: true } });
      const v = await tx.medicalHistoryVersion.create({ data: { tenantId: t.tenantId, patientId: id, version: (last?.version ?? 0) + 1, recordedByUserId: p.kind === 'staff' ? p.userId : '', ...b } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.history_update', entityType: 'Patient', entityId: id, metadata: { version: v.version } });
      return v;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('encounters')
  @ApiZodBody(EncounterCreate)
  createEncounter(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(EncounterCreate) b: z.infer<typeof EncounterCreate>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      if (!(await tx.patient.findFirst({ where: { tenantId: t.tenantId, id: b.patientId } }))) throw NotFound('Patient');
      const doctorId = b.doctorId ?? (await this.myDoctorId(tx, t));
      if (!doctorId) throw new AppError('DOCTOR_REQUIRED', 'Your account is not linked to a doctor profile; choose the doctor');
      if (b.appointmentId) {
        const existing = await tx.encounter.findFirst({ where: { tenantId: t.tenantId, appointmentId: b.appointmentId, status: 'DRAFT' } });
        if (existing) return existing; // idempotent: re-opening the same visit continues the draft
      }
      const e = await tx.encounter.create({
        data: { tenantId: t.tenantId, patientId: b.patientId, doctorId, appointmentId: b.appointmentId, encounterDate: new Date(), createdByUserId: p.kind === 'staff' ? p.userId : '' },
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.encounter_create', entityType: 'Encounter', entityId: e.id });
      return e;
    });
  }

  @Staff(P.CLINICAL_READ)
  @Get('encounters/:id')
  async encounter(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const e = await tx.encounter.findFirst({ where: { tenantId: t.tenantId, id }, include: { ...encounterInclude, patient: { select: { id: true, fullName: true, mrn: true, dateOfBirth: true } } } });
      if (!e) throw NotFound('Encounter');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.encounter_view', entityType: 'Encounter', entityId: id });
      return e;
    });
  }

  /** Draft autosave. Replaces diagnoses / prescription items / lab tests when provided. */
  @Staff(P.CLINICAL_WRITE)
  @Patch('encounters/:id')
  @ApiZodBody(EncounterPatch)
  updateEncounter(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(EncounterPatch) b: z.infer<typeof EncounterPatch>) {
    const { diagnoses, prescription, labTests, labNotes, followUpDate, ...fields } = b;
    return this.locked(() =>
      this.db.withTenant(t.tenantId, async (tx) => {
        const e = await tx.encounter.findFirst({ where: { tenantId: t.tenantId, id } });
        if (!e) throw NotFound('Encounter');
        if (e.status !== 'DRAFT') throw Conflict('RECORD_LOCKED', 'This record is finalized; create an amendment instead');
        await tx.encounter.update({ where: { id }, data: { ...fields, ...(followUpDate !== undefined ? { followUpDate: followUpDate ? dateOnly(followUpDate) : null } : {}) } });
        if (diagnoses) {
          await tx.diagnosis.deleteMany({ where: { tenantId: t.tenantId, encounterId: id } });
          if (diagnoses.length) await tx.diagnosis.createMany({ data: diagnoses.map((d) => ({ tenantId: t.tenantId, encounterId: id, ...d })) });
        }
        if (prescription) {
          let rx = await tx.prescription.findFirst({ where: { tenantId: t.tenantId, encounterId: id } });
          if (!rx) rx = await tx.prescription.create({ data: { tenantId: t.tenantId, encounterId: id, patientId: e.patientId } });
          await tx.prescription.update({ where: { id: rx.id }, data: { notes: prescription.notes ?? null } });
          await tx.prescriptionItem.deleteMany({ where: { tenantId: t.tenantId, prescriptionId: rx.id } });
          if (prescription.items.length)
            await tx.prescriptionItem.createMany({ data: prescription.items.map((it, i) => ({ tenantId: t.tenantId, prescriptionId: rx!.id, position: i, ...it })) });
        }
        if (labTests) {
          const order = await tx.labOrder.findFirst({ where: { tenantId: t.tenantId, encounterId: id } });
          if (order) await tx.labOrder.update({ where: { id: order.id }, data: { tests: labTests, notes: labNotes ?? order.notes } });
          else if (labTests.length) await tx.labOrder.create({ data: { tenantId: t.tenantId, encounterId: id, patientId: e.patientId, tests: labTests, notes: labNotes ?? null } });
        }
        return tx.encounter.findFirstOrThrow({ where: { id }, include: encounterInclude });
      }),
    );
  }

  /** Signs the visit. After this nothing in it can change; the prescription becomes final. */
  @Staff(P.CLINICAL_WRITE)
  @Post('encounters/:id/finalize')
  @HttpCode(200)
  finalize(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.locked(() =>
      this.db.withTenant(t.tenantId, async (tx) => {
        const e = await tx.encounter.findFirst({ where: { tenantId: t.tenantId, id }, include: { prescriptions: { include: { items: true } } } });
        if (!e) throw NotFound('Encounter');
        if (e.status !== 'DRAFT') throw Conflict('RECORD_LOCKED', 'Already finalized');
        const now = new Date();
        for (const rx of e.prescriptions) {
          if (rx.items.length) await tx.prescription.update({ where: { id: rx.id }, data: { status: 'FINAL', issuedAt: now } });
          else await tx.prescription.delete({ where: { id: rx.id } });
        }
        if (e.supersedesId) {
          await tx.encounter.update({ where: { id: e.supersedesId }, data: { status: 'AMENDED' } });
        }
        const done = await tx.encounter.update({ where: { id }, data: { status: 'FINALIZED', finalizedAt: now, finalizedByUserId: p.kind === 'staff' ? p.userId : null }, include: encounterInclude });
        await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.encounter_finalize', entityType: 'Encounter', entityId: id, metadata: { amends: e.supersedesId } });
        return done;
      }),
    );
  }

  /** Correction of a finalized visit: a new draft copy that, once finalized, supersedes the original. */
  @Staff(P.CLINICAL_WRITE)
  @Post('encounters/:id/amend')
  @ApiZodBody(Amend)
  amend(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Amend) b: z.infer<typeof Amend>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const e = await tx.encounter.findFirst({ where: { tenantId: t.tenantId, id }, include: { diagnoses: true, prescriptions: { include: { items: true } }, labOrders: true } });
      if (!e) throw NotFound('Encounter');
      if (e.status !== 'FINALIZED') throw Conflict('INVALID_STATE', 'Only the current finalized version can be amended');
      const pending = await tx.encounter.findFirst({ where: { tenantId: t.tenantId, supersedesId: id, status: 'DRAFT' } });
      if (pending) return pending;
      const { id: _old, createdAt: _c, updatedAt: _u, finalizedAt: _f, finalizedByUserId: _fb, status: _s, diagnoses, prescriptions, labOrders, ...copy } = e;
      const next = await tx.encounter.create({
        data: { ...copy, supersedesId: id, amendmentReason: b.reason, createdByUserId: p.kind === 'staff' ? p.userId : '', status: 'DRAFT' },
      });
      if (diagnoses.length) await tx.diagnosis.createMany({ data: diagnoses.map(({ id: _i, encounterId: _e, ...d }) => ({ ...d, encounterId: next.id })) });
      for (const rx of prescriptions) {
        const nrx = await tx.prescription.create({ data: { tenantId: t.tenantId, encounterId: next.id, patientId: e.patientId, notes: rx.notes } });
        if (rx.items.length) await tx.prescriptionItem.createMany({ data: rx.items.map(({ id: _i, prescriptionId: _p, ...it }) => ({ ...it, prescriptionId: nrx.id })) });
      }
      for (const lo of labOrders) await tx.labOrder.create({ data: { tenantId: t.tenantId, encounterId: next.id, patientId: e.patientId, tests: lo.tests, notes: lo.notes } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.encounter_amend', entityType: 'Encounter', entityId: next.id, metadata: { supersedes: id } });
      return next;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('patients/:id/lab-results')
  @ApiZodBody(LabResultIn)
  addLab(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(LabResultIn) b: z.infer<typeof LabResultIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      if (!(await tx.patient.findFirst({ where: { tenantId: t.tenantId, id } }))) throw NotFound('Patient');
      const r = await tx.labResult.create({ data: { tenantId: t.tenantId, patientId: id, ...b, takenAt: new Date(b.takenAt), recordedByUserId: p.kind === 'staff' ? p.userId : '' } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.lab_result_add', entityType: 'LabResult', entityId: r.id });
      return r;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('patients/:id/ultrasounds')
  @ApiZodBody(UltrasoundIn)
  addUltrasound(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(UltrasoundIn) b: z.infer<typeof UltrasoundIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      if (!(await tx.patient.findFirst({ where: { tenantId: t.tenantId, id } }))) throw NotFound('Patient');
      const r = await tx.ultrasoundRecord.create({ data: { tenantId: t.tenantId, patientId: id, ...b, performedAt: new Date(b.performedAt), recordedByUserId: p.kind === 'staff' ? p.userId : '' } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.ultrasound_add', entityType: 'UltrasoundRecord', entityId: r.id });
      return r;
    });
  }

  /** Releasing a result to the patient app is an explicit, audited clinician decision. */
  @Staff(P.CLINICAL_WRITE)
  @Patch('lab-results/:id/share')
  @ApiZodBody(Share)
  shareLab(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Share) b: z.infer<typeof Share>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.labResult.updateMany({ where: { tenantId: t.tenantId, id }, data: { visibleToPatient: b.visibleToPatient } });
      if (!r.count) throw NotFound('Lab result');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.lab_share', entityType: 'LabResult', entityId: id, metadata: b });
      return { ok: true };
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Patch('ultrasounds/:id/share')
  @ApiZodBody(Share)
  shareUltrasound(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Share) b: z.infer<typeof Share>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.ultrasoundRecord.updateMany({ where: { tenantId: t.tenantId, id }, data: { visibleToPatient: b.visibleToPatient } });
      if (!r.count) throw NotFound('Ultrasound');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'clinical.ultrasound_share', entityType: 'UltrasoundRecord', entityId: id, metadata: b });
      return { ok: true };
    });
  }
}
