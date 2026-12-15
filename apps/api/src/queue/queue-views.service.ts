import { Injectable } from '@nestjs/common';
import type { PatientQueueView, PublicQueueSnapshot, StaffQueueView, StaffQueueTicket } from '@lm/shared';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { dateOnly } from '../common/time';
import type { QueueState } from '../generated/prisma/client';

const LINE_ORDER: Record<string, number> = { IN_CONSULTATION: 0, CALLED: 1, WAITING: 2 };

type TicketRow = {
  id: string; label: string; number: number; state: QueueState; priority: number; sortKey: number;
  expectedMinutes: number; checkedInAt: Date | null; calledAt: Date | null; startedAt: Date | null;
  callCount: number; appointmentId: string | null; patientId: string; notifiedAhead: boolean;
  patient: { id: string; fullName: string; mrn: string };
  appointment: { service: { nameAr: string; nameEn: string } } | null;
};

export interface LineModel {
  doctorId: string;
  branchId: string | null;
  serviceDate: string;
  paused: boolean;
  delayMinutes: number;
  /** active line in serving order */
  line: TicketRow[];
  others: TicketRow[];
  avgMinutes: number | null;
}

/** Pure computation of patients ahead and an estimated wait. Exported for unit testing. */
export function estimate(line: Pick<TicketRow, 'id' | 'state' | 'expectedMinutes' | 'startedAt' | 'calledAt'>[], ticketId: string, avg: number | null, delay: number, now = Date.now()) {
  const idx = line.findIndex((t) => t.id === ticketId);
  if (idx < 0) return { ahead: 0, minutes: null as number | null };
  const ahead = line.slice(0, idx);
  let minutes = 0;
  for (const t of ahead) {
    const per = avg ?? t.expectedMinutes;
    if (t.state === 'IN_CONSULTATION' && t.startedAt) {
      const elapsed = (now - t.startedAt.getTime()) / 60000;
      minutes += Math.max(per - elapsed, 2);
    } else {
      minutes += per;
    }
  }
  return { ahead: ahead.length, minutes: Math.round(minutes + delay) };
}

@Injectable()
export class QueueViewsService {
  constructor(private readonly db: PrismaService) {}

  async load(tx: Tx, tenantId: string, doctorId: string, date: string): Promise<LineModel> {
    const [day, tickets, recent] = await Promise.all([
      tx.queueDay.findUnique({ where: { tenantId_doctorId_serviceDate: { tenantId, doctorId, serviceDate: dateOnly(date) } } }),
      tx.queueTicket.findMany({
        where: { tenantId, doctorId, serviceDate: dateOnly(date) },
        include: {
          patient: { select: { id: true, fullName: true, mrn: true } },
          appointment: { select: { service: { select: { nameAr: true, nameEn: true } } } },
        },
      }),
      tx.queueTicket.findMany({
        where: { tenantId, doctorId, serviceDate: dateOnly(date), state: 'COMPLETED', completedAt: { not: null } },
        orderBy: { completedAt: 'desc' },
        take: 5,
        select: { startedAt: true, calledAt: true, completedAt: true },
      }),
    ]);
    const durations = recent
      .map((r) => ((r.completedAt!.getTime() - (r.startedAt ?? r.calledAt ?? r.completedAt!).getTime()) / 60000))
      .filter((m) => m >= 3 && m <= 120);
    const avgMinutes = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
    const line = tickets
      .filter((t) => t.state in LINE_ORDER)
      .sort((a, b) => LINE_ORDER[a.state] - LINE_ORDER[b.state] || b.priority - a.priority || a.sortKey - b.sortKey);
    const others = tickets.filter((t) => !(t.state in LINE_ORDER)).sort((a, b) => a.number - b.number);
    return {
      doctorId, serviceDate: date, branchId: tickets[0]?.branchId ?? null,
      paused: day?.paused ?? false, delayMinutes: day?.delayMinutes ?? 0,
      line: line as TicketRow[], others: others as TicketRow[], avgMinutes,
    };
  }

  staff(m: LineModel): StaffQueueView {
    const map = (t: TicketRow, position: number): StaffQueueTicket => ({
      id: t.id, label: t.label, number: t.number, state: t.state, priority: t.priority, position,
      patient: t.patient, appointmentId: t.appointmentId,
      serviceName: t.appointment ? { ar: t.appointment.service.nameAr, en: t.appointment.service.nameEn } : { ar: 'حضور مباشر', en: 'Walk-in' },
      checkedInAt: t.checkedInAt?.toISOString() ?? null, calledAt: t.calledAt?.toISOString() ?? null, callCount: t.callCount,
    });
    return {
      doctorId: m.doctorId, branchId: m.branchId ?? '', serviceDate: m.serviceDate, paused: m.paused, delayMinutes: m.delayMinutes,
      tickets: [...m.line.map((t, i) => map(t, i + 1)), ...m.others.map((t) => map(t, 0))],
    };
  }

  /** No names, no services, no medical information — safe for waiting-room screens. */
  public(m: LineModel): PublicQueueSnapshot {
    const current = m.line.find((t) => t.state === 'CALLED' || t.state === 'IN_CONSULTATION');
    return {
      doctorId: m.doctorId, serviceDate: m.serviceDate, paused: m.paused, delayMinutes: m.delayMinutes,
      currentTicket: current?.label ?? null,
      waitingCount: m.line.filter((t) => t.state === 'WAITING').length,
      updatedAt: new Date().toISOString(),
    };
  }

  patient(m: LineModel, ticketId: string): PatientQueueView | null {
    const t = [...m.line, ...m.others].find((x) => x.id === ticketId);
    if (!t) return null;
    const inLine = m.line.some((x) => x.id === ticketId);
    const e = inLine ? estimate(m.line, ticketId, m.avgMinutes, m.delayMinutes) : { ahead: 0, minutes: null };
    return {
      ...this.public(m),
      ticketId: t.id, myTicket: t.label, myState: t.state, patientsAhead: e.ahead,
      estimatedWaitMinutes: m.paused || t.state !== 'WAITING' ? null : e.minutes,
    };
  }

  /** Ticket ids and patient ids in the active line — used to fan out patient updates. */
  patientsInLine(m: LineModel) {
    return [...m.line, ...m.others.filter((t) => t.state === 'SKIPPED')].map((t) => ({ ticketId: t.id, patientId: t.patientId, notifiedAhead: t.notifiedAhead, state: t.state }));
  }

  withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>) {
    return this.db.withTenant(tenantId, fn);
  }
}
