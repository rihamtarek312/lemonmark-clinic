import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client';
import { env } from '../config/env';

export type Tx = Prisma.TransactionClient;

/**
 * All tenant data access goes through `withTenant(tenantId, fn)`, which opens a transaction and sets
 * `app.tenant_id` so PostgreSQL row-level security restricts every statement to that tenant —
 * even if a query forgets its `tenantId` filter. `asSystem(fn)` is reserved for a few audited
 * cross-tenant paths (auth lookups, platform provisioning).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: env().DATABASE_URL, max: 20 }) });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, opts?: { isolationLevel?: Prisma.TransactionIsolationLevel }): Promise<T> {
    if (!/^[0-9a-f-]{36}$/i.test(tenantId)) throw new Error('Invalid tenant id');
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
        return fn(tx);
      },
      { timeout: 15000, maxWait: 10000, ...opts },
    );
  }

  asSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
        return fn(tx);
      },
      { timeout: 15000, maxWait: 10000 },
    );
  }
}
