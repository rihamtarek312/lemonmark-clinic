import { Injectable } from '@nestjs/common';
import { nextState, QUEUE_TRANSITIONS, type QueueAction } from '@lm/shared';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Principal } from '../common/auth-context';
import { AppError, Conflict, NotFound } from '../common/errors';
import { dateOnly, fromDateOnly, localDate } from '../common/time';
import { QueueGateway } from './queue.gateway';
import { QueueViewsService } from './queue-views.service';
import type { QueueState } from '../generated/prisma/client';

const actorId = (a: Principal) => (a.kind === 'staff' ? a.userId : null);

@Injectable()
export class QueueService {
  constructor(
    private readonly db: PrismaService,
    private readonly views: QueueViewsService,
    private readonly gateway: QueueGateway,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private async today(tx: Tx, tenantId: string) {
    const t = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } });
    return localDate(t.timezone);
  }

  /** Atomically allocates the next ticket number for a doctor's day (row-locked upsert). */
  private async allocateNumber(tx: Tx, tenantId: string, doctorId: string, date: string): Promise<number> {
    const rows = await tx.$queryRaw<{ lastNumber: number }[]>`
      INSERT INTO "QueueDay" ("tenantId", "doctorId", "serviceDate", "lastNumber", "paused", "delayMinutes", "updatedAt")
      VALUES (${tenantId}::uuid, ${doctorId}::uuid, ${date}::date, 1, false, 0, now())
      ON CONFLICT ("tenantId", "doctorId", "serviceDate")
      DO UPDATE SET "lastNumber" = "QueueDay"."lastNumber" + 1, "updatedAt" = now()
      RETURNING "lastNumber"`;
    return rows[0].lastNumber;
  }

  private async lockDay(tx: Tx, tenantId: string, doctorId: string, date: string) {
    await tx.$executeRaw`
      INSERT INTO "QueueDay" ("tenantId", "doctorId", "serviceDate", "lastNumber", "paused", "delayMinutes", "updatedAt")
      VALUES (${tenantId}::uuid, ${doctorId}::uuid, ${date}::date, 0, false, 0, now())
      ON CONFLICT DO NOTHING`;
    const rows = await tx.$queryRaw<{ paused: boolean }[]>`
      SELECT "paused" FROM "QueueDay" WHERE "tenantId" = ${tenantId}::uuid AND "doctorId" = ${doctorId}::uuid AND "serviceDate" = ${date}::date FOR UPDATE`;
    return rows[0];
  }

  private async event(tx: Tx, tenantId: string, ticketId: string, action: string, from: QueueState | null, to: QueueState, actor: Principal, reason?: string) {
    await tx.queueEvent.create({ data: { tenantId, ticketId, action, fromState: from, toState: to, actorUserId: actorId(actor), reason: reason?.slice(0, 300) } });
  }

  private async createTicket(
    tx: Tx, tenantId: string, actor: Principal,
    d: { branchId: string; doctorId: string; patientId: string; appointmentId: string | null; expectedMinutes: number; date: string },
  ) {
    const number = await this.allocateNumber(tx, tenantId, d.doctorId, d.date);
    const ticket = await tx.queueTicket.create({
      data: {
        tenantId, branchId: d.branchId, doctorId: d.doctorId, patientId: d.patientId, appointmentId: d.appointmentId,
        serviceDate: dateOnly(d.date), number, label: String(number).padStart(3, '0'), state: 'WAITING',
        sortKey: number * 1000, expectedMinutes: d.expectedMinutes, checkedInAt: new Date(),
      },
    });
    await this.event(tx, tenantId, ticket.id, 'CHECK_IN', null, 'WAITING', actor);
    await this.audit.record(tx, { tenantId, actor, action: 'queue.check_in', entityType: 'QueueTicket', entityId: ticket.id });
    return ticket;
  }

  async checkIn(tenantId: string, appointmentId: string, actor: Principal) {
    const ticket = await this.db.withTenant(tenantId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { tenantId, id: appointmentId }, include: { service: true, queueTicket: true } });
      if (!a) throw NotFound('Appointment');
      if (a.queueTicket) throw Conflict('ALREADY_CHECKED_IN', 'Patient is already checked in');
      if (!['BOOKED', 'CONFIRMED'].includes(a.status)) throw Conflict('INVALID_STATE', `Cannot check in an appointment that is ${a.status}`);
      const today = await this.today(tx, tenantId);
      if (fromDateOnly(a.serviceDate) !== today) throw new AppError('NOT_TODAY', 'Only today\'s appointments can be checked in');
      await tx.appointment.update({ where: { id: a.id }, data: { status: 'CHECKED_IN' } });
      return this.createTicket(tx, tenantId, actor, {
        branchId: a.branchId, doctorId: a.doctorId, patientId: a.patientId, appointmentId: a.id,
        expectedMinutes: a.service.durationMinutes, date: today,
      });
    });
    await this.publish(tenantId, ticket.doctorId, fromDateOnly(ticket.serviceDate));
    return ticket;
  }

  async walkIn(tenantId: string, d: { patientId: string; doctorId: string; branchId: string; serviceId: string }, actor: Principal) {
    const ticket = await this.db.withTenant(tenantId, async (tx) => {
      const [patient, service, doctor, branch] = await Promise.all([
        tx.patient.findFirst({ where: { tenantId, id: d.patientId } }),
        tx.service.findFirst({ where: { tenantId, id: d.serviceId, isActive: true } }),
        tx.doctor.findFirst({ where: { tenantId, id: d.doctorId } }),
        tx.branch.findFirst({ where: { tenantId, id: d.branchId, isActive: true } }),
      ]);
      if (!patient || !service || !doctor || !branch) throw NotFound('Patient, service, doctor or branch');
      return this.createTicket(tx, tenantId, actor, {
        branchId: d.branchId, doctorId: d.doctorId, patientId: d.patientId, appointmentId: null,
        expectedMinutes: service.durationMinutes, date: await this.today(tx, tenantId),
      });
    });
    await this.publish(tenantId, ticket.doctorId, fromDateOnly(ticket.serviceDate));
    return ticket;
  }

  /** Applies a state-machine action with optimistic concurrency (state must still be a valid source). */
  async act(tenantId: string, ticketId: string, action: Exclude<QueueAction, 'CHECK_IN'>, actor: Principal, reason?: string) {
    const t = await this.db.withTenant(tenantId, async (tx) => {
      const t = await tx.queueTicket.findFirst({ where: { tenantId, id: ticketId } });
      if (!t) throw NotFound('Ticket');
      if (action === 'CALL' || action === 'RECALL') {
        const day = await this.lockDay(tx, tenantId, t.doctorId, fromDateOnly(t.serviceDate));
        if (day.paused) throw Conflict('QUEUE_PAUSED', 'The queue is paused');
      }
      let to: QueueState;
      try {
        to = nextState(t.state, action) as QueueState;
      } catch {
        throw Conflict('INVALID_TRANSITION', `Cannot ${action} a ticket that is ${t.state}`);
      }
      const now = new Date();
      const res = await tx.queueTicket.updateMany({
        where: { tenantId, id: t.id, state: { in: QUEUE_TRANSITIONS[action].from as QueueState[] } },
        data: {
          state: to,
          ...(action === 'CALL' || action === 'RECALL' ? { calledAt: now, callCount: { increment: 1 } } : {}),
          ...(action === 'START' ? { startedAt: now } : {}),
          ...(action === 'COMPLETE' ? { completedAt: now, ...(t.startedAt ? {} : { startedAt: t.calledAt ?? now }) } : {}),
          ...(action === 'RESTORE' ? { sortKey: Date.now() / 1000 } : {}),
        },
      });
      if (res.count !== 1) throw Conflict('CONCURRENT_UPDATE', 'The ticket changed; refresh and try again');
      if (t.appointmentId) {
        const status = action === 'COMPLETE' ? 'COMPLETED' : action === 'NO_SHOW' ? 'NO_SHOW' : action === 'CANCEL' ? 'CANCELLED' : null;
        if (status) await tx.appointment.update({ where: { id: t.appointmentId }, data: { status } });
      }
      await this.event(tx, tenantId, t.id, action, t.state, to, actor, reason);
      return { ...t, state: to };
    });
    if (action === 'CALL' || action === 'RECALL') void this.notifications.enqueue(tenantId, t.patientId, 'queue_called', { ticket: t.label });
    await this.publish(tenantId, t.doctorId, fromDateOnly(t.serviceDate));
    return { id: t.id, state: t.state };
  }

  /** Completes whoever is with the doctor and calls the next ticket in serving order. */
  async callNext(tenantId: string, doctorId: string, actor: Principal) {
    const called = await this.db.withTenant(tenantId, async (tx) => {
      const date = await this.today(tx, tenantId);
      const day = await this.lockDay(tx, tenantId, doctorId, date);
      if (day.paused) throw Conflict('QUEUE_PAUSED', 'The queue is paused');
      const m = await this.views.load(tx, tenantId, doctorId, date);
      const now = new Date();
      for (const cur of m.line.filter((x) => x.state === 'CALLED' || x.state === 'IN_CONSULTATION')) {
        await tx.queueTicket.update({ where: { id: cur.id }, data: { state: 'COMPLETED', completedAt: now, startedAt: cur.startedAt ?? cur.calledAt ?? now } });
        if (cur.appointmentId) await tx.appointment.update({ where: { id: cur.appointmentId }, data: { status: 'COMPLETED' } });
        await this.event(tx, tenantId, cur.id, 'COMPLETE', cur.state, 'COMPLETED', actor, 'auto: next patient called');
      }
      const next = m.line.find((x) => x.state === 'WAITING');
      if (!next) return null;
      await tx.queueTicket.update({ where: { id: next.id }, data: { state: 'CALLED', calledAt: now, callCount: { increment: 1 } } });
      await this.event(tx, tenantId, next.id, 'CALL', 'WAITING', 'CALLED', actor);
      return { id: next.id, label: next.label, patientId: next.patientId, date };
    });
    if (called) void this.notifications.enqueue(tenantId, called.patientId, 'queue_called', { ticket: called.label });
    await this.publish(tenantId, doctorId, called?.date ?? (await this.db.withTenant(tenantId, (tx) => this.today(tx, tenantId))));
    return called ? { id: called.id, label: called.label } : { id: null, label: null };
  }

  async control(tenantId: string, doctorId: string, input: { paused?: boolean; delayMinutes?: number }, actor: Principal) {
    const date = await this.db.withTenant(tenantId, async (tx) => {
      const date = await this.today(tx, tenantId);
      await this.lockDay(tx, tenantId, doctorId, date);
      await tx.queueDay.update({
        where: { tenantId_doctorId_serviceDate: { tenantId, doctorId, serviceDate: dateOnly(date) } },
        data: { ...(input.paused !== undefined ? { paused: input.paused } : {}), ...(input.delayMinutes !== undefined ? { delayMinutes: input.delayMinutes } : {}) },
      });
      await this.audit.record(tx, { tenantId, actor, action: 'queue.control', entityType: 'QueueDay', entityId: doctorId, metadata: input });
      return date;
    });
    await this.publish(tenantId, doctorId, date);
  }

  /** Urgent cases: authorized staff only, reason required, always audited. */
  async prioritize(tenantId: string, ticketId: string, reason: string, actor: Principal) {
    const t = await this.db.withTenant(tenantId, async (tx) => {
      const t = await tx.queueTicket.findFirst({ where: { tenantId, id: ticketId, state: 'WAITING' } });
      if (!t) throw NotFound('Waiting ticket');
      await tx.queueTicket.update({ where: { id: t.id }, data: { priority: 1 } });
      await this.event(tx, tenantId, t.id, 'PRIORITIZE', t.state, t.state, actor, reason);
      await this.audit.record(tx, { tenantId, actor, action: 'queue.prioritize', entityType: 'QueueTicket', entityId: t.id, metadata: { reasonGiven: true } });
      return t;
    });
    await this.publish(tenantId, t.doctorId, fromDateOnly(t.serviceDate));
  }

  /** Moves a waiting ticket directly before another waiting ticket. */
  async reorder(tenantId: string, ticketId: string, beforeTicketId: string, actor: Principal) {
    const t = await this.db.withTenant(tenantId, async (tx) => {
      const [t, before] = await Promise.all([
        tx.queueTicket.findFirst({ where: { tenantId, id: ticketId, state: 'WAITING' } }),
        tx.queueTicket.findFirst({ where: { tenantId, id: beforeTicketId, state: 'WAITING' } }),
      ]);
      if (!t || !before || t.doctorId !== before.doctorId || +t.serviceDate !== +before.serviceDate) throw NotFound('Waiting tickets in the same queue');
      const prev = await tx.queueTicket.findFirst({
        where: { tenantId, doctorId: t.doctorId, serviceDate: t.serviceDate, state: 'WAITING', priority: before.priority, sortKey: { lt: before.sortKey }, id: { not: t.id } },
        orderBy: { sortKey: 'desc' },
      });
      const sortKey = prev ? (prev.sortKey + before.sortKey) / 2 : before.sortKey - 1000;
      await tx.queueTicket.update({ where: { id: t.id }, data: { sortKey, priority: before.priority } });
      await this.event(tx, tenantId, t.id, 'REORDER', t.state, t.state, actor);
      await this.audit.record(tx, { tenantId, actor, action: 'queue.reorder', entityType: 'QueueTicket', entityId: t.id });
      return t;
    });
    await this.publish(tenantId, t.doctorId, fromDateOnly(t.serviceDate));
  }

  async staffView(tenantId: string, doctorId: string, date?: string) {
    return this.db.withTenant(tenantId, async (tx) => this.views.staff(await this.views.load(tx, tenantId, doctorId, date ?? (await this.today(tx, tenantId)))));
  }

  /** Today's queue status for a patient: ticket view, or "not checked in" for a booked appointment. */
  async patientStatus(tenantId: string, patientId: string) {
    return this.db.withTenant(tenantId, async (tx) => {
      const date = await this.today(tx, tenantId);
      const ticket = await tx.queueTicket.findFirst({
        where: { tenantId, patientId, serviceDate: dateOnly(date), state: { notIn: ['COMPLETED', 'CANCELLED', 'NO_SHOW'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (ticket) {
        const m = await this.views.load(tx, tenantId, ticket.doctorId, date);
        return { checkedIn: true, view: this.views.patient(m, ticket.id), appointment: null };
      }
      const appt = await tx.appointment.findFirst({
        where: { tenantId, patientId, serviceDate: dateOnly(date), status: { in: ['BOOKED', 'CONFIRMED'] } },
        orderBy: { startAt: 'asc' },
        select: { id: true, reference: true, startAt: true, doctorId: true },
      });
      if (!appt) return { checkedIn: false, view: null, appointment: null };
      const m = await this.views.load(tx, tenantId, appt.doctorId, date);
      return { checkedIn: false, view: null, appointment: { ...appt, startAt: appt.startAt.toISOString(), queue: this.views.public(m) } };
    });
  }

  /** Recompute and broadcast; also sends "your turn is close" notifications once per ticket. */
  private async publish(tenantId: string, doctorId: string, date: string) {
    const { m, toNotify } = await this.db.withTenant(tenantId, async (tx) => {
      const m = await this.views.load(tx, tenantId, doctorId, date);
      const settings = await tx.tenantSettings.findUnique({ where: { tenantId } });
      const threshold = settings?.queueNotifyAhead ?? 2;
      const toNotify: { patientId: string; ahead: number }[] = [];
      if (!m.paused) {
        for (const t of m.line) {
          if (t.state !== 'WAITING' || t.notifiedAhead) continue;
          const v = this.views.patient(m, t.id);
          if (v && v.patientsAhead <= threshold) {
            await tx.queueTicket.update({ where: { id: t.id }, data: { notifiedAhead: true } });
            toNotify.push({ patientId: t.patientId, ahead: v.patientsAhead });
          }
        }
      }
      return { m, toNotify };
    });
    this.gateway.publish(tenantId, m);
    for (const n of toNotify) void this.notifications.enqueue(tenantId, n.patientId, 'queue_almost_turn', { ahead: n.ahead });
  }
}
