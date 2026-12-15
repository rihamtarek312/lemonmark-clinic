import { createParamDecorator, ExecutionContext, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { Permission } from '@lm/shared';

export type Principal =
  | { kind: 'staff'; userId: string; platformRole: 'NONE' | 'SAAS_OWNER' }
  | { kind: 'patient'; accountId: string };

export interface TenantContext {
  tenantId: string;
  /** staff only */
  membershipId?: string;
  roleKey?: string;
  permissions: Set<string>;
  branchIds: string[];
  /** patient only — the patient's record inside this tenant */
  patientId?: string;
}

export interface AuthedRequest {
  principal?: Principal;
  tenant?: TenantContext;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
}

export type AccessRule =
  | { type: 'public' }
  | { type: 'staff'; permissions: Permission[] }
  | { type: 'staff-any' }
  | { type: 'platform' }
  | { type: 'patient'; tenant: boolean };

export const ACCESS_KEY = 'lm:access';

/** No authentication. Only for public booking data and auth entry points. */
export const Public = () => SetMetadata(ACCESS_KEY, { type: 'public' } satisfies AccessRule);
/** Staff of the tenant named in the X-Tenant-Id header, holding ALL listed permissions. */
export const Staff = (...permissions: Permission[]) =>
  SetMetadata(ACCESS_KEY, { type: 'staff', permissions } satisfies AccessRule);
/** Any signed-in staff user, no tenant (e.g. listing own memberships). */
export const StaffAny = () => SetMetadata(ACCESS_KEY, { type: 'staff-any' } satisfies AccessRule);
/** Platform (SaaS owner) administration. Never grants access to tenant clinical data. */
export const PlatformOwner = () => SetMetadata(ACCESS_KEY, { type: 'platform' } satisfies AccessRule);
/** Authenticated patient; with tenant=true the X-Tenant-Id header must be a clinic she belongs to. */
export const PatientAuth = (opts: { tenant: boolean } = { tenant: true }) =>
  SetMetadata(ACCESS_KEY, { type: 'patient', tenant: opts.tenant } satisfies AccessRule);

export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.principal) throw new UnauthorizedException();
  return req.principal;
});

export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext): TenantContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.tenant) throw new UnauthorizedException();
  return req.tenant;
});

export function staffUserId(p: Principal): string | null {
  return p.kind === 'staff' ? p.userId : null;
}
