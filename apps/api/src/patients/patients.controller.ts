import { Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { randomInt } from 'node:crypto';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zPhone } from '../common/zod';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { isUniqueViolation, NotFound } from '../common/errors';
import { dateOnly } from '../common/time';

const Marital = {
  maritalStatus: z.enum(['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED']).nullable().optional(),
  husbandName: z.string().trim().max(120).nullable().optional(),
  marriageDate: zDate.nullable().optional(),
};
const Register = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: zPhone,
  dateOfBirth: zDate.optional(),
  emergencyContact: z.string().max(200).optional(),
  ...Marital,
});
const Update = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: zPhone.optional(),
  dateOfBirth: zDate.nullable().optional(),
  emergencyContact: z.string().max(200).nullable().optional(),
  ...Marital,
});

/** Husband's name and marriage date only apply to married (or previously married) patients. */
function maritalData(b: { maritalStatus?: string | null; husbandName?: string | null; marriageDate?: string | null }) {
  if (b.maritalStatus === undefined && b.husbandName === undefined && b.marriageDate === undefined) return {};
  const keep = b.maritalStatus !== 'SINGLE';
  return {
    ...(b.maritalStatus !== undefined ? { maritalStatus: b.maritalStatus as any } : {}),
    ...(b.husbandName !== undefined || !keep ? { husbandName: keep ? b.husbandName || null : null } : {}),
    ...(b.marriageDate !== undefined || !keep ? { marriageDate: keep && b.marriageDate ? dateOnly(b.marriageDate) : null } : {}),
  };
}
const Search = z.object({ q: z.string().trim().min(1).max(60).optional() });

/** Demographic fields only — this module never returns clinical data. */
const DEMOGRAPHICS = { id: true, mrn: true, fullName: true, phone: true, dateOfBirth: true, emergencyContact: true, maritalStatus: true, husbandName: true, marriageDate: true, createdAt: true } as const;

export async function createPatient(tx: Tx, tenantId: string, d: { fullName: string; phone: string; dateOfBirth?: string; emergencyContact?: string; patientAccountId?: string; maritalStatus?: string | null; husbandName?: string | null; marriageDate?: string | null }) {
  for (let i = 0; ; i++) {
    const mrn = `P${new Date().getFullYear().toString().slice(2)}${String(randomInt(0, 1_000_000)).padStart(6, '0')}`;
    try {
      return await tx.patient.create({
        data: {
          tenantId, mrn, fullName: d.fullName, phone: d.phone, patientAccountId: d.patientAccountId,
          dateOfBirth: d.dateOfBirth ? dateOnly(d.dateOfBirth) : undefined, emergencyContact: d.emergencyContact,
          ...maritalData(d),
        },
        select: DEMOGRAPHICS,
      });
    } catch (e) {
      if (isUniqueViolation(e) && i < 5) continue;
      throw e;
    }
  }
}

@ApiTags('patients (staff)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('patients')
export class PatientsController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @Staff(P.PATIENT_REGISTER)
  @Post()
  @ApiZodBody(Register)
  register(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(Register) b: z.infer<typeof Register>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const account = await tx.patientAccount.findUnique({ where: { phone: b.phone } });
      const linked = account ? await tx.patient.findFirst({ where: { tenantId: t.tenantId, patientAccountId: account.id } }) : null;
      const patient = await createPatient(tx, t.tenantId, { ...b, patientAccountId: account && !linked ? account.id : undefined });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'patient.register', entityType: 'Patient', entityId: patient.id });
      return patient;
    });
  }

  @Staff(P.PATIENT_DEMOGRAPHICS_READ)
  @Get()
  @ApiZodQuery(Search)
  search(@CurrentTenant() t: TenantContext, @ZQuery(Search) s: z.infer<typeof Search>) {
    const q = s.q;
    const digits = q?.replace(/\D/g, '');
    return this.db.withTenant(t.tenantId, (tx) =>
      tx.patient.findMany({
        where: {
          tenantId: t.tenantId,
          ...(q
            ? { OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { mrn: { equals: q.toUpperCase() } },
                ...(digits && digits.length >= 4 ? [{ phone: { contains: digits.replace(/^0/, '') } }] : []),
              ] }
            : {}),
        },
        select: DEMOGRAPHICS,
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    );
  }

  @Staff(P.PATIENT_DEMOGRAPHICS_READ)
  @Get(':id')
  async get(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    const p = await this.db.withTenant(t.tenantId, (tx) => tx.patient.findFirst({ where: { tenantId: t.tenantId, id }, select: DEMOGRAPHICS }));
    if (!p) throw NotFound('Patient');
    return p;
  }

  @Staff(P.PATIENT_REGISTER)
  @Patch(':id')
  @ApiZodBody(Update)
  update(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Update) b: z.infer<typeof Update>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const cur = await tx.patient.findFirst({ where: { tenantId: t.tenantId, id }, select: { id: true } });
      if (!cur) throw NotFound('Patient');
      const u = await tx.patient.update({
        where: { id },
        data: {
          ...(b.fullName !== undefined ? { fullName: b.fullName } : {}),
          ...(b.phone !== undefined ? { phone: b.phone } : {}),
          ...(b.dateOfBirth !== undefined ? { dateOfBirth: b.dateOfBirth ? dateOnly(b.dateOfBirth) : null } : {}),
          ...(b.emergencyContact !== undefined ? { emergencyContact: b.emergencyContact } : {}),
          ...maritalData(b),
        },
        select: DEMOGRAPHICS,
      });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'patient.update', entityType: 'Patient', entityId: id, metadata: { fields: Object.keys(b) } });
      return u;
    });
  }
}
