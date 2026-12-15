import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ZBody, zDate, zUuid } from '../common/zod';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Conflict, NotFound } from '../common/errors';
import { dateOnly } from '../common/time';
import { requireModule, userIdOf } from './modules';

const txt = (max = 4000) => z.string().trim().max(max).nullable().optional();
const STATUSES = ['PLANNED', 'STIMULATION', 'TRIGGERED', 'RETRIEVED', 'FERTILIZATION', 'TRANSFERRED', 'FREEZE_ALL', 'PREGNANCY_TEST', 'COMPLETED', 'CANCELLED'] as const;

const CycleIn = z.object({
  treatmentType: z.enum(['ICSI', 'IVF', 'FET', 'IUI']), startDate: zDate.nullable().optional(),
  partnerName: txt(120), partnerConsentOnFile: z.boolean().default(false),
});
const CyclePatch = z.object({
  status: z.enum(STATUSES).optional(), startDate: zDate.nullable().optional(), partnerName: txt(120), partnerConsentOnFile: z.boolean().optional(),
  protocolName: txt(200), protocolNotes: txt(),
  approveProtocol: z.literal(true).optional(),
  triggerAt: z.string().datetime({ offset: true }).nullable().optional(), triggerDrug: txt(120), triggerDose: txt(120),
  betaHcgDate: zDate.nullable().optional(), betaHcgValue: txt(60), outcome: txt(500), visibleToPatient: z.boolean().optional(),
});
const MedIn = z.object({
  drugName: z.string().trim().min(1).max(200), dose: z.string().trim().min(1).max(120), route: txt(60), timeOfDay: txt(60),
  startDate: zDate, endDate: zDate.nullable().optional(), instructions: txt(500),
});
const MedPatch = z.object({ active: z.boolean() });
const nums = z.array(z.number().min(0).max(50)).max(40);
const ScanIn = z.object({
  scanDate: zDate, cycleDay: z.number().int().min(1).max(60).nullable().optional(), endometriumMm: z.number().min(0).max(30).nullable().optional(),
  rightFollicles: nums.default([]), leftFollicles: nums.default([]), e2: txt(40), lh: txt(40), p4: txt(40), notes: txt(),
});
const Witnessed = { witnessedByUserId: zUuid };
const RetrievalIn = z.object({
  retrievedAt: z.string().datetime({ offset: true }), oocytesTotal: z.number().int().min(0).max(100),
  mii: z.number().int().min(0).max(100).nullable().optional(), mi: z.number().int().min(0).max(100).nullable().optional(), gv: z.number().int().min(0).max(100).nullable().optional(),
  notes: txt(), ...Witnessed,
});
const EmbryoIn = z.object({ label: z.string().trim().min(1).max(20), fertilizationMethod: z.enum(['IVF', 'ICSI']).nullable().optional(), day: z.number().int().min(0).max(7).nullable().optional(), grade: txt(40), notes: txt(500) });
const EmbryoPatch = z.object({ day: z.number().int().min(0).max(7).nullable().optional(), grade: txt(40), status: z.enum(['DEVELOPING', 'ARRESTED', 'DISCARDED']).optional(), notes: txt(500) });
const TransferIn = z.object({ transferAt: z.string().datetime({ offset: true }), embryoIds: z.array(zUuid).min(1).max(4), notes: txt(), ...Witnessed });
const CryoIn = z.object({
  embryoId: zUuid.nullable().optional(), specimen: z.enum(['EMBRYO', 'OOCYTE', 'SPERM']), frozenAt: z.string().datetime({ offset: true }),
  tank: z.string().trim().min(1).max(40), canister: txt(40), straw: z.string().trim().min(1).max(60), position: txt(40), notes: txt(), ...Witnessed,
});

const cycleInclude = {
  medications: { orderBy: { startDate: 'asc' as const } },
  scans: { orderBy: { scanDate: 'asc' as const } },
  retrieval: true,
  embryos: { orderBy: { label: 'asc' as const } },
  transfers: { orderBy: { transferAt: 'asc' as const } },
  cryo: { orderBy: { frozenAt: 'asc' as const } },
};

/**
 * IVF treatment records. Doses, protocols and decisions are entered and approved by clinicians —
 * the system never calculates or changes them. Embryology steps require an independent witness
 * (a second active staff member) and are audited. Advanced lab workflows (barcode witnessing,
 * full chain of custody) require specialist validation before clinical use.
 */
@ApiTags('ivf')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('ivf')
export class IvfController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async cycle(tx: Tx, tenantId: string, id: string) {
    await requireModule(tx, tenantId, 'ivf');
    const c = await tx.ivfCycle.findFirst({ where: { tenantId, id } });
    if (!c) throw NotFound('Cycle');
    return c;
  }

  /** Witness must be another active staff member of this clinic who can read clinical records. */
  private async checkWitness(tx: Tx, t: TenantContext, performer: string, witness: string) {
    if (witness === performer) throw new AppError('WITNESS_REQUIRED', 'The witness must be a different person');
    const m = await tx.tenantMembership.findFirst({ where: { tenantId: t.tenantId, userId: witness, isActive: true }, include: { role: true } });
    if (!m || !m.role.permissions.includes(P.CLINICAL_READ)) throw new AppError('WITNESS_INVALID', 'The witness must be active clinical staff of this clinic');
  }

  @Staff(P.CLINICAL_READ)
  @Get('witnesses')
  witnesses(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const ms = await tx.tenantMembership.findMany({ where: { tenantId: t.tenantId, isActive: true }, include: { role: true, user: { select: { id: true, fullName: true } } } });
      return ms.filter((m) => m.role.permissions.includes(P.CLINICAL_READ)).map((m) => ({ userId: m.user.id, fullName: m.user.fullName, role: { ar: m.role.nameAr, en: m.role.nameEn } }));
    });
  }

  @Staff(P.CLINICAL_READ)
  @Get('patients/:id/cycles')
  list(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'ivf');
      return tx.ivfCycle.findMany({ where: { tenantId: t.tenantId, patientId: id }, include: cycleInclude, orderBy: { cycleNumber: 'desc' } });
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('patients/:id/cycles')
  @ApiZodBody(CycleIn)
  create(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(CycleIn) b: z.infer<typeof CycleIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await requireModule(tx, t.tenantId, 'ivf');
      if (!(await tx.patient.findFirst({ where: { tenantId: t.tenantId, id } }))) throw NotFound('Patient');
      const last = await tx.ivfCycle.findFirst({ where: { tenantId: t.tenantId, patientId: id }, orderBy: { cycleNumber: 'desc' }, select: { cycleNumber: true } });
      const c = await tx.ivfCycle.create({
        data: { tenantId: t.tenantId, patientId: id, cycleNumber: (last?.cycleNumber ?? 0) + 1, ...b, startDate: b.startDate ? dateOnly(b.startDate) : null, createdByUserId: userIdOf(p) },
        include: cycleInclude,
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.cycle_create', entityType: 'IvfCycle', entityId: c.id });
      return c;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Patch('cycles/:id')
  @ApiZodBody(CyclePatch)
  update(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(CyclePatch) b: z.infer<typeof CyclePatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const c = await this.cycle(tx, t.tenantId, id);
      if (c.status === 'COMPLETED' || c.status === 'CANCELLED') throw Conflict('INVALID_STATE', 'This cycle is closed');
      const { approveProtocol, startDate, triggerAt, betaHcgDate, ...rest } = b;
      const protocolChanged = rest.protocolName !== undefined || rest.protocolNotes !== undefined;
      if (b.status === 'STIMULATION' && !c.protocolApprovedAt && !approveProtocol) throw new AppError('PROTOCOL_NOT_APPROVED', 'A clinician must approve the protocol before stimulation starts');
      if (b.status && b.status !== 'PLANNED' && b.status !== 'CANCELLED' && !c.partnerConsentOnFile && b.partnerConsentOnFile !== true && c.treatmentType !== 'FET')
        throw new AppError('CONSENT_REQUIRED', 'Record that the required consents are on file before starting treatment');
      const u = await tx.ivfCycle.update({
        where: { id },
        data: {
          ...rest,
          ...(startDate !== undefined ? { startDate: startDate ? dateOnly(startDate) : null } : {}),
          ...(triggerAt !== undefined ? { triggerAt: triggerAt ? new Date(triggerAt) : null } : {}),
          ...(betaHcgDate !== undefined ? { betaHcgDate: betaHcgDate ? dateOnly(betaHcgDate) : null } : {}),
          // Editing the protocol withdraws a previous approval; approving stamps the clinician.
          ...(approveProtocol ? { protocolApprovedBy: userIdOf(p), protocolApprovedAt: new Date() } : protocolChanged ? { protocolApprovedBy: null, protocolApprovedAt: null } : {}),
        },
        include: cycleInclude,
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: approveProtocol ? 'ivf.protocol_approve' : 'ivf.cycle_update', entityType: 'IvfCycle', entityId: id, metadata: { fields: Object.keys(b), status: b.status } });
      return u;
    });
  }

  /** Medication schedule: entered by — and therefore approved by — a clinician with clinical.write. */
  @Staff(P.CLINICAL_WRITE)
  @Post('cycles/:id/medications')
  @ApiZodBody(MedIn)
  addMed(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(MedIn) b: z.infer<typeof MedIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.cycle(tx, t.tenantId, id);
      const m = await tx.ivfMedication.create({
        data: { tenantId: t.tenantId, cycleId: id, ...b, startDate: dateOnly(b.startDate), endDate: b.endDate ? dateOnly(b.endDate) : null, approvedByUserId: userIdOf(p) },
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.medication_add', entityType: 'IvfCycle', entityId: id });
      return m;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Patch('medications/:medId')
  @ApiZodBody(MedPatch)
  stopMed(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('medId', ParseUUIDPipe) medId: string, @ZBody(MedPatch) b: z.infer<typeof MedPatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.ivfMedication.updateMany({ where: { tenantId: t.tenantId, id: medId }, data: { active: b.active } });
      if (!r.count) throw NotFound('Medication');
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.medication_update', entityType: 'IvfMedication', entityId: medId, metadata: b });
      return { ok: true };
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('cycles/:id/scans')
  @ApiZodBody(ScanIn)
  addScan(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(ScanIn) b: z.infer<typeof ScanIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.cycle(tx, t.tenantId, id);
      const s = await tx.follicleScan.create({ data: { tenantId: t.tenantId, cycleId: id, ...b, scanDate: dateOnly(b.scanDate), recordedByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.scan_add', entityType: 'IvfCycle', entityId: id });
      return s;
    });
  }

  @Staff(P.IVF_LAB_WRITE)
  @Post('cycles/:id/retrieval')
  @ApiZodBody(RetrievalIn)
  retrieval(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(RetrievalIn) b: z.infer<typeof RetrievalIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.cycle(tx, t.tenantId, id);
      await this.checkWitness(tx, t, userIdOf(p), b.witnessedByUserId);
      if ((b.mii ?? 0) + (b.mi ?? 0) + (b.gv ?? 0) > b.oocytesTotal) throw new AppError('COUNTS_INVALID', 'Maturity counts exceed the total');
      if (await tx.eggRetrieval.findFirst({ where: { tenantId: t.tenantId, cycleId: id } })) throw Conflict('ALREADY_RECORDED', 'Retrieval already recorded for this cycle');
      const r = await tx.eggRetrieval.create({ data: { tenantId: t.tenantId, cycleId: id, ...b, retrievedAt: new Date(b.retrievedAt), performedByUserId: userIdOf(p) } });
      await tx.ivfCycle.update({ where: { id }, data: { status: 'RETRIEVED' } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.retrieval', entityType: 'IvfCycle', entityId: id, metadata: { witness: b.witnessedByUserId } });
      return r;
    });
  }

  @Staff(P.IVF_LAB_WRITE)
  @Post('cycles/:id/embryos')
  @ApiZodBody(EmbryoIn)
  addEmbryo(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(EmbryoIn) b: z.infer<typeof EmbryoIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.cycle(tx, t.tenantId, id);
      if (await tx.embryo.findFirst({ where: { tenantId: t.tenantId, cycleId: id, label: b.label } })) throw Conflict('LABEL_TAKEN', 'An embryo with this label already exists in the cycle');
      const e = await tx.embryo.create({ data: { tenantId: t.tenantId, cycleId: id, ...b, updatedByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.embryo_add', entityType: 'Embryo', entityId: e.id });
      return e;
    });
  }

  @Staff(P.IVF_LAB_WRITE)
  @Patch('embryos/:embryoId')
  @ApiZodBody(EmbryoPatch)
  updateEmbryo(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('embryoId', ParseUUIDPipe) embryoId: string, @ZBody(EmbryoPatch) b: z.infer<typeof EmbryoPatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const e = await tx.embryo.findFirst({ where: { tenantId: t.tenantId, id: embryoId } });
      if (!e) throw NotFound('Embryo');
      if (['TRANSFERRED', 'FROZEN'].includes(e.status)) throw Conflict('INVALID_STATE', `Embryo is ${e.status}`);
      const u = await tx.embryo.update({ where: { id: embryoId }, data: { ...b, updatedByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.embryo_update', entityType: 'Embryo', entityId: embryoId, metadata: { status: b.status, grade: b.grade } });
      return u;
    });
  }

  /** Transfer: performed by a clinician, independently witnessed; embryos must be available in this cycle. */
  @Staff(P.CLINICAL_WRITE)
  @Post('cycles/:id/transfers')
  @ApiZodBody(TransferIn)
  transfer(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(TransferIn) b: z.infer<typeof TransferIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const c = await this.cycle(tx, t.tenantId, id);
      await this.checkWitness(tx, t, userIdOf(p), b.witnessedByUserId);
      // Fresh transfers use this cycle's embryos; frozen-embryo transfers may use the same patient's earlier cycles.
      const embryos = await tx.embryo.findMany({ where: { tenantId: t.tenantId, id: { in: b.embryoIds }, cycle: { patientId: c.patientId } } });
      if (embryos.length !== new Set(b.embryoIds).size) throw new AppError('EMBRYO_MISMATCH', "All embryos must belong to this patient's cycles");
      const unavailable = embryos.filter((e) => !['DEVELOPING', 'FROZEN'].includes(e.status));
      if (unavailable.length) throw Conflict('EMBRYO_UNAVAILABLE', `Not available: ${unavailable.map((e) => e.label).join(', ')}`);
      const tr = await tx.embryoTransfer.create({ data: { tenantId: t.tenantId, cycleId: id, transferAt: new Date(b.transferAt), embryoIds: b.embryoIds, notes: b.notes, witnessedByUserId: b.witnessedByUserId, performedByUserId: userIdOf(p) } });
      await tx.embryo.updateMany({ where: { tenantId: t.tenantId, id: { in: b.embryoIds } }, data: { status: 'TRANSFERRED', updatedByUserId: userIdOf(p) } });
      await tx.ivfCycle.update({ where: { id }, data: { status: 'TRANSFERRED' } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.transfer', entityType: 'IvfCycle', entityId: id, metadata: { embryos: b.embryoIds.length, witness: b.witnessedByUserId } });
      return tr;
    });
  }

  @Staff(P.IVF_LAB_WRITE)
  @Post('cycles/:id/cryo')
  @ApiZodBody(CryoIn)
  cryo(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(CryoIn) b: z.infer<typeof CryoIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.cycle(tx, t.tenantId, id);
      await this.checkWitness(tx, t, userIdOf(p), b.witnessedByUserId);
      if (b.embryoId) {
        const e = await tx.embryo.findFirst({ where: { tenantId: t.tenantId, cycleId: id, id: b.embryoId } });
        if (!e) throw NotFound('Embryo');
        if (e.status !== 'DEVELOPING') throw Conflict('EMBRYO_UNAVAILABLE', `Embryo is ${e.status}`);
        await tx.embryo.update({ where: { id: e.id }, data: { status: 'FROZEN', updatedByUserId: userIdOf(p) } });
      }
      const r = await tx.cryoRecord.create({ data: { tenantId: t.tenantId, cycleId: id, ...b, frozenAt: new Date(b.frozenAt), performedByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.cryo', entityType: 'IvfCycle', entityId: id, metadata: { specimen: b.specimen, tank: b.tank, witness: b.witnessedByUserId } });
      return r;
    });
  }

  @Staff(P.CLINICAL_WRITE)
  @Post('cycles/:id/close')
  @HttpCode(200)
  @ApiZodBody(z.object({ status: z.enum(['COMPLETED', 'CANCELLED']), outcome: z.string().trim().min(2).max(500) }))
  close(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(z.object({ status: z.enum(['COMPLETED', 'CANCELLED']), outcome: z.string().trim().min(2).max(500) })) b: { status: 'COMPLETED' | 'CANCELLED'; outcome: string }) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.cycle(tx, t.tenantId, id);
      await tx.ivfCycle.update({ where: { id }, data: { status: b.status, outcome: b.outcome } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'ivf.cycle_close', entityType: 'IvfCycle', entityId: id, metadata: { status: b.status } });
      return { ok: true };
    });
  }
}
