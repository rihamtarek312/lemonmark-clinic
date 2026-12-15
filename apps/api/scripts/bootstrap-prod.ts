/**
 * Production bootstrap, run before each deploy (Railway pre-deploy command).
 *  1. Creates/updates the non-superuser application role `clinic_app` (RLS applies to it).
 *  2. Applies migrations.
 *  3. Ensures subscription plans exist.
 *  4. Creates the first SaaS owner from BOOTSTRAP_OWNER_EMAIL / BOOTSTRAP_OWNER_PASSWORD (only if missing).
 * Never prints secrets. Never creates demo data.
 */
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import * as argon2 from 'argon2';
import { Client } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

async function main() {
  const url = process.env.DATABASE_MIGRATION_URL;
  const appPassword = process.env.APP_DB_PASSWORD;
  if (!url) throw new Error('DATABASE_MIGRATION_URL is required');
  if (!appPassword || appPassword.length < 20) throw new Error('APP_DB_PASSWORD (20+ chars) is required');

  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const exists = (await c.query(`SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app'`)).rowCount;
    const pw = c.escapeLiteral(appPassword);
    await c.query(exists
      ? `ALTER ROLE clinic_app WITH LOGIN PASSWORD ${pw} NOSUPERUSER NOBYPASSRLS`
      : `CREATE ROLE clinic_app LOGIN PASSWORD ${pw} NOSUPERUSER NOBYPASSRLS`);
    console.log(exists ? 'app role updated' : 'app role created');
  } finally {
    await c.end();
  }

  execFileSync(process.execPath, ['-r', 'ts-node/register/transpile-only', join(__dirname, 'migrate.ts')], { stdio: 'inherit' });

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const plans = [
      { code: 'starter', nameEn: 'Starter', nameAr: 'المبتدئ', priceEgp: 2500, maxDoctors: 1, maxBranches: 1, maxStaff: 6, modules: ['booking', 'queue'] },
      { code: 'clinic', nameEn: 'Clinic', nameAr: 'العيادة', priceEgp: 6000, maxDoctors: 3, maxBranches: 2, maxStaff: 20, modules: ['booking', 'queue', 'emr', 'pregnancy', 'finance', 'crm'] },
      { code: 'fertility', nameEn: 'Fertility Center', nameAr: 'مركز الخصوبة', priceEgp: 15000, maxDoctors: 10, maxBranches: 5, maxStaff: 60, modules: ['booking', 'queue', 'emr', 'pregnancy', 'ivf', 'finance', 'crm'] },
    ];
    for (const p of plans) await db.subscriptionPlan.upsert({ where: { code: p.code }, update: {}, create: { ...p, billingPeriod: 'MONTHLY' } });

    const email = process.env.BOOTSTRAP_OWNER_EMAIL?.trim().toLowerCase();
    const password = process.env.BOOTSTRAP_OWNER_PASSWORD;
    if (email && password) {
      if (password.length < 12) throw new Error('BOOTSTRAP_OWNER_PASSWORD must be at least 12 characters');
      const user = await db.user.findUnique({ where: { email } });
      if (!user) {
        await db.user.create({ data: { email, fullName: process.env.BOOTSTRAP_OWNER_NAME ?? 'Platform owner', passwordHash: await argon2.hash(password, { type: argon2.argon2id }), platformRole: 'SAAS_OWNER' } });
        console.log('platform owner created');
      } else if (user.platformRole !== 'SAAS_OWNER') {
        await db.user.update({ where: { id: user.id }, data: { platformRole: 'SAAS_OWNER' } });
        console.log('platform owner role granted');
      }
    }
    console.log('bootstrap complete');
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
