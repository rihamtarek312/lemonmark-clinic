import { HttpStatus, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { DateTime } from 'luxon';
import type { AppointmentView } from '@lm/shared';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Principal } from '../common/auth-context';
import { AppError, Conflict, Forbidden, isExclusionViolation, isUniqueViolation, NotFound } from '../common/errors';
import { dateOnly, fromDateOnly, hhmm, localDate } from '../common/time';
import { AvailabilityService } from './availability.service';
import type { AppointmentSource, PaymentMethod, Prisma } from '../generated/prisma/client';

export interface BookInput {
  branchId: string;
  doctorId: string;
  serviceId: string;
  startAt: string;
  patientId: string;
  source: AppointmentSource;
  paymentMethod: PaymentMethod;
  notes?: string;
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newReference = () => 'BK-' + Array.from(randomBytes(6), (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join('');

export const appointmentInclude = {
  doctor: { select: { id: true, nameAr: true, nameEn: true } },
  service: { select: { id: true, nameAr: true, nameEn: true, durationMinutes: true } },
  branch: { select: { id: true, nameAr: true, nameEn: true } },
  patient: { select: { id: true, fullName: true, phone: true, mrn: true } },
  queueTicket: { select: { id: true, label: true, state: true } },
} satisfies Prisma.AppointmentInclude;

type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

export function toView(a: AppointmentRow, opts: { includePatient: boolean }): AppointmentView {
  return {
    id: a.id,
    reference: a.reference,
    status: a.status,
    source: a.source,
    startAt: a.startAt.toISOString(),
    endAt: a.endAt.toISOString(),
    serviceDate: fromDateOnly(a.serviceDate),
    doctor: { id: a.doctor.id, name: { ar: a.doctor.nameAr, en: a.doctor.nameEn } },
    service: { id: a.service.id, name: { ar: a.service.nameAr, en: a.service.nameEn }, durationMinutes: a.service.durationMinutes },
    branch: { id: a.branch.id, name: { ar: a.branch.nameAr, en: a.branch.nameEn } },
    ...(opts.includePatient ? { patient: a.patient } : {}),
    queue: a.queueTicket ? { ticketId: a.queueTicket.id, ticketLabel: a.queueTicket.label, state: a.queueTicket.state } : null,
    paymentMethod: a.paymentMethod,
    trackToken: a.trackToken ?? null,
  };
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async book(tenantId: string, input: BookInput, actor: Principal | { kind: 'system' }, opts: { staff: boolean }): Promise<AppointmentView> {
    const startAt = new Date(input.startAt);
    if (Number.isNaN(startAt.getTime())) throw new AppError('INVALID_TIME', 'Invalid start time');
    let created: AppointmentRow;
    try {
      created = await this.db.withTenant(tenantId, async (tx) => {
        const [tenant, settings, branch, patient, service] = await Promise.all([
          tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true, status: true } }),
          tx.tenantSettings.findUnique({ where: { tenantId } }),
          tx.branch.findFirst({ where: { tenantId, id: input.branchId, isActive: true } }),
          tx.patient.findFirst({ where: { tenantId, id: input.patientId } }),
          tx.service.findFirst({ where: { tenantId, id: input.serviceId, isActive: true } }),
        ]);
        if (tenant.status !== 'ACTIVE') throw new AppError('CLINIC_NOT_ACCEPTING', 'This clinic is not accepting bookings', HttpStatus.FORBIDDEN);
        if (!branch || (!opts.staff && !branch.isPublic)) throw NotFound('Branch');
        if (!patient) throw NotFound('Patient');
        if (!service) throw NotFound('Service');
        if (!opts.staff && !service.isPublic) throw NotFound('Service');
        if (input.paymentMethod === 'ONLINE' && !settings?.onlinePaymentEnabled)
          throw new AppError('ONLINE_PAYMENT_UNAVAILABLE', 'Online payment is not enabled for this clinic');

        const date = localDate(tenant.timezone, startAt);
        const ok = await this.availability.isBookable(
          tx,
          { tenantId, branchId: input.branchId, doctorId: input.doctorId, serviceId: input.serviceId, date, ignoreNotice: opts.staff },
          startAt,
        );
        if (!ok) throw Conflict('SLOT_UNAVAILABLE', 'This time is not available');

        const endAt = DateTime.fromJSDate(startAt).plus({ minutes: service.durationMinutes }).toJSDate();
        for (let attempt = 0; ; attempt++) {
          try {
            const appt = await tx.appointment.create({
              data: {
                tenantId, reference: newReference(), trackToken: randomBytes(24).toString('base64url'), branchId: input.branchId, doctorId: input.doctorId,
                serviceId: input.serviceId, patientId: input.patientId, startAt, endAt, serviceDate: dateOnly(date),
                source: input.source, paymentMethod: input.paymentMethod, priceEgp: service.priceEgp,
                notes: input.notes, createdByUserId: actor.kind === 'staff' ? actor.userId : null,
                status: opts.staff ? 'CONFIRMED' : 'BOOKED',
              },
              include: appointmentInclude,
            });
            await this.audit.record(tx, { tenantId, actor, action: 'appointment.create', entityType: 'Appointment', entityId: appt.id, metadata: { source: input.source } });
            return appt;
          } catch (e) {
            // Reference collisions are astronomically rare; any other error propagates.
            if (isUniqueViolation(e) && attempt < 3 && !isExclusionViolation(e)) continue;
            throw e;
          }
        }
      });
    } catch (e) {
      if (isExclusionViolation(e, 'Appointment_no_overlap')) throw Conflict('SLOT_TAKEN', 'This time was just booked by someone else');
      throw e;
    }
    void this.notifications.enqueue(tenantId, created.patientId, 'booking_confirmed', {
      reference: created.reference,
      date: fromDateOnly(created.serviceDate),
      time: await this.localTime(tenantId, created.startAt),
    });
    return toView(created, { includePatient: opts.staff });
  }

  private async localTime(tenantId: string, d: Date) {
    const t = await this.db.withTenant(tenantId, (tx) => tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } }));
    return hhmm(t.timezone, d);
  }

  async list(tenantId: string, f: { date?: string; doctorId?: string; status?: string; patientId?: string; from?: string }, includePatient: boolean) {
    const rows = await this.db.withTenant(tenantId, (tx) =>
      tx.appointment.findMany({
        where: {
          tenantId,
          ...(f.date ? { serviceDate: dateOnly(f.date) } : {}),
          ...(f.from ? { serviceDate: { gte: dateOnly(f.from) } } : {}),
          ...(f.doctorId ? { doctorId: f.doctorId } : {}),
          ...(f.status ? { status: f.status as any } : {}),
          ...(f.patientId ? { patientId: f.patientId } : {}),
        },
        include: appointmentInclude,
        orderBy: { startAt: 'asc' },
        take: 500,
      }),
    );
    return rows.map((r) => toView(r, { includePatient }));
  }

  async confirm(tenantId: string, id: string, actor: Principal) {
    const a = await this.db.withTenant(tenantId, async (tx) => {
      const r = await tx.appointment.updateMany({ where: { tenantId, id, status: 'BOOKED' }, data: { status: 'CONFIRMED' } });
      if (!r.count) {
        const exists = await tx.appointment.findFirst({ where: { tenantId, id }, select: { status: true } });
        if (!exists) throw NotFound('Appointment');
        throw Conflict('INVALID_STATUS', `Appointment is ${exists.status}`);
      }
      await this.audit.record(tx, { tenantId, actor, action: 'appointment.confirm', entityType: 'Appointment', entityId: id });
      return tx.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
    });
    return toView(a, { includePatient: true });
  }

  async cancel(tenantId: string, id: string, actor: Principal, reason: string | undefined, asPatientId?: string) {
    const appt = await this.db.withTenant(tenantId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { tenantId, id }, include: { queueTicket: true } });
      if (!a) throw NotFound('Appointment');
      if (asPatientId && a.patientId !== asPatientId) throw NotFound('Appointment');
      if (!['BOOKED', 'CONFIRMED'].includes(a.status)) throw Conflict('INVALID_STATE', `Cannot cancel an appointment that is ${a.status}`);
      if (asPatientId) {
        const s = await tx.tenantSettings.findUnique({ where: { tenantId } });
        const hours = s?.cancellationNoticeHours ?? 12;
        if (a.startAt.getTime() - Date.now() < hours * 3600_000)
          throw new AppError('CANCELLATION_WINDOW_PASSED', `Online cancellation closes ${hours} hours before the appointment; please call the clinic`);
      }
      const updated = await tx.appointment.update({
        where: { id: a.id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason?.slice(0, 300) },
        include: appointmentInclude,
      });
      await this.audit.record(tx, { tenantId, actor, action: 'appointment.cancel', entityType: 'Appointment', entityId: a.id });
      return updated;
    });
    void this.notifications.enqueue(tenantId, appt.patientId, 'booking_cancelled', { reference: appt.reference });
    return toView(appt, { includePatient: !asPatientId });
  }

  async reschedule(tenantId: string, id: string, startAt: string, actor: Principal) {
    const old = await this.db.withTenant(tenantId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { tenantId, id } });
      if (!a) throw NotFound('Appointment');
      if (!['BOOKED', 'CONFIRMED'].includes(a.status)) throw Conflict('INVALID_STATE', `Cannot reschedule an appointment that is ${a.status}`);
      return a;
    });
    // Free the old slot and book the new one atomically would require one transaction across the
    // availability check; we mark old as RESCHEDULED first and restore it if the new booking fails.
    await this.db.withTenant(tenantId, (tx) => tx.appointment.update({ where: { id: old.id }, data: { status: 'RESCHEDULED' } }));
    try {
      const fresh = await this.book(
        tenantId,
        { branchId: old.branchId, doctorId: old.doctorId, serviceId: old.serviceId, patientId: old.patientId, startAt, source: old.source, paymentMethod: old.paymentMethod, notes: old.notes ?? undefined },
        actor,
        { staff: true },
      );
      await this.db.withTenant(tenantId, async (tx) => {
        await tx.appointment.update({ where: { id: fresh.id }, data: { rescheduledFromId: old.id } });
        await this.audit.record(tx, { tenantId, actor, action: 'appointment.reschedule', entityType: 'Appointment', entityId: fresh.id, metadata: { from: old.id } });
      });
      return fresh;
    } catch (e) {
      await this.db.withTenant(tenantId, (tx) => tx.appointment.update({ where: { id: old.id }, data: { status: old.status } }));
      throw e;
    }
  }

  async addToWaitingList(tenantId: string, input: { patientId: string; doctorId: string; serviceId: string; desiredDate: string }) {
    return this.db.withTenant(tenantId, async (tx) => {
      const p = await tx.patient.findFirst({ where: { tenantId, id: input.patientId } });
      if (!p) throw NotFound('Patient');
      return tx.waitingListEntry.create({
        data: { tenantId, patientId: input.patientId, doctorId: input.doctorId, serviceId: input.serviceId, desiredDate: dateOnly(input.desiredDate) },
      });
    });
  }

  async waitingList(tenantId: string, date?: string) {
    return this.db.withTenant(tenantId, (tx) =>
      tx.waitingListEntry.findMany({
        where: { tenantId, ...(date ? { desiredDate: dateOnly(date) } : {}) },
        include: { patient: { select: { id: true, fullName: true, phone: true, mrn: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    );
  }

  assertPatientOwns(view: AppointmentView, patientId: string) {
    if (view.patient && view.patient.id !== patientId) throw Forbidden();
  }
}
export type { Tx };
