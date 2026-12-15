import { Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zUuid } from '../common/zod';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Conflict, Forbidden, NotFound } from '../common/errors';
import { dateOnly, localDate } from '../common/time';
import { Prisma } from '../generated/prisma/client';
import { DateTime } from 'luxon';
import { userIdOf } from '../specialty/modules';

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
const money = z.number().min(0).max(10_000_000).multipleOf(0.01);
const METHODS = ['CASH', 'CARD', 'ONLINE', 'TRANSFER', 'WALLET'] as const;

const InvoiceIn = z.object({
  patientId: zUuid, appointmentId: zUuid.optional(), branchId: zUuid.optional(), doctorId: zUuid.optional(),
  items: z.array(z.object({ serviceId: zUuid.optional(), description: z.string().trim().max(200).optional(), quantity: z.number().int().min(1).max(100).default(1), unitPrice: money.optional() })).min(1).max(30),
  discount: money.default(0), discountReason: z.string().trim().max(300).optional(),
});
const PaymentIn = z.object({
  method: z.enum(METHODS), amount: money.refine((v) => v > 0, 'Amount must be positive'),
  reference: z.string().trim().max(120).optional(),
  /** Client-generated UUID so retries never double-charge. */
  idempotencyKey: z.string().min(8).max(80),
});
const RefundIn = z.object({ amount: money.refine((v) => v > 0), reason: z.string().trim().min(3).max(300), method: z.enum(['CASH', 'CARD', 'ONLINE', 'TRANSFER']) });
const VoidIn = z.object({ reason: z.string().trim().min(3).max(300) });
const OpenSession = z.object({ branchId: zUuid, openingFloat: money.default(0) });
const CloseSession = z.object({ countedCash: money, notes: z.string().max(500).optional() });
const ExpenseIn = z.object({ branchId: zUuid.optional(), category: z.string().trim().min(1).max(60), description: z.string().trim().min(1).max(300), amount: money.refine((v) => v > 0), method: z.enum(METHODS), paidAt: zDate });
const ListQuery = z.object({ from: zDate.optional(), to: zDate.optional(), status: z.enum(['ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID']).optional(), patientId: zUuid.optional(), q: z.string().max(60).optional() });
const RangeQuery = z.object({ from: zDate, to: zDate, branchId: zUuid.optional() });
const SessionQuery = z.object({ branchId: zUuid.optional() });

const invoiceInclude = {
  items: true,
  payments: { include: { refunds: true }, orderBy: { receivedAt: 'asc' as const } },
  patient: { select: { id: true, fullName: true, mrn: true, phone: true } },
};

function statusFor(total: Prisma.Decimal, paid: Prisma.Decimal, refunded: Prisma.Decimal) {
  const net = paid.minus(refunded);
  if (net.gte(total) && total.gt(0)) return 'PAID' as const;
  if (net.gt(0)) return 'PARTIALLY_PAID' as const;
  return total.eq(0) ? ('PAID' as const) : ('ISSUED' as const);
}

/**
 * Billing, cashier and finance reporting. Totals are recalculated on the server; discounts and
 * refunds need finance.manage and a reason; payments are idempotent; nothing is ever deleted.
 */
@ApiTags('finance')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('finance')
export class FinanceController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async tz(tx: Tx, tenantId: string) {
    return (await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } })).timezone;
  }

  private range(tz: string, from?: string, to?: string) {
    const f = from ? DateTime.fromISO(from, { zone: tz }).startOf('day') : DateTime.now().setZone(tz).startOf('month');
    const t = to ? DateTime.fromISO(to, { zone: tz }).endOf('day') : DateTime.now().setZone(tz).endOf('day');
    return { gte: f.toJSDate(), lte: t.toJSDate() };
  }

  private async nextNumber(tx: Tx, tenantId: string, year: number) {
    const rows = await tx.$queryRaw<{ last: number }[]>`
      INSERT INTO "InvoiceCounter" ("tenantId", "year", "last") VALUES (${tenantId}::uuid, ${year}, 1)
      ON CONFLICT ("tenantId", "year") DO UPDATE SET "last" = "InvoiceCounter"."last" + 1 RETURNING "last"`;
    return `INV-${year}-${String(rows[0].last).padStart(6, '0')}`;
  }

  private async createInvoice(tx: Tx, t: TenantContext, p: Principal, b: z.infer<typeof InvoiceIn>) {
    const patient = await tx.patient.findFirst({ where: { tenantId: t.tenantId, id: b.patientId } });
    if (!patient) throw NotFound('Patient');
    const canManage = t.permissions.has(P.FINANCE_MANAGE);
    let branchId = b.branchId;
    let doctorId = b.doctorId;
    if (b.appointmentId) {
      const a = await tx.appointment.findFirst({ where: { tenantId: t.tenantId, id: b.appointmentId, patientId: b.patientId } });
      if (!a) throw NotFound('Appointment');
      const existing = await tx.invoice.findFirst({ where: { tenantId: t.tenantId, appointmentId: a.id }, include: invoiceInclude });
      if (existing) return existing; // one invoice per visit
      branchId ??= a.branchId;
      doctorId ??= a.doctorId;
    }
    branchId ??= (await tx.branch.findFirst({ where: { tenantId: t.tenantId, isActive: true }, orderBy: { createdAt: 'asc' } }))?.id;
    if (!branchId) throw NotFound('Branch');

    const lines = [];
    for (const it of b.items) {
      const svc = it.serviceId ? await tx.service.findFirst({ where: { tenantId: t.tenantId, id: it.serviceId } }) : null;
      if (it.serviceId && !svc) throw NotFound('Service');
      if (!svc && !it.description) throw new AppError('DESCRIPTION_REQUIRED', 'Free-text lines need a description');
      if (!svc && it.unitPrice === undefined) throw new AppError('PRICE_REQUIRED', 'Free-text lines need a price');
      // Price list is authoritative; overriding it is a finance-manager decision.
      if (svc && it.unitPrice !== undefined && !D(it.unitPrice).eq(svc.priceEgp) && !canManage) throw Forbidden('Changing a service price requires finance permission');
      const unit = it.unitPrice !== undefined ? D(it.unitPrice) : svc!.priceEgp;
      lines.push({ serviceId: svc?.id ?? null, description: it.description || svc!.nameAr, quantity: it.quantity, unitPrice: unit, lineTotal: unit.times(it.quantity) });
    }
    const subtotal = lines.reduce((s, l) => s.plus(l.lineTotal), D(0));
    const discount = D(b.discount);
    if (discount.gt(0)) {
      if (!canManage) throw Forbidden('Discounts require finance permission');
      if (!b.discountReason) throw new AppError('DISCOUNT_REASON_REQUIRED', 'A reason is required for discounts');
      if (discount.gt(subtotal)) throw new AppError('DISCOUNT_TOO_LARGE', 'Discount exceeds the subtotal');
    }
    const total = subtotal.minus(discount);
    const year = DateTime.now().setZone(await this.tz(tx, t.tenantId)).year;
    const created = await tx.invoice.create({
      data: {
        tenantId: t.tenantId, number: await this.nextNumber(tx, t.tenantId, year), patientId: b.patientId, appointmentId: b.appointmentId ?? null,
        branchId, doctorId: doctorId ?? null, subtotal, discount, discountReason: discount.gt(0) ? b.discountReason : null,
        discountApprovedBy: discount.gt(0) ? userIdOf(p) : null, total, status: total.eq(0) ? 'PAID' : 'ISSUED', createdByUserId: userIdOf(p),
      },
    });
    await tx.invoiceItem.createMany({ data: lines.map((l) => ({ ...l, tenantId: t.tenantId, invoiceId: created.id })) });
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: created.id }, include: invoiceInclude });
    await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.invoice_create', entityType: 'Invoice', entityId: inv.id, metadata: { number: inv.number, total: total.toFixed(2), discount: discount.toFixed(2) } });
    return inv;
  }

  @Staff(P.BILLING_COLLECT)
  @Post('invoices')
  @ApiZodBody(InvoiceIn)
  create(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(InvoiceIn) b: z.infer<typeof InvoiceIn>) {
    return this.db.withTenant(t.tenantId, (tx) => this.createInvoice(tx, t, p, b));
  }

  /** One-click invoice for a visit at the current price list (idempotent per appointment). */
  @Staff(P.BILLING_COLLECT)
  @Post('invoices/from-appointment/:appointmentId')
  fromAppointment(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('appointmentId', ParseUUIDPipe) appointmentId: string) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { tenantId: t.tenantId, id: appointmentId } });
      if (!a) throw NotFound('Appointment');
      return this.createInvoice(tx, t, p, { patientId: a.patientId, appointmentId: a.id, items: [{ serviceId: a.serviceId, quantity: 1, unitPrice: Number(a.priceEgp) }], discount: 0 });
    });
  }

  @Staff(P.BILLING_COLLECT)
  @Get('invoices')
  @ApiZodQuery(ListQuery)
  list(@CurrentTenant() t: TenantContext, @ZQuery(ListQuery) q: z.infer<typeof ListQuery>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const tz = await this.tz(tx, t.tenantId);
      return tx.invoice.findMany({
        where: {
          tenantId: t.tenantId, issuedAt: this.range(tz, q.from, q.to),
          ...(q.status ? { status: q.status } : {}), ...(q.patientId ? { patientId: q.patientId } : {}),
          ...(q.q ? { OR: [{ number: { contains: q.q.toUpperCase() } }, { patient: { fullName: { contains: q.q, mode: 'insensitive' } } }] } : {}),
        },
        include: { patient: { select: { id: true, fullName: true, mrn: true } } },
        orderBy: { issuedAt: 'desc' },
        take: 300,
      });
    });
  }

  @Staff(P.BILLING_COLLECT)
  @Get('invoices/:id')
  async get(@CurrentTenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    const inv = await this.db.withTenant(t.tenantId, (tx) => tx.invoice.findFirst({ where: { tenantId: t.tenantId, id }, include: invoiceInclude }));
    if (!inv) throw NotFound('Invoice');
    return inv;
  }

  @Staff(P.BILLING_COLLECT)
  @Post('invoices/:id/payments')
  @ApiZodBody(PaymentIn)
  pay(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(PaymentIn) b: z.infer<typeof PaymentIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const prior = await tx.payment.findFirst({ where: { tenantId: t.tenantId, idempotencyKey: b.idempotencyKey } });
      if (prior) {
        if (prior.invoiceId !== id) throw Conflict('IDEMPOTENCY_CONFLICT', 'This payment key was used for another invoice');
        return tx.invoice.findFirstOrThrow({ where: { id }, include: invoiceInclude });
      }
      // Lock the invoice row so concurrent payments cannot overpay.
      await tx.$queryRaw`SELECT 1 FROM "Invoice" WHERE "id" = ${id}::uuid AND "tenantId" = ${t.tenantId}::uuid FOR UPDATE`;
      const inv = await tx.invoice.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!inv) throw NotFound('Invoice');
      if (inv.status === 'VOID') throw Conflict('INVOICE_VOID', 'This invoice is void');
      const balance = inv.total.minus(inv.paid.minus(inv.refunded));
      const amount = D(b.amount);
      if (amount.gt(balance)) throw new AppError('OVERPAYMENT', `Amount exceeds the balance (${balance.toFixed(2)})`);
      if (b.method === 'ONLINE') throw new AppError('ONLINE_PAYMENT_UNAVAILABLE', 'Online payments are recorded by the payment provider integration');
      let sessionId: string | null = null;
      if (b.method === 'CASH') {
        const s = await tx.cashierSession.findFirst({ where: { tenantId: t.tenantId, branchId: inv.branchId, status: 'OPEN' } });
        if (!s) throw new AppError('CASHIER_CLOSED', 'Open the cashier session before taking cash');
        sessionId = s.id;
      }
      await tx.payment.create({
        data: { tenantId: t.tenantId, invoiceId: id, method: b.method, amount, reference: b.reference, idempotencyKey: b.idempotencyKey, cashierSessionId: sessionId, receivedByUserId: userIdOf(p) },
      });
      const paid = inv.paid.plus(amount);
      const updated = await tx.invoice.update({ where: { id }, data: { paid, status: statusFor(inv.total, paid, inv.refunded) }, include: invoiceInclude });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.payment', entityType: 'Invoice', entityId: id, metadata: { method: b.method, amount: amount.toFixed(2) } });
      return updated;
    });
  }

  @Staff(P.FINANCE_MANAGE)
  @Post('payments/:id/refunds')
  @ApiZodBody(RefundIn)
  refund(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(RefundIn) b: z.infer<typeof RefundIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const pay = await tx.payment.findFirst({ where: { tenantId: t.tenantId, id }, include: { refunds: true } });
      if (!pay) throw NotFound('Payment');
      await tx.$queryRaw`SELECT 1 FROM "Invoice" WHERE "id" = ${pay.invoiceId}::uuid FOR UPDATE`;
      const already = pay.refunds.reduce((s, r) => s.plus(r.amount), D(0));
      const amount = D(b.amount);
      if (amount.gt(pay.amount.minus(already))) throw new AppError('REFUND_TOO_LARGE', 'Refund exceeds the refundable amount of this payment');
      let sessionId: string | null = null;
      const inv = await tx.invoice.findFirstOrThrow({ where: { id: pay.invoiceId } });
      if (b.method === 'CASH') {
        const s = await tx.cashierSession.findFirst({ where: { tenantId: t.tenantId, branchId: inv.branchId, status: 'OPEN' } });
        if (!s) throw new AppError('CASHIER_CLOSED', 'Open the cashier session before a cash refund');
        sessionId = s.id;
      }
      await tx.refund.create({ data: { tenantId: t.tenantId, paymentId: id, amount, reason: b.reason, method: b.method, approvedByUserId: userIdOf(p), cashierSessionId: sessionId } });
      const refunded = inv.refunded.plus(amount);
      const updated = await tx.invoice.update({ where: { id: inv.id }, data: { refunded, status: statusFor(inv.total, inv.paid, refunded) }, include: invoiceInclude });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.refund', entityType: 'Invoice', entityId: inv.id, metadata: { amount: amount.toFixed(2), method: b.method } });
      return updated;
    });
  }

  @Staff(P.FINANCE_MANAGE)
  @Post('invoices/:id/void')
  @HttpCode(200)
  @ApiZodBody(VoidIn)
  void(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(VoidIn) b: z.infer<typeof VoidIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const inv = await tx.invoice.findFirst({ where: { tenantId: t.tenantId, id } });
      if (!inv) throw NotFound('Invoice');
      if (!inv.paid.minus(inv.refunded).eq(0)) throw Conflict('HAS_PAYMENTS', 'Refund the payments before voiding');
      const u = await tx.invoice.update({ where: { id }, data: { status: 'VOID', voidedAt: new Date(), voidReason: b.reason }, include: invoiceInclude });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.invoice_void', entityType: 'Invoice', entityId: id });
      return u;
    });
  }

  // ─── Daily cashier ─────────────────────────────────────────────────────────

  private async sessionTotals(tx: Tx, tenantId: string, sessionId: string) {
    const [pays, refunds] = await Promise.all([
      tx.payment.findMany({ where: { tenantId, cashierSessionId: sessionId }, select: { method: true, amount: true } }),
      tx.refund.findMany({ where: { tenantId, cashierSessionId: sessionId, method: 'CASH' }, select: { amount: true } }),
    ]);
    const byMethod: Record<string, string> = {};
    for (const m of METHODS) byMethod[m] = pays.filter((x) => x.method === m).reduce((s, x) => s.plus(x.amount), D(0)).toFixed(2);
    const cashIn = pays.filter((x) => x.method === 'CASH').reduce((s, x) => s.plus(x.amount), D(0));
    const cashOut = refunds.reduce((s, x) => s.plus(x.amount), D(0));
    return { byMethod, cashIn, cashOut, count: pays.length };
  }

  @Staff(P.BILLING_COLLECT)
  @Get('cashier/current')
  @ApiZodQuery(SessionQuery)
  current(@CurrentTenant() t: TenantContext, @ZQuery(SessionQuery) q: z.infer<typeof SessionQuery>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const branchId = q.branchId ?? (await tx.branch.findFirst({ where: { tenantId: t.tenantId, isActive: true }, orderBy: { createdAt: 'asc' } }))?.id;
      const s = await tx.cashierSession.findFirst({ where: { tenantId: t.tenantId, branchId, status: 'OPEN' } });
      if (!s) return { branchId, session: null };
      const tot = await this.sessionTotals(tx, t.tenantId, s.id);
      return { branchId, session: { ...s, totals: { byMethod: tot.byMethod, cashRefunds: tot.cashOut.toFixed(2), expectedCash: s.openingFloat.plus(tot.cashIn).minus(tot.cashOut).toFixed(2), payments: tot.count } } };
    });
  }

  @Staff(P.BILLING_COLLECT)
  @Post('cashier/open')
  @ApiZodBody(OpenSession)
  open(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(OpenSession) b: z.infer<typeof OpenSession>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      if (await tx.cashierSession.findFirst({ where: { tenantId: t.tenantId, branchId: b.branchId, status: 'OPEN' } })) throw Conflict('SESSION_OPEN', 'A cashier session is already open for this branch');
      const s = await tx.cashierSession.create({ data: { tenantId: t.tenantId, branchId: b.branchId, openingFloat: D(b.openingFloat), openedByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.cashier_open', entityType: 'CashierSession', entityId: s.id });
      return s;
    });
  }

  /** Daily cash closing: compares counted cash with the expected amount and records the difference. */
  @Staff(P.BILLING_COLLECT)
  @Post('cashier/:id/close')
  @HttpCode(200)
  @ApiZodBody(CloseSession)
  close(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(CloseSession) b: z.infer<typeof CloseSession>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const s = await tx.cashierSession.findFirst({ where: { tenantId: t.tenantId, id, status: 'OPEN' } });
      if (!s) throw NotFound('Open session');
      const tot = await this.sessionTotals(tx, t.tenantId, id);
      const expected = s.openingFloat.plus(tot.cashIn).minus(tot.cashOut);
      const counted = D(b.countedCash);
      const u = await tx.cashierSession.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date(), closedByUserId: userIdOf(p), expectedCash: expected, countedCash: counted, difference: counted.minus(expected), notes: b.notes } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.cashier_close', entityType: 'CashierSession', entityId: id, metadata: { expected: expected.toFixed(2), counted: counted.toFixed(2) } });
      return u;
    });
  }

  @Staff(P.FINANCE_READ)
  @Get('cashier/sessions')
  sessions(@CurrentTenant() t: TenantContext) {
    return this.db.withTenant(t.tenantId, (tx) => tx.cashierSession.findMany({ where: { tenantId: t.tenantId }, orderBy: { openedAt: 'desc' }, take: 60 }));
  }

  // ─── Expenses ──────────────────────────────────────────────────────────────

  @Staff(P.FINANCE_MANAGE)
  @Post('expenses')
  @ApiZodBody(ExpenseIn)
  addExpense(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(ExpenseIn) b: z.infer<typeof ExpenseIn>) {
    return this.db.withTenant(t.tenantId, async (tx) => {
      const e = await tx.expense.create({ data: { tenantId: t.tenantId, ...b, amount: D(b.amount), paidAt: dateOnly(b.paidAt), recordedByUserId: userIdOf(p) } });
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.expense', entityType: 'Expense', entityId: e.id, metadata: { amount: b.amount, category: b.category } });
      return e;
    });
  }

  @Staff(P.FINANCE_READ)
  @Get('expenses')
  @ApiZodQuery(RangeQuery)
  expenses(@CurrentTenant() t: TenantContext, @ZQuery(RangeQuery) q: z.infer<typeof RangeQuery>) {
    return this.db.withTenant(t.tenantId, (tx) => tx.expense.findMany({ where: { tenantId: t.tenantId, paidAt: { gte: dateOnly(q.from), lte: dateOnly(q.to) } }, orderBy: { paidAt: 'desc' } }));
  }

  // ─── Reports ───────────────────────────────────────────────────────────────

  private async report(tx: Tx, tenantId: string, q: z.infer<typeof RangeQuery>) {
    const tz = await this.tz(tx, tenantId);
    const range = this.range(tz, q.from, q.to);
    const branch = q.branchId ? { branchId: q.branchId } : {};
    const [invoices, payments, refunds, expenses, services, doctors, branches, outstanding] = await Promise.all([
      tx.invoice.findMany({ where: { tenantId, ...branch, issuedAt: range, status: { not: 'VOID' } }, include: { items: true } }),
      tx.payment.findMany({ where: { tenantId, receivedAt: range, invoice: branch }, select: { amount: true, method: true, receivedAt: true } }),
      tx.refund.findMany({ where: { tenantId, createdAt: range, payment: { invoice: branch } }, select: { amount: true, createdAt: true } }),
      tx.expense.findMany({ where: { tenantId, paidAt: { gte: dateOnly(q.from), lte: dateOnly(q.to) }, ...(q.branchId ? { branchId: q.branchId } : {}) }, select: { amount: true, category: true } }),
      tx.service.findMany({ where: { tenantId }, select: { id: true, nameAr: true, nameEn: true } }),
      tx.doctor.findMany({ where: { tenantId }, select: { id: true, nameAr: true, nameEn: true } }),
      tx.branch.findMany({ where: { tenantId }, select: { id: true, nameAr: true, nameEn: true } }),
      tx.invoice.findMany({ where: { tenantId, ...branch, status: { in: ['ISSUED', 'PARTIALLY_PAID'] } }, select: { total: true, paid: true, refunded: true } }),
    ]);
    const sum = (xs: { amount: Prisma.Decimal }[]) => xs.reduce((s, x) => s.plus(x.amount), D(0));
    const group = <T,>(rows: T[], key: (r: T) => string | null, val: (r: T) => Prisma.Decimal) => {
      const m = new Map<string, Prisma.Decimal>();
      for (const r of rows) { const k = key(r) ?? 'other'; m.set(k, (m.get(k) ?? D(0)).plus(val(r))); }
      return m;
    };
    const lines = invoices.flatMap((i) => i.items.map((l) => ({ ...l, share: i.subtotal.gt(0) ? l.lineTotal.times(i.total).div(i.subtotal) : D(0) })));
    const byService = group(lines, (l) => l.serviceId, (l) => l.share);
    const byDoctor = group(invoices, (i) => i.doctorId, (i) => i.total);
    const byBranch = group(invoices, (i) => i.branchId, (i) => i.total);
    const daily = new Map<string, Prisma.Decimal>();
    for (const p of payments) { const d = localDate(tz, p.receivedAt); daily.set(d, (daily.get(d) ?? D(0)).plus(p.amount)); }
    for (const r of refunds) { const d = localDate(tz, r.createdAt); daily.set(d, (daily.get(d) ?? D(0)).minus(r.amount)); }
    const named = (list: { id: string; nameAr: string; nameEn: string }[], m: Map<string, Prisma.Decimal>) =>
      [...m.entries()].map(([id, v]) => { const x = list.find((l) => l.id === id); return { id, name: x ? { ar: x.nameAr, en: x.nameEn } : { ar: 'أخرى', en: 'Other' }, amount: v.toFixed(2) }; }).sort((a, b) => Number(b.amount) - Number(a.amount));
    const collected = sum(payments);
    const refunded = sum(refunds);
    const exp = sum(expenses);
    return {
      from: q.from, to: q.to,
      totals: {
        invoiced: invoices.reduce((s, i) => s.plus(i.total), D(0)).toFixed(2),
        discounts: invoices.reduce((s, i) => s.plus(i.discount), D(0)).toFixed(2),
        collected: collected.toFixed(2), refunds: refunded.toFixed(2), netCollected: collected.minus(refunded).toFixed(2),
        expenses: exp.toFixed(2), net: collected.minus(refunded).minus(exp).toFixed(2),
        outstanding: outstanding.reduce((s, i) => s.plus(i.total.minus(i.paid.minus(i.refunded))), D(0)).toFixed(2),
        invoices: invoices.length,
      },
      byMethod: Object.fromEntries(METHODS.map((m) => [m, sum(payments.filter((p) => p.method === m)).toFixed(2)])),
      byService: named(services, byService), byDoctor: named(doctors, byDoctor), byBranch: named(branches, byBranch),
      expensesByCategory: [...group(expenses, (e) => e.category, (e) => e.amount).entries()].map(([category, v]) => ({ category, amount: v.toFixed(2) })),
      daily: [...daily.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, amount: v.toFixed(2) })),
    };
  }

  @Staff(P.FINANCE_READ)
  @Get('reports/summary')
  @ApiZodQuery(RangeQuery)
  summary(@CurrentTenant() t: TenantContext, @ZQuery(RangeQuery) q: z.infer<typeof RangeQuery>) {
    return this.db.withTenant(t.tenantId, (tx) => this.report(tx, t.tenantId, q));
  }

  /** Excel export (summary, invoices, payments, expenses). PDF: the web report page is print-ready. */
  @Staff(P.FINANCE_READ)
  @Get('reports/export.xlsx')
  @ApiZodQuery(RangeQuery)
  @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  async export(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZQuery(RangeQuery) q: z.infer<typeof RangeQuery>, @Res({ passthrough: true }) res: Response) {
    const data = await this.db.withTenant(t.tenantId, async (tx) => {
      const tz = await this.tz(tx, t.tenantId);
      const range = this.range(tz, q.from, q.to);
      const [r, invoices, payments, expenses] = await Promise.all([
        this.report(tx, t.tenantId, q),
        tx.invoice.findMany({ where: { tenantId: t.tenantId, issuedAt: range }, include: { patient: { select: { mrn: true, fullName: true } } }, orderBy: { issuedAt: 'asc' } }),
        tx.payment.findMany({ where: { tenantId: t.tenantId, receivedAt: range }, include: { invoice: { select: { number: true } } }, orderBy: { receivedAt: 'asc' } }),
        tx.expense.findMany({ where: { tenantId: t.tenantId, paidAt: { gte: dateOnly(q.from), lte: dateOnly(q.to) } }, orderBy: { paidAt: 'asc' } }),
      ]);
      await this.audit.record(tx, { tenantId: t.tenantId, actor: p, action: 'finance.export', entityType: 'Report', metadata: { from: q.from, to: q.to } });
      return { r, invoices, payments, expenses, tz };
    });
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Clinic platform';
    const sum = wb.addWorksheet('Summary');
    sum.addRows([['From', q.from], ['To', q.to], [], ...Object.entries(data.r.totals).map(([k, v]) => [k, Number(v)]), [], ['Method', 'Collected'], ...Object.entries(data.r.byMethod).map(([k, v]) => [k, Number(v)])]);
    sum.getColumn(1).width = 22; sum.getColumn(2).width = 16;
    const inv = wb.addWorksheet('Invoices');
    inv.addRow(['Number', 'Issued', 'File no.', 'Patient', 'Status', 'Subtotal', 'Discount', 'Total', 'Paid', 'Refunded', 'Balance']);
    for (const i of data.invoices) inv.addRow([i.number, localDate(data.tz, i.issuedAt), i.patient.mrn, i.patient.fullName, i.status, Number(i.subtotal), Number(i.discount), Number(i.total), Number(i.paid), Number(i.refunded), Number(i.total.minus(i.paid.minus(i.refunded)))]);
    const pay = wb.addWorksheet('Payments');
    pay.addRow(['Date', 'Invoice', 'Method', 'Amount', 'Reference']);
    for (const x of data.payments) pay.addRow([localDate(data.tz, x.receivedAt), x.invoice.number, x.method, Number(x.amount), x.reference ?? '']);
    const ex = wb.addWorksheet('Expenses');
    ex.addRow(['Date', 'Category', 'Description', 'Method', 'Amount']);
    for (const e of data.expenses) ex.addRow([e.paidAt.toISOString().slice(0, 10), e.category, e.description, e.method, Number(e.amount)]);
    for (const s of [inv, pay, ex]) { s.getRow(1).font = { bold: true }; s.columns.forEach((c) => (c.width = 16)); }
    res.setHeader('Content-Disposition', `attachment; filename="finance-${q.from}-${q.to}.xlsx"`);
    return new StreamableFile(Buffer.from(await wb.xlsx.writeBuffer()));
  }
}
