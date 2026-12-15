import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { env } from '../config/env';
import type { Principal } from '../common/auth-context';
import { AppError } from '../common/errors';
import type { AuthTokens } from '@lm/shared';

interface AccessClaims {
  sub: string;
  typ: 'staff' | 'patient';
  plat?: 'SAAS_OWNER';
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

@Injectable()
export class TokensService {
  constructor(private readonly jwt: JwtService, private readonly db: PrismaService) {}

  async verifyAccess(token: string): Promise<Principal> {
    try {
      const c = await this.jwt.verifyAsync<AccessClaims>(token, {
        secret: env().JWT_ACCESS_SECRET,
        algorithms: ['HS256'],
        audience: 'lm-clinic',
        issuer: 'lm-clinic-api',
      });
      if (c.typ === 'staff') return { kind: 'staff', userId: c.sub, platformRole: c.plat ?? 'NONE' };
      if (c.typ === 'patient') return { kind: 'patient', accountId: c.sub };
    } catch {
      /* fall through */
    }
    throw new AppError('UNAUTHORIZED', 'Invalid or expired token', 401);
  }

  async issue(p: Principal, familyId: string = randomUUID()): Promise<AuthTokens> {
    const claims: AccessClaims =
      p.kind === 'staff'
        ? { sub: p.userId, typ: 'staff', ...(p.platformRole === 'SAAS_OWNER' ? { plat: 'SAAS_OWNER' as const } : {}) }
        : { sub: p.accountId, typ: 'patient' };
    const ttl = env().ACCESS_TOKEN_TTL_SECONDS;
    const accessToken = await this.jwt.signAsync(claims, {
      secret: env().JWT_ACCESS_SECRET,
      algorithm: 'HS256',
      expiresIn: ttl,
      audience: 'lm-clinic',
      issuer: 'lm-clinic-api',
    });
    const refreshToken = randomBytes(48).toString('base64url');
    await this.db.refreshToken.create({
      data: {
        tokenHash: sha256(refreshToken),
        familyId,
        userId: p.kind === 'staff' ? p.userId : null,
        patientAccountId: p.kind === 'patient' ? p.accountId : null,
        expiresAt: new Date(Date.now() + env().REFRESH_TOKEN_TTL_DAYS * 86400_000),
      },
    });
    return { accessToken, refreshToken, expiresIn: ttl };
  }

  /** Rotating refresh tokens. Re-use of an already-rotated token revokes the whole family. */
  async rotate(refreshToken: string): Promise<AuthTokens> {
    const row = await this.db.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!row || row.expiresAt < new Date()) throw new AppError('UNAUTHORIZED', 'Invalid refresh token', 401);
    if (row.revokedAt) {
      await this.db.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new AppError('UNAUTHORIZED', 'Refresh token reuse detected', 401);
    }
    const revoked = await this.db.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (revoked.count !== 1) throw new AppError('UNAUTHORIZED', 'Invalid refresh token', 401);
    if (row.userId) {
      if (!row.user?.isActive) throw new AppError('UNAUTHORIZED', 'Account disabled', 401);
      return this.issue({ kind: 'staff', userId: row.userId, platformRole: row.user.platformRole }, row.familyId);
    }
    return this.issue({ kind: 'patient', accountId: row.patientAccountId! }, row.familyId);
  }

  async revoke(refreshToken: string) {
    await this.db.refreshToken.updateMany({ where: { tokenHash: sha256(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
