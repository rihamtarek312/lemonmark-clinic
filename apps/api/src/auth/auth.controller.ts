import { Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import * as argon2 from 'argon2';
import { z } from 'zod/v4';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthedRequest, CurrentPrincipal, Principal, Public, StaffAny } from '../common/auth-context';
import { AppError, Forbidden } from '../common/errors';
import { ApiZodBody, ZBody, zPhone } from '../common/zod';
import { OtpService } from './otp.service';
import { TokensService } from './tokens.service';
import { MfaService } from './mfa.service';
import { mfaEnforced } from '../config/env';

const StaffLogin = z.object({ email: z.string().email().toLowerCase(), password: z.string().min(1).max(200), totp: z.string().regex(/^\d{6}$/).optional() });
const MfaSetup = z.object({ setupToken: z.string().min(20) });
const MfaDisable = z.object({ password: z.string().min(1).max(200), code: z.string().regex(/^\d{6}$/).optional() });
const MfaEnable = z.object({ setupToken: z.string().min(20), code: z.string().regex(/^\d{6}$/) });
const Refresh = z.object({ refreshToken: z.string().min(20) });
const OtpRequest = z.object({ phone: zPhone });
const OtpVerify = z.object({ phone: zPhone, code: z.string().regex(/^\d{6}$/) });

// Verified against when the email does not exist, so response time does not reveal valid emails.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= argon2.hash('timing-equaliser-not-a-password'));

const ipOf = (req: AuthedRequest) => req.ip ?? 'unknown';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly db: PrismaService,
    private readonly tokens: TokensService,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
    private readonly mfa: MfaService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('staff/login')
  @HttpCode(200)
  @ApiZodBody(StaffLogin)
  async staffLogin(@ZBody(StaffLogin) body: z.infer<typeof StaffLogin>, @Req() req: AuthedRequest) {
    const user = await this.db.user.findUnique({ where: { email: body.email } });
    const ok = await argon2.verify(user?.passwordHash ?? (await getDummyHash()), body.password).catch(() => false);
    if (!user || !ok || !user.isActive) {
      await this.db.asSystem((tx) =>
        this.audit.record(tx, { tenantId: null, actor: { kind: 'system' }, action: 'auth.login_failed', entityType: 'User', entityId: user?.id, ip: ipOf(req) }),
      );
      throw new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect', 401);
    }
    if (user.mfaEnabled) {
      if (!body.totp) throw new AppError('MFA_REQUIRED', 'Enter the 6-digit code from your authenticator app', 401);
      try {
        await this.mfa.verifyLogin(user.id, user.mfaSecret, body.totp);
      } catch (e) {
        await this.db.asSystem((tx) =>
          this.audit.record(tx, { tenantId: null, actor: { kind: 'system' }, action: 'auth.mfa_failed', entityType: 'User', entityId: user.id, ip: ipOf(req) }),
        );
        throw e;
      }
    } else if (mfaEnforced() && (await this.mfa.isPrivileged(user.id))) {
      // Privileged accounts must enrol before receiving any session.
      return { mfaEnrollmentRequired: true, setupToken: await this.mfa.setupToken(user.id) };
    }
    return this.completeLogin(user.id, user.platformRole, req);
  }

  private async completeLogin(userId: string, platformRole: 'NONE' | 'SAAS_OWNER', req: AuthedRequest) {
    const principal: Principal = { kind: 'staff', userId, platformRole };
    const tokens = await this.tokens.issue(principal);
    await this.db.asSystem(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
      await this.audit.record(tx, { tenantId: null, actor: principal, action: 'auth.login', entityType: 'User', entityId: userId, ip: ipOf(req) });
    });
    return { ...tokens, profile: await this.staffProfile(userId) };
  }

  /** Step 1 of MFA enrolment: returns a new secret + otpauth URI (shown as a QR code). */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mfa/setup')
  @HttpCode(200)
  @ApiZodBody(MfaSetup)
  async mfaSetup(@ZBody(MfaSetup) b: z.infer<typeof MfaSetup>) {
    return this.mfa.beginSetup(await this.mfa.userFromSetupToken(b.setupToken));
  }

  /** Step 2: confirm a code from the app; enables MFA and completes sign-in. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mfa/enable')
  @HttpCode(200)
  @ApiZodBody(MfaEnable)
  async mfaEnable(@ZBody(MfaEnable) b: z.infer<typeof MfaEnable>, @Req() req: AuthedRequest) {
    const userId = await this.mfa.userFromSetupToken(b.setupToken);
    await this.mfa.completeSetup(userId, b.code);
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    await this.db.asSystem((tx) => this.audit.record(tx, { tenantId: null, actor: { kind: 'staff', userId, platformRole: user.platformRole }, action: 'auth.mfa_enabled', entityType: 'User', entityId: userId, ip: ipOf(req) }));
    return this.completeLogin(userId, user.platformRole, req);
  }

  /**
   * The platform owner can turn the verification code off for their own account only.
   * Requires the password and a current code; doctors and other required roles cannot.
   */
  @StaffAny()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('mfa/disable')
  @HttpCode(200)
  @ApiZodBody(MfaDisable)
  async mfaDisable(@CurrentPrincipal() p: Principal, @ZBody(MfaDisable) b: z.infer<typeof MfaDisable>, @Req() req: AuthedRequest) {
    if (p.kind !== 'staff') throw Forbidden();
    const user = await this.db.user.findUniqueOrThrow({ where: { id: p.userId } });
    if (user.platformRole !== 'SAAS_OWNER') throw new AppError('MFA_REQUIRED_FOR_ROLE', 'Two-factor login is required for this account', 403);
    if (!(await argon2.verify(user.passwordHash, b.password).catch(() => false))) throw new AppError('INVALID_CREDENTIALS', 'Password is incorrect', 401);
    if (user.mfaEnabled) await this.mfa.verifyLogin(user.id, user.mfaSecret, b.code ?? '');
    await this.db.asSystem(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { mfaEnabled: false, mfaSecret: null, mfaOptOut: true } });
      await this.audit.record(tx, { tenantId: null, actor: p, action: 'auth.mfa_disabled', entityType: 'User', entityId: user.id, ip: ipOf(req) });
    });
    return { mfaEnabled: false };
  }

  /** Voluntary enrolment for any signed-in staff member. */
  @StaffAny()
  @ApiBearerAuth()
  @Post('mfa/setup-token')
  @HttpCode(200)
  async mfaSetupToken(@CurrentPrincipal() p: Principal) {
    if (p.kind !== 'staff') throw Forbidden();
    return { setupToken: await this.mfa.setupToken(p.userId) };
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @ApiZodBody(Refresh)
  refresh(@ZBody(Refresh) body: z.infer<typeof Refresh>) {
    return this.tokens.rotate(body.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiZodBody(Refresh)
  async logout(@ZBody(Refresh) body: z.infer<typeof Refresh>) {
    await this.tokens.revoke(body.refreshToken);
  }

  @ApiBearerAuth()
  @StaffAny()
  @Get('me')
  async me(@CurrentPrincipal() p: Principal) {
    if (p.kind !== 'staff') throw Forbidden();
    return this.staffProfile(p.userId);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('patient/otp/request')
  @HttpCode(200)
  @ApiZodBody(OtpRequest)
  requestOtp(@ZBody(OtpRequest) body: z.infer<typeof OtpRequest>, @Req() req: AuthedRequest) {
    return this.otp.request(body.phone, ipOf(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('patient/otp/verify')
  @HttpCode(200)
  @ApiZodBody(OtpVerify)
  async verifyOtp(@ZBody(OtpVerify) body: z.infer<typeof OtpVerify>, @Req() req: AuthedRequest) {
    await this.otp.verify(body.phone, body.code);
    const account = await this.db.patientAccount.upsert({ where: { phone: body.phone }, update: {}, create: { phone: body.phone } });
    const principal: Principal = { kind: 'patient', accountId: account.id };
    await this.db.asSystem((tx) =>
      this.audit.record(tx, { tenantId: null, actor: principal, action: 'auth.patient_login', entityType: 'PatientAccount', entityId: account.id, ip: ipOf(req) }),
    );
    return { ...(await this.tokens.issue(principal)), accountId: account.id };
  }

  /** Memberships are listed across tenants for the signed-in user only (audited system path). */
  private async staffProfile(userId: string) {
    return this.db.asSystem(async (tx) => {
      const u = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true, email: true, fullName: true, platformRole: true, mfaEnabled: true,
          memberships: {
            where: { isActive: true, tenant: { status: { not: 'ARCHIVED' } } },
            select: {
              tenantId: true, branchIds: true,
              tenant: { select: { slug: true, nameAr: true, nameEn: true, brandPrimary: true, brandSecondary: true, publicBackground: true, setupCompletedAt: true, status: true } },
              role: { select: { key: true, nameAr: true, nameEn: true, permissions: true } },
              doctor: { select: { id: true } },
            },
          },
        },
      });
      return {
        id: u.id, email: u.email, fullName: u.fullName, platformRole: u.platformRole, mfaEnabled: u.mfaEnabled,
        // Active clinics first, so the dashboard opens on one that is running (a suspended one stays reachable from the clinic switcher).
        memberships: [...u.memberships].sort((x, y) => Number(x.tenant.status !== 'ACTIVE') - Number(y.tenant.status !== 'ACTIVE')).map((m) => ({
          tenantId: m.tenantId,
          tenant: { slug: m.tenant.slug, name: { ar: m.tenant.nameAr, en: m.tenant.nameEn }, brandPrimary: m.tenant.brandPrimary, brandSecondary: m.tenant.brandSecondary, background: m.tenant.publicBackground, setupCompleted: !!m.tenant.setupCompletedAt },
          role: { key: m.role.key, name: { ar: m.role.nameAr, en: m.role.nameEn } },
          permissions: m.role.permissions,
          branchIds: m.branchIds,
          doctorId: m.doctor?.id ?? null,
        })),
      };
    });
  }
}
