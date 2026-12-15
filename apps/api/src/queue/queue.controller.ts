import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from 'zod/v4';
import { PERMISSIONS as P } from '@lm/shared';
import { CurrentPrincipal, CurrentTenant, Principal, Staff, TenantContext } from '../common/auth-context';
import { ApiZodBody, ApiZodQuery, ZBody, ZQuery, zDate, zUuid } from '../common/zod';
import { QueueService } from './queue.service';

const Action = z.object({
  action: z.enum(['CALL', 'RECALL', 'START', 'COMPLETE', 'SKIP', 'RESTORE', 'NO_SHOW', 'CANCEL']),
  reason: z.string().max(300).optional(),
});
const Control = z.object({ paused: z.boolean().optional(), delayMinutes: z.number().int().min(0).max(600).optional() }).refine((v) => v.paused !== undefined || v.delayMinutes !== undefined, 'Nothing to change');
const WalkIn = z.object({ patientId: zUuid, doctorId: zUuid, branchId: zUuid, serviceId: zUuid });
const Prioritize = z.object({ reason: z.string().min(3).max(300) });
const Reorder = z.object({ beforeTicketId: zUuid });
const ViewQuery = z.object({ date: zDate.optional() });

@ApiTags('queue')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('queue')
export class QueueController {
  constructor(private readonly queue: QueueService) {}

  @Staff(P.QUEUE_READ)
  @Get('doctors/:doctorId')
  @ApiZodQuery(ViewQuery)
  view(@CurrentTenant() t: TenantContext, @Param('doctorId', ParseUUIDPipe) doctorId: string, @ZQuery(ViewQuery) q: z.infer<typeof ViewQuery>) {
    return this.queue.staffView(t.tenantId, doctorId, q.date);
  }

  @Staff(P.QUEUE_OPERATE)
  @Post('check-in/:appointmentId')
  checkIn(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('appointmentId', ParseUUIDPipe) id: string) {
    return this.queue.checkIn(t.tenantId, id, p);
  }

  @Staff(P.QUEUE_OPERATE, P.PATIENT_REGISTER)
  @Post('walk-in')
  @ApiZodBody(WalkIn)
  walkIn(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @ZBody(WalkIn) b: z.infer<typeof WalkIn>) {
    return this.queue.walkIn(t.tenantId, b, p);
  }

  @Staff(P.QUEUE_OPERATE)
  @Post('doctors/:doctorId/call-next')
  @HttpCode(200)
  callNext(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('doctorId', ParseUUIDPipe) doctorId: string) {
    return this.queue.callNext(t.tenantId, doctorId, p);
  }

  @Staff(P.QUEUE_OPERATE)
  @Post('tickets/:ticketId/action')
  @HttpCode(200)
  @ApiZodBody(Action)
  act(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('ticketId', ParseUUIDPipe) id: string, @ZBody(Action) b: z.infer<typeof Action>) {
    return this.queue.act(t.tenantId, id, b.action, p, b.reason);
  }

  @Staff(P.QUEUE_CONTROL)
  @Post('doctors/:doctorId/control')
  @HttpCode(204)
  @ApiZodBody(Control)
  control(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('doctorId', ParseUUIDPipe) doctorId: string, @ZBody(Control) b: z.infer<typeof Control>) {
    return this.queue.control(t.tenantId, doctorId, b, p);
  }

  @Staff(P.QUEUE_PRIORITIZE)
  @Post('tickets/:ticketId/prioritize')
  @HttpCode(204)
  @ApiZodBody(Prioritize)
  prioritize(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('ticketId', ParseUUIDPipe) id: string, @ZBody(Prioritize) b: z.infer<typeof Prioritize>) {
    return this.queue.prioritize(t.tenantId, id, b.reason, p);
  }

  @Staff(P.QUEUE_REORDER)
  @Post('tickets/:ticketId/reorder')
  @HttpCode(204)
  @ApiZodBody(Reorder)
  reorder(@CurrentTenant() t: TenantContext, @CurrentPrincipal() p: Principal, @Param('ticketId', ParseUUIDPipe) id: string, @ZBody(Reorder) b: z.infer<typeof Reorder>) {
    return this.queue.reorder(t.tenantId, id, b.beforeTicketId, p);
  }
}
