import { Global, Injectable, Module } from '@nestjs/common';
import type { Tx } from '../prisma/prisma.service';
import type { Principal } from '../common/auth-context';

export interface AuditEntry {
  tenantId: string | null;
  actor: Principal | { kind: 'system' };
  action: string;
  entityType: string;
  entityId?: string | null;
  /** Identifiers and non-clinical facts only. Never clinical content, OTPs, passwords or tokens. */
  metadata?: Record<string, unknown>;
  ip?: string;
}

const FORBIDDEN_KEYS = /password|token|otp|code|secret|diagnos|note|clinical/i;

@Injectable()
export class AuditService {
  /** Writes inside the caller's transaction so the audit record commits atomically with the change. */
  async record(tx: Tx, e: AuditEntry) {
    const metadata = e.metadata ? Object.fromEntries(Object.entries(e.metadata).filter(([k]) => !FORBIDDEN_KEYS.test(k))) : undefined;
    await tx.auditLog.create({
      data: {
        tenantId: e.tenantId,
        actorType: e.actor.kind === 'staff' ? 'USER' : e.actor.kind === 'patient' ? 'PATIENT' : 'SYSTEM',
        actorId: e.actor.kind === 'staff' ? e.actor.userId : e.actor.kind === 'patient' ? e.actor.accountId : null,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId ?? null,
        metadata: metadata as any,
        ip: e.ip ?? null,
      },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
