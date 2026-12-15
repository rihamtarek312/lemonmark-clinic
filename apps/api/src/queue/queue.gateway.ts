import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod/v4';
import { PERMISSIONS } from '@lm/shared';
import { TokensService } from '../auth/tokens.service';
import { TenantAccessService } from '../auth/tenant-access.service';
import type { Principal } from '../common/auth-context';
import { PrismaService } from '../prisma/prisma.service';
import { localDate } from '../common/time';
import { QueueViewsService, LineModel } from './queue-views.service';

const rooms = {
  staff: (t: string, d: string, date: string) => `staff:${t}:${d}:${date}`,
  public: (t: string, d: string, date: string) => `public:${t}:${d}:${date}`,
  patient: (t: string, p: string) => `patient:${t}:${p}`,
};

const StaffSub = z.object({ tenantId: z.string().uuid(), doctorId: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
const PatientSub = z.object({ tenantId: z.string().uuid() });
const PublicSub = z.object({ slug: z.string().min(1).max(80), doctorId: z.string().uuid() });

/**
 * Real-time queue channel. Room membership is granted only after the same checks as the REST API:
 * staff need an active membership with queue.read in that tenant; patients only ever join their own
 * room; the public display room receives ticket numbers only.
 */
@WebSocketGateway({ namespace: '/queue', cors: { origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(','), credentials: true } })
export class QueueGateway implements OnGatewayInit {
  private readonly logger = new Logger('QueueGateway');
  @WebSocketServer() server!: Server;

  constructor(
    private readonly tokens: TokensService,
    private readonly access: TenantAccessService,
    private readonly views: QueueViewsService,
    private readonly db: PrismaService,
  ) {}

  afterInit(server: Server) {
    server.use(async (socket, next) => {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(); // anonymous sockets may only join public display rooms
      try {
        socket.data.principal = await this.tokens.verifyAccess(token);
        next();
      } catch {
        next(new Error('UNAUTHORIZED'));
      }
    });
  }

  private parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
    const r = schema.safeParse(body);
    if (!r.success) throw new WsException('VALIDATION_FAILED');
    return r.data;
  }

  @SubscribeMessage('staff:subscribe')
  async staffSubscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    const p = socket.data.principal as Principal | undefined;
    if (p?.kind !== 'staff') throw new WsException('FORBIDDEN');
    const q = this.parse(StaffSub, body);
    const ctx = await this.access.staffContext(p.userId, q.tenantId).catch(() => null);
    if (!ctx?.permissions.has(PERMISSIONS.QUEUE_READ)) throw new WsException('FORBIDDEN');
    const date = q.date ?? (await this.today(q.tenantId));
    for (const r of socket.rooms) if (r.startsWith('staff:')) await socket.leave(r);
    await socket.join(rooms.staff(q.tenantId, q.doctorId, date));
    const m = await this.views.withTenant(q.tenantId, (tx) => this.views.load(tx, q.tenantId, q.doctorId, date));
    return this.views.staff(m); // delivered as the acknowledgement
  }

  @SubscribeMessage('patient:subscribe')
  async patientSubscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    const p = socket.data.principal as Principal | undefined;
    if (p?.kind !== 'patient') throw new WsException('FORBIDDEN');
    const q = this.parse(PatientSub, body);
    const ctx = await this.access.patientContext(p.accountId, q.tenantId).catch(() => null);
    if (!ctx?.patientId) throw new WsException('FORBIDDEN');
    await socket.join(rooms.patient(q.tenantId, ctx.patientId));
    return { ok: true, patientId: ctx.patientId };
  }

  @SubscribeMessage('public:subscribe')
  async publicSubscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    const q = this.parse(PublicSub, body);
    const tenant = await this.db.tenant.findUnique({ where: { slug: q.slug }, select: { id: true, timezone: true, status: true } });
    if (!tenant || tenant.status !== 'ACTIVE') throw new WsException('NOT_FOUND');
    const date = localDate(tenant.timezone);
    await socket.join(rooms.public(tenant.id, q.doctorId, date));
    const m = await this.views.withTenant(tenant.id, (tx) => this.views.load(tx, tenant.id, q.doctorId, date));
    return this.views.public(m);
  }

  private async today(tenantId: string) {
    const t = await this.db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } });
    return localDate(t.timezone);
  }

  /** Fan out one queue change to staff, public display and each affected patient. */
  publish(tenantId: string, m: LineModel) {
    if (!this.server) return;
    this.server.to(rooms.staff(tenantId, m.doctorId, m.serviceDate)).emit('staff:queue', this.views.staff(m));
    this.server.to(rooms.public(tenantId, m.doctorId, m.serviceDate)).emit('public:queue', this.views.public(m));
    for (const t of [...m.line, ...m.others]) {
      const v = this.views.patient(m, t.id);
      if (v) this.server.to(rooms.patient(tenantId, t.patientId)).emit('patient:queue', v);
    }
  }
}
