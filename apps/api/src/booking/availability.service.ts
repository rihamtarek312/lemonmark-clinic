import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import type { Slot } from '@lm/shared';
import type { Tx } from '../prisma/prisma.service';
import { AppError, NotFound } from '../common/errors';
import { atLocal, dateOnly, isoWeekday, localDate } from '../common/time';

export interface AvailabilityQuery {
  tenantId: string;
  branchId: string;
  doctorId: string;
  serviceId: string;
  date: string; // YYYY-MM-DD clinic-local
  /** Staff may book with less notice than the public; still never in the past. */
  ignoreNotice?: boolean;
}

const ACTIVE = ['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] as const;

@Injectable()
export class AvailabilityService {
  /**
   * Free slots = weekly working hours at the branch − exceptions (vacations, breaks, closures)
   * − existing active appointments − past/too-soon times. Runs inside a tenant transaction.
   */
  async slots(tx: Tx, q: AvailabilityQuery): Promise<{ slots: Slot[]; durationMinutes: number }> {
    const [tenant, settings, service, link] = await Promise.all([
      tx.tenant.findUniqueOrThrow({ where: { id: q.tenantId }, select: { timezone: true } }),
      tx.tenantSettings.findUnique({ where: { tenantId: q.tenantId } }),
      tx.service.findFirst({ where: { tenantId: q.tenantId, id: q.serviceId, isActive: true } }),
      tx.doctorService.findFirst({ where: { tenantId: q.tenantId, doctorId: q.doctorId, serviceId: q.serviceId, doctor: { isBookable: true } } }),
    ]);
    if (!service) throw NotFound('Service');
    if (!link) throw new AppError('SERVICE_NOT_OFFERED', 'This doctor does not offer this service');
    const tz = tenant.timezone;
    const interval = settings?.slotIntervalMinutes ?? 15;
    const windowDays = settings?.bookingWindowDays ?? 30;
    const notice = q.ignoreNotice ? 0 : settings?.minBookingNoticeMinutes ?? 60;

    const today = localDate(tz);
    const lastDay = DateTime.fromISO(today, { zone: tz }).plus({ days: windowDays }).toISODate()!;
    if (q.date < today || q.date > lastDay) return { slots: [], durationMinutes: service.durationMinutes };

    const dayStart = atLocal(tz, q.date, '00:00');
    const dayEnd = dayStart.plus({ days: 1 });

    const [schedules, exceptions, booked] = await Promise.all([
      tx.doctorSchedule.findMany({
        where: { tenantId: q.tenantId, doctorId: q.doctorId, branchId: q.branchId, weekday: isoWeekday(tz, q.date) },
        orderBy: { startTime: 'asc' },
      }),
      tx.scheduleException.findMany({
        where: { tenantId: q.tenantId, doctorId: q.doctorId, startsAt: { lt: dayEnd.toJSDate() }, endsAt: { gt: dayStart.toJSDate() } },
      }),
      tx.appointment.findMany({
        where: { tenantId: q.tenantId, doctorId: q.doctorId, serviceDate: dateOnly(q.date), status: { in: [...ACTIVE] } },
        select: { startAt: true, endAt: true },
      }),
    ]);

    const busy = [...exceptions.map((e) => [e.startsAt, e.endsAt]), ...booked.map((a) => [a.startAt, a.endAt])] as [Date, Date][];
    const earliest = DateTime.now().plus({ minutes: notice });
    const out: Slot[] = [];
    for (const s of schedules) {
      let t = atLocal(tz, q.date, s.startTime);
      const end = atLocal(tz, q.date, s.endTime);
      while (t.plus({ minutes: service.durationMinutes }) <= end) {
        const st = t.toJSDate();
        const en = t.plus({ minutes: service.durationMinutes }).toJSDate();
        const clash = busy.some(([b0, b1]) => st < b1 && en > b0);
        if (!clash && t >= earliest) out.push({ startAt: st.toISOString(), endAt: en.toISOString(), label: t.toFormat('HH:mm') });
        t = t.plus({ minutes: interval });
      }
    }
    return { slots: out, durationMinutes: service.durationMinutes };
  }

  /** True when [startAt, startAt+duration) is one of the currently offered slots. */
  async isBookable(tx: Tx, q: AvailabilityQuery, startAt: Date): Promise<boolean> {
    const { slots } = await this.slots(tx, q);
    return slots.some((s) => s.startAt === startAt.toISOString());
  }
}
