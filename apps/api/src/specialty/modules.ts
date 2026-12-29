import type { Tx } from '../prisma/prisma.service';
import { AppError } from '../common/errors';

/** Feature-flag gate: a module must be enabled for the clinic's subscription. */
export async function requireModule(tx: Tx, tenantId: string, key: 'pregnancy' | 'ivf' | 'emr' | 'finance' | 'crm' | 'surgeries') {
  const f = await tx.featureFlag.findFirst({ where: { tenantId, key, enabled: true } });
  if (!f) throw new AppError('MODULE_DISABLED', `The ${key} module is not enabled for this clinic`, 403);
}

export const userIdOf = (p: { kind: string; userId?: string }) => (p.kind === 'staff' && p.userId ? p.userId : '');
