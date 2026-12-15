import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { DateTime } from 'luxon';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zPhone, zUuid } from '../common/zod';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotFound } from '../common/errors';
import { dateOnly } from '../common/time';
import { Prisma } from '../generated/prisma/client';
import type { LeadStage } from '../generated/prisma/client';
import { userIdOf } from '../specialty/modules';

const STAGES = ['NEW', 'CONTACTED', 'INTERESTED', 'APPOINTMENT_BOOKED', 'CONFIRMED', 'ATTENDED', 'NO_SHOW', 'CLOSED'] as const;
const SOURCES = ['FACEBOOK', 'INSTAGRAM', 'GOOGLE', 'TIKTOK', 'WHATSAPP', 'WEBSITE', 'REFERRAL', 'WALK_IN', 'OTHER'] as const;
const BOOKED: LeadStage[] = ['APPOINTMENT_BOOKED', 'CONFIRMED', 'ATTENDED', 'NO_SHOW'];

const LeadIn = z.object({ fullName: z.string().trim().min(2).max(120), phone: zPhone, source: z.enum(SOURCES), campaignId: zUuid.nullable().optional(), assignedToUserId: zUuid.nullable().optional() });
const LeadPatch = z.object({ stage: z.enum(STAGES).optional(), campaignId: zUuid.nullable().optional(), assignedToUserId: zUuid.nullable().optional(), closedReason: z.string().max(300).nullable().optional() });
const ActivityIn = z.object({ type: z.enum(['CALL', 'WHATSAPP', 'NOTE']), note: z.string().trim().max(1000).optional() });
const LinkIn = z.object({ appointmentReference: z.string().trim().min(4).max(20) });
const TaskIn = z.object({ title: z.string().trim().min(1).max(200), dueAt: z.string().datetime({ offset: true }), leadId: zUuid.optional(), assignedToUserId: zUuid.optional() });
const TaskPatch = z.object({ done: z.boolean() });
const CampaignIn = z.object({ name: z.string().trim().min(1).max(120), source: z.enum(SOURCES), startDate: zDate.nullable().optional(), endDate: zDate.nullable().optional(), spendEgp: z.number().min(0).max(100_000_000).default(0) });
const LeadQuery = z.object({ stage: z.enum(STAGES).optional(), q: z.string().max(60).optional(), mine: z.enum(['1']).optional() });
const RangeQuery = z.object({ from: zDate, to: zDate });

/** Lead stage follows the linked appointment automatically (booked → confirmed → attended / no-show). */
function derivedStage(stage: LeadStage, apptStatus?: string | null): LeadStage {
  if (!apptStatus || !['APPOINTMENT_BOOKED', 'CONFIRMED'].includes(stage)) return stage;
  if (['CHECKED_IN', 'COMPLETED'].includes(apptStatus)) return 'ATTENDED';
  if (apptStatus === 'NO_SHOW') return 'NO_SHOW';
  if (apptStatus === 'CONFIRMED') return 'CONFIRMED';
  return stage;
}

/**
 * CRM. Holds contact and marketing data only and returns no clinical data — the link to a
 * patient is used solely to follow appointment attendance and attribute payment totals.
 * Nothing here is ever sent to advertising platforms.
 */
@ApiTags('crm')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('crm')
export class CrmController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async sync(tx: Tx, tenantId: string) {
    const leads = await tx.lead.findMany({ where: { tenantId, appointmentId: { not: null }, stage: { in: ['APPOINTMENT_BOOKED', 'CONFIRMED'] } }, select: { id: true, stage: true, appointmentId: true } });
    if (!leads.length) return;
    const appts = await tx.appointment.findMany({ where: { tenantId, id: { in: leads.map((l) => l.appointmentId!) } }, select: { id: true, status: true } });
    for (const l of leads) {
      const next = derivedStage(l.stage, appts.find((a) => a.id === l.appointmentId)?.status);
      if (next !== l.stage) await tx.lead.update({ where: { id: l.id }, data: { stage: next } });
    }
  }

  @Staff(P.CRM_MANAGE)
  @Get('leads')
  @ApiZodQuery(LeadQuery)
  leads(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZQuery(LeadQuery) q: z.infer<typeof LeadQuery>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.sync(tx, t.tenantId);
      return tx.lead.findMany({
        where: {
          tenantId: t.tenantId, ...(q.stage ? { stage: q.stage } : {}), ...(q.mine ? { assignedToUserId: userIdOf(p) } : {}),
          ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q.replace(/\D/g, '').replace(/^0/, '') } }] } : {}),
        },
        include: { campaign: { select: { id: true, name: true } }, tasks: { where: { doneAt: null }, orderBy: { dueAt: 'asc' }, take: 1 } },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      });
    });
  }

  @Staff(P.CRM_MANAGE)
  @Post('leads')
  @ApiZodBody(LeadIn)
  createLead(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(LeadIn) b: z.infer<typeof LeadIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const l = await tx.lead.create({ data: { tenantId: t.tenantId, ...b, assignedToUserId: b.assignedToUserId ?? userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'crm.lead_create', entityType: 'Lead', entityId: l.id, metadata: { source: b.source } });
      return l;
    });
  }

  @Staff(P.CRM_MANAGE)
  @Get('leads/:id')
  lead(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const l = await tx.lead.findFirst({ where: { tenantId: t.tenantId, id }, include: { activities: { orderBy: { createdAt: 'desc' } }, tasks: { orderBy: { dueAt: 'asc' } }, campaign: true } });
      if (!l) throw NotFound('Lead');
      return l;
    });
  }

  @Staff(P.CRM_MANAGE)
  @Patch('leads/:id')
  @ApiZodBody(LeadPatch)
  updateLead(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(LeadPatch) b: z.infer<typeof LeadPatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const l = await tx.lead.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!l) throw NotFound('Lead');
      const u = await tx.lead.update({ where: { id }, data: b });
      if (b.stage && b.stage !== l.stage) await tx.leadActivity.create({ data: { tenantId: t.tenantId, leadId: id, type: 'STAGE', note: `${l.stage} → ${b.stage}`, createdByUserId: userIdOf(p) } });
      return u;
    });
  }

  @Staff(P.CRM_MANAGE)
  @Post('leads/:id/activities')
  @ApiZodBody(ActivityIn)
  activity(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(ActivityIn) b: z.infer<typeof ActivityIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const l = await tx.lead.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!l) throw NotFound('Lead');
      const a = await tx.leadActivity.create({ data: { tenantId: t.tenantId, leadId: id, type: b.type, note: b.note, createdByUserId: userIdOf(p) } });
      if (l.stage === 'NEW') await tx.lead.update({ where: { id }, data: { stage: 'CONTACTED' } });
      return a;
    });
  }

  /** Connects a lead to the booking made for it (by booking reference). Returns no clinical data. */
  @Staff(P.CRM_MANAGE)
  @Post('leads/:id/link')
  @HttpCode(200)
  @ApiZodBody(LinkIn)
  link(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(LinkIn) b: z.infer<typeof LinkIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const l = await tx.lead.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!l) throw NotFound('Lead');
      const a = await tx.appointment.findFirst({ where: { tenantId: t.tenantId, reference: b.appointmentReference.toUpperCase() }, select: { id: true, patientId: true, status: true } });
      if (!a) throw NotFound('Booking reference');
      const stage = derivedStage('APPOINTMENT_BOOKED', a.status);
      await tx.lead.update({ where: { id }, data: { appointmentId: a.id, patientId: a.patientId, stage } });
      await tx.leadActivity.create({ data: { tenantId: t.tenantId, leadId: id, type: 'STAGE', note: `${l.stage} → ${stage} (${b.appointmentReference.toUpperCase()})`, createdByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'crm.lead_link', entityType: 'Lead', entityId: id });
      return { stage };
    });
  }

  @Staff(P.CRM_MANAGE)
  @Get('tasks')
  @ApiZodQuery(z.object({ mine: z.enum(['1']).optional() }))
  tasks(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZQuery(z.object({ mine: z.enum(['1']).optional() })) q: { mine?: '1' }) {
    return this.db.withTenant(t.tenantId, (tx) =>
      tx.followUpTask.findMany({
        where: { tenantId: t.tenantId, doneAt: null, ...(q.mine ? { assignedToUserId: userIdOf(p) } : {}) },
        include: { lead: { select: { id: true, fullName: true, phone: true, stage: true } } },
        orderBy: { dueAt: 'asc' },
        take: 300,
      }),
    );
  }

  @Staff(P.CRM_MANAGE)
  @Post('tasks')
  @ApiZodBody(TaskIn)
  addTask(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(TaskIn) b: z.infer<typeof TaskIn>) {
    return this.db.withTenant(t.tenantId, (tx) => tx.followUpTask.create({ data: { tenantId: t.tenantId, title: b.title, dueAt: new Date(b.dueAt), leadId: b.leadId, assignedToUserId: b.assignedToUserId ?? userIdOf(p), createdByUserId: userIdOf(p) } }));
  }

  @Staff(P.CRM_MANAGE)
  @Patch('tasks/:id')
  @ApiZodBody(TaskPatch)
  doneTask(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string, @ZBody(TaskPatch) b: z.infer<typeof TaskPatch>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.followUpTask.updateMany({ where: { tenantId: t.tenantId, id }, data: { doneAt: b.done ? new Date() : null } });
      if (!r.count) throw NotFound('Task');
      return { ok: true };
    });
  }

  @Staff(P.CRM_MANAGE)
  @Delete('tasks/:id')
  @HttpCode(204)
  async deleteTask(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.db.withTenant(t.tenantId, (tx) => tx.followUpTask.deleteMany({ where: { tenantId: t.tenantId, id } }));
  }

  @Staff(P.CRM_MANAGE)
  @Get('campaigns')
  campaigns(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, (tx) => tx.campaign.findMany({ where: { tenantId: t.tenantId }, orderBy: { createdAt: 'desc' } }));
  }

  @Staff(P.CRM_MANAGE)
  @Post('campaigns')
  @ApiZodBody(CampaignIn)
  addCampaign(@CurrentTenant() t: TenantContext, @ZBody(CampaignIn) b: z.infer<typeof CampaignIn>) {
    return this.db.withTenant(t.tenantId, (tx) =>
      tx.campaign.create({ data: { tenantId: t.tenantId, name: b.name, source: b.source, spendEgp: new Prisma.Decimal(b.spendEgp), startDate: b.startDate ? dateOnly(b.startDate) : null, endDate: b.endDate ? dateOnly(b.endDate) : null } }),
    );
  }

  @Staff(P.CRM_MANAGE)
  @Patch('campaigns/:id')
  @ApiZodBody(CampaignIn.partial())
  updateCampaign(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string, @ZBody(CampaignIn.partial()) b: Partial<z.infer<typeof CampaignIn>>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const r = await tx.campaign.updateMany({
        where: { tenantId: t.tenantId, id },
        data: { ...b, ...(b.spendEgp !== undefined ? { spendEgp: new Prisma.Decimal(b.spendEgp) } : {}), ...(b.startDate !== undefined ? { startDate: b.startDate ? dateOnly(b.startDate) : null } : {}), ...(b.endDate !== undefined ? { endDate: b.endDate ? dateOnly(b.endDate) : null } : {}) },
      });
      if (!r.count) throw NotFound('Campaign');
      return { ok: true };
    });
  }

  /** Conversion, cost per booking / attended visit, and revenue attributed from payment totals only. */
  @Staff(P.CRM_MANAGE)
  @Get('reports')
  @ApiZodQuery(RangeQuery)
  reports(@CurrentTenant() t: TenantContext, @ZQuery(RangeQuery) q: z.infer<typeof RangeQuery>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      await this.sync(tx, t.tenantId);
      const tz = (await tx.tenant.findUniqueOrThrow({ where: { id: t.tenantId }, select: { timezone: true } })).timezone;
      const range = { gte: DateTime.fromISO(q.from, { zone: tz }).startOf('day').toJSDate(), lte: DateTime.fromISO(q.to, { zone: tz }).endOf('day').toJSDate() };
      const [leads, campaigns] = await Promise.all([
        tx.lead.findMany({ where: { tenantId: t.tenantId, createdAt: range }, select: { stage: true, source: true, campaignId: true, patientId: true, createdAt: true } }),
        tx.campaign.findMany({ where: { tenantId: t.tenantId } }),
      ]);
      const patientIds = [...new Set(leads.map((l) => l.patientId).filter(Boolean))] as string[];
      const payments = patientIds.length
        ? await tx.payment.findMany({ where: { tenantId: t.tenantId, invoice: { patientId: { in: patientIds } } }, select: { amount: true, receivedAt: true, invoice: { select: { patientId: true } }, refunds: { select: { amount: true } } } })
        : [];
      const revenueFor = (ls: typeof leads) => ls.reduce((s, l) => {
        if (!l.patientId) return s;
        return s + payments.filter((p) => p.invoice.patientId === l.patientId && p.receivedAt >= l.createdAt).reduce((a, p) => a + Number(p.amount) - p.refunds.reduce((r, x) => r + Number(x.amount), 0), 0);
      }, 0);
      const stats = (ls: typeof leads, spend = 0) => {
        const booked = ls.filter((l) => BOOKED.includes(l.stage)).length;
        const attended = ls.filter((l) => l.stage === 'ATTENDED').length;
        return {
          leads: ls.length, booked, attended,
          bookingRate: ls.length ? booked / ls.length : 0, attendanceRate: booked ? attended / booked : 0,
          spend, costPerBooking: booked && spend ? spend / booked : null, costPerAttended: attended && spend ? spend / attended : null,
          revenue: Math.round(revenueFor(ls) * 100) / 100,
        };
      };
      return {
        overall: stats(leads, campaigns.reduce((s, c) => s + Number(c.spendEgp), 0)),
        byStage: Object.fromEntries(STAGES.map((s) => [s, leads.filter((l) => l.stage === s).length])),
        bySource: SOURCES.map((src) => ({ source: src, ...stats(leads.filter((l) => l.source === src)) })).filter((x) => x.leads > 0),
        byCampaign: campaigns.map((c) => ({ id: c.id, name: c.name, source: c.source, ...stats(leads.filter((l) => l.campaignId === c.id), Number(c.spendEgp)) })),
      };
    });
  }

  /** Patient feedback — anonymised for marketing staff (no names, no visit details). */
  @Staff(P.CRM_MANAGE)
  @Get('feedback')
  feedback(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const rows = await tx.patientFeedback.findMany({ where: { tenantId: t.tenantId }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, rating: true, comment: true, createdAt: true } });
      const avg = rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : null;
      return { average: avg, count: rows.length, items: rows };
    });
  }
}
