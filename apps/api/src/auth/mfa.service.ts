import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type Redis from 'ioredis';
import { PERMISSIONS as P } from '@lm/shared';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../common/redis.module';
import { AppError } from '../common/errors';
import { env } from '../config/env';
import { newSecret, openSecret, otpauthUri, sealSecret, verifyTotp } from './totp';

/**
 * Who must use two-factor login: the platform owner, clinic owners, doctors, and anyone who can manage
 * staff or roles (they could otherwise give themselves owner access). Reception, nurses, accountants
 * and other staff sign in with a password only.
 */
export const MFA_ROLE_KEYS = ['CLINIC_OWNER', 'DOCTOR'];
export const PRIVILEGED_PERMISSIONS: string[] = [P.STAFF_MANAGE, P.ROLE_MANAGE];
const MAX_ATTEMPTS = 5;

@Injectable()
export class MfaService {
  constructor(private readonly db: PrismaService, private readonly jwt: JwtService, @Inject(REDIS) private readonly redis: Redis) {}

  async isPrivileged(userId: string): Promise<boolean> {
    return this.db.asSystem(async (tx) => {
      const u = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { platformRole: true, mfaOptOut: true, memberships: { where: { isActive: true }, select: { role: { select: { key: true, permissions: true } } } } },
      });
      if (u.mfaOptOut && u.platformRole === 'SAAS_OWNER') return false;
      return u.platformRole === 'SAAS_OWNER' || u.memberships.some((m) => MFA_ROLE_KEYS.includes(m.role.key) || m.role.permissions.some((p) => PRIVILEGED_PERMISSIONS.includes(p)));
    });
  }

  setupToken(userId: string) {
    return this.jwt.signAsync({ sub: userId, typ: 'mfa_setup' }, { secret: env().JWT_ACCESS_SECRET, algorithm: 'HS256', expiresIn: 600, audience: 'lm-clinic-mfa', issuer: 'lm-clinic-api' });
  }

  async userFromSetupToken(token: string): Promise<string> {
    try {
      const c = await this.jwt.verifyAsync<{ sub: string; typ: string }>(token, { secret: env().JWT_ACCESS_SECRET, algorithms: ['HS256'], audience: 'lm-clinic-mfa', issuer: 'lm-clinic-api' });
      if (c.typ === 'mfa_setup') return c.sub;
    } catch {
      /* fall through */
    }
    throw new AppError('UNAUTHORIZED', 'Setup session expired; sign in again', 401);
  }

  /** Creates a pending secret (10 min) — only activated after the user proves possession. */
  async beginSetup(userId: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    const secret = newSecret();
    await this.redis.set(`mfa:pending:${userId}`, sealSecret(secret), 'EX', 600);
    return { secret, otpauthUri: otpauthUri(secret, user.email) };
  }

  async completeSetup(userId: string, code: string) {
    const sealed = await this.redis.get(`mfa:pending:${userId}`);
    if (!sealed) throw new AppError('MFA_SETUP_EXPIRED', 'Setup expired; start again', 400);
    await this.limit(userId);
    const counter = verifyTotp(openSecret(sealed), code);
    if (counter === null) throw new AppError('MFA_INVALID', 'The code is incorrect', 401);
    await this.redis.set(`mfa:last:${userId}`, String(counter), 'EX', 120);
    await this.db.user.update({ where: { id: userId }, data: { mfaSecret: sealed, mfaEnabled: true, mfaOptOut: false } });
    await this.redis.del(`mfa:pending:${userId}`, `mfa:attempts:${userId}`);
  }

  /** Verifies a login code with attempt limiting and replay protection. */
  async verifyLogin(userId: string, sealed: string | null, code: string) {
    if (!sealed) throw new AppError('MFA_INVALID', 'The code is incorrect', 401);
    await this.limit(userId);
    const counter = verifyTotp(openSecret(sealed), code);
    const last = Number(await this.redis.get(`mfa:last:${userId}`) ?? -1);
    if (counter === null || counter <= last) throw new AppError('MFA_INVALID', 'The code is incorrect', 401);
    await this.redis.set(`mfa:last:${userId}`, String(counter), 'EX', 120);
    await this.redis.del(`mfa:attempts:${userId}`);
  }

  private async limit(userId: string) {
    const n = await this.redis.incr(`mfa:attempts:${userId}`);
    if (n === 1) await this.redis.expire(`mfa:attempts:${userId}`, 900);
    if (n > MAX_ATTEMPTS) throw new AppError('RATE_LIMITED', 'Too many attempts; try again in 15 minutes', 429);
  }
}
