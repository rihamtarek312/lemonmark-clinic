import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zUuid } from '../common/zod';
import { AppointmentsService } from './appointments.service';
import { AvailabilityService } from './availability.service';
import { PrismaService } from '../prisma/prisma.service';

const StaffBook = z.object({
  branchId: zUuid, doctorId: zUuid, serviceId: zUuid, patientId: zUuid,
  startAt: z.string().datetime({ offset: true }),
  source: z.enum(['RECEPTION', 'CALL_CENTER', 'WALK_IN']).default('RECEPTION'),
  paymentMethod: z.enum(['CLINIC', 'ONLINE']).default('CLINIC'),
  notes: z.string().max(500).optional(),
});
const ListQuery = z.object({
  date: zDate.optional(), doctorId: zUuid.optional(), patientId: zUuid.optional(),
  status: z.enum(['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'RESCHEDULED']).optional(),
});
const Cancel = z.object({ reason: z.string().max(300).optional() });
const Reschedule = z.object({ startAt: z.string().datetime({ offset: true }) });
const SlotsQuery = z.object({ branchId: zUuid, doctorId: zUuid, serviceId: zUuid, date: zDate });
const WaitingAdd = z.object({ patientId: zUuid, doctorId: zUuid, serviceId: zUuid, desiredDate: zDate });
const WaitingQuery = z.object({ date: zDate.optional() });

@ApiTags('appointments (staff)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appts: AppointmentsService, private readonly availability: AvailabilityService, private readonly db: PrismaService) {}

  @Staff(P.APPOINTMENT_READ)
  @Get()
  @ApiZodQuery(ListQuery)
  list(@CurrentTenant() t: TenantContext, @ZQuery(ListQuery) q: z.infer<typeof ListQuery>) {
    return this.appts.list(t.tenantId, q, t.permissions.has(P.PATIENT_DEMOGRAPHICS_READ));
  }

  @Staff(P.APPOINTMENT_READ)
  @Get('slots')
  @ApiZodQuery(SlotsQuery)
  slots(@CurrentTenant() t: TenantContext, @ZQuery(SlotsQuery) q: z.infer<typeof SlotsQuery>) {
    return this.db.withTenant(t.tenantId, (tx) => this.availability.slots(tx, { tenantId: t.tenantId, ...q, ignoreNotice: true }));
  }

  @Staff(P.APPOINTMENT_MANAGE)
  @Post()
  @ApiZodBody(StaffBook)
  book(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(StaffBook) b: z.infer<typeof StaffBook>) {
    return this.appts.book(t.tenantId, b, p, { staff: true });
  }

  /** Reception confirms a website request after calling the patient. */
  @Staff(P.APPOINTMENT_MANAGE)
  @Post(':id/confirm')
  @HttpCode(200)
  confirm(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.appts.confirm(t.tenantId, id, p);
  }

  @Staff(P.APPOINTMENT_MANAGE)
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiZodBody(Cancel)
  cancel(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Cancel) b: z.infer<typeof Cancel>) {
    return this.appts.cancel(t.tenantId, id, p, b.reason);
  }

  @Staff(P.APPOINTMENT_MANAGE)
  @Post(':id/reschedule')
  @HttpCode(200)
  @ApiZodBody(Reschedule)
  reschedule(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @ZBody(Reschedule) b: z.infer<typeof Reschedule>) {
    return this.appts.reschedule(t.tenantId, id, b.startAt, p);
  }

  @Staff(P.APPOINTMENT_MANAGE)
  @Post('waiting-list')
  @ApiZodBody(WaitingAdd)
  addWaiting(@CurrentTenant() t: TenantContext, @ZBody(WaitingAdd) b: z.infer<typeof WaitingAdd>) {
    return this.appts.addToWaitingList(t.tenantId, b);
  }

  @Staff(P.APPOINTMENT_READ, P.PATIENT_DEMOGRAPHICS_READ)
  @Get('waiting-list')
  @ApiZodQuery(WaitingQuery)
  waiting(@CurrentTenant() t: TenantContext, @ZQuery(WaitingQuery) q: z.infer<typeof WaitingQuery>) {
    return this.appts.waitingList(t.tenantId, q.date);
  }
}
