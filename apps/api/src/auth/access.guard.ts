import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ACCESS_KEY, AccessRule, AuthedRequest } from '../common/auth-context';
import { AppError, Forbidden } from '../common/errors';
import { TokensService } from './tokens.service';
import { TenantAccessService } from './tenant-access.service';

/**
 * Global guard. Every route must declare an access rule; undecorated routes are denied
 * (fail closed). Tenant is resolved from X-Tenant-Id but ONLY accepted after verifying an
 * active membership (staff) or patient record (patient) in that tenant.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly access: TenantAccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true; // websocket auth handled in gateway handshake
    const rule = this.reflector.getAllAndOverride<AccessRule>(ACCESS_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!rule) throw Forbidden('Route has no access rule');
    if (rule.type === 'public') return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers['authorization'];
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new AppError('UNAUTHORIZED', 'Missing bearer token', 401);
    const principal = await this.tokens.verifyAccess(token);
    req.principal = principal;

    if (rule.type === 'platform') {
      if (principal.kind !== 'staff' || principal.platformRole !== 'SAAS_OWNER') throw Forbidden();
      return true;
    }

    if (rule.type === 'staff-any') {
      if (principal.kind !== 'staff') throw Forbidden();
      return true;
    }

    const tenantHeader = req.headers['x-tenant-id'];
    const tenantId = typeof tenantHeader === 'string' ? tenantHeader : null;

    if (rule.type === 'staff') {
      if (principal.kind !== 'staff') throw Forbidden();
      if (!tenantId) throw new AppError('TENANT_REQUIRED', 'X-Tenant-Id header is required', 400);
      const t = await this.access.staffContext(principal.userId, tenantId);
      const missing = rule.permissions.filter((p) => !t.permissions.has(p));
      if (missing.length) throw Forbidden(`Missing permission: ${missing.join(', ')}`);
      req.tenant = t;
      return true;
    }

    if (rule.type === 'patient') {
      if (principal.kind !== 'patient') throw Forbidden();
      if (!rule.tenant) return true;
      if (!tenantId) throw new AppError('TENANT_REQUIRED', 'X-Tenant-Id header is required', 400);
      req.tenant = await this.access.patientContext(principal.accountId, tenantId);
      return true;
    }
    throw Forbidden();
  }
}
