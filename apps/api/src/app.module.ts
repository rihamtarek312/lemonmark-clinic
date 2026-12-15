import { BullModule } from '@nestjs/bullmq';
import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { env } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';
import { RedisModule } from './common/redis.module';
import { AuditModule } from './audit/audit.service';
import { NotificationsModule } from './notifications/notifications.module';
import { AllExceptionsFilter } from './common/errors';
import { Public } from './common/auth-context';
import { AccessGuard } from './auth/access.guard';
import { TokensService } from './auth/tokens.service';
import { TenantAccessService } from './auth/tenant-access.service';
import { OtpService } from './auth/otp.service';
import { MfaService } from './auth/mfa.service';
import { AuthController } from './auth/auth.controller';
import { PlatformController } from './platform/platform.controller';
import { PlatformAdminController } from './platform/platform-admin.controller';
import { ClinicController } from './clinic/clinic.controller';
import { ClinicAdminController } from './clinic/clinic-admin.controller';
import { PublicController } from './public/public.controller';
import { PublicTrackController } from './public/public-track.controller';
import { AvailabilityService } from './booking/availability.service';
import { AppointmentsService } from './booking/appointments.service';
import { AppointmentsController } from './booking/appointments.controller';
import { PatientsController } from './patients/patients.controller';
import { PatientPortalController } from './patient-portal/patient-portal.controller';
import { QueueViewsService } from './queue/queue-views.service';
import { QueueGateway } from './queue/queue.gateway';
import { QueueService } from './queue/queue.service';
import { QueueController } from './queue/queue.controller';
import { ClinicalController } from './clinical/clinical.controller';
import { PregnancyController } from './specialty/pregnancy.controller';
import { IvfController } from './specialty/ivf.controller';
import { FinanceController } from './finance/finance.controller';
import { CrmController } from './crm/crm.controller';
import { SurgeriesController } from './clinical/surgeries.controller';

@ApiTags('health')
@Controller('health')
class HealthController {
  constructor(private readonly db: PrismaService) {}
  @Public()
  @Get()
  async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
}

const redisUrl = new URL(env().REDIS_URL);

@Module({
  imports: [
    PrismaModule,
    RedisModule,
    AuditModule,
    JwtModule.register({}),
    // IP throttling (per-route limits on auth endpoints). Skipped in automated tests, which exercise
    // the Redis-backed OTP limits directly. Use Redis storage when running more than one API instance.
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 300 }], skipIf: () => env().NODE_ENV === 'test' }),
    BullModule.forRoot({
      connection: { host: redisUrl.hostname, port: Number(redisUrl.port || 6379), username: redisUrl.username || undefined, password: decodeURIComponent(redisUrl.password) || undefined, family: 0 },
      prefix: 'lm',
    }),
    NotificationsModule,
  ],
  controllers: [
    HealthController, AuthController, PlatformController, PlatformAdminController, ClinicController, ClinicAdminController, PublicController, PublicTrackController,
    AppointmentsController, PatientsController, PatientPortalController, QueueController, ClinicalController, PregnancyController, IvfController, FinanceController, CrmController, SurgeriesController,
  ],
  providers: [
    TokensService, TenantAccessService, OtpService, MfaService, AvailabilityService, AppointmentsService,
    QueueViewsService, QueueGateway, QueueService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
