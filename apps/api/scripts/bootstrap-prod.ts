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
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { DEFAULT_ROLES } from '@lm/shared';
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
      { code: 'clinic', nameEn: 'Clinic', nameAr: 'العيادة', priceEgp: 6000, maxDoctors: 3, maxBranches: 2, maxStaff: 20, modules: ['booking', 'queue', 'emr', 'pregnancy', 'surgeries', 'finance', 'crm'] },
      { code: 'aesthetics', nameEn: 'Laser and Aesthetics', nameAr: 'الليزر والتجميل', priceEgp: 12000, maxDoctors: 20, maxBranches: 6, maxStaff: 80, modules: ['booking', 'queue', 'emr', 'finance', 'crm'] },
      { code: 'fertility', nameEn: 'Fertility Center', nameAr: 'مركز الخصوبة', priceEgp: 15000, maxDoctors: 10, maxBranches: 5, maxStaff: 60, modules: ['booking', 'queue', 'emr', 'pregnancy', 'ivf', 'surgeries', 'finance', 'crm'] },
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
    // 5. Clinics described in prisma/clinics/*.json (created once; later changes are made in the app).
    const dir = join(__dirname, '..', 'prisma', 'clinics');
    const owner = email ? await db.user.findUnique({ where: { email } }) : null;
    if (owner && existsSync(dir)) {
      for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
        const c = JSON.parse(readFileSync(join(dir, file), 'utf8'));
        // A clinic still being prepared (branches or staff not known yet) is skipped until "draft" is removed.
        if (c.draft) { console.log(`clinic skipped (draft): ${c.slug}`); continue; }
        if (!(await db.tenant.findUnique({ where: { slug: c.slug } }))) {
          await createClinic(db, c, owner.id);
          console.log(`clinic created: ${c.slug}`);
        }
        await ensureServices(db, c);
        await ensureProfile(db, c);
        await ensureStatus(db, c);
      }
    }
    console.log('bootstrap complete');
  } finally {
    await db.$disconnect();
  }
}

const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
async function createClinic(db: PrismaClient, c: any, ownerUserId: string) {
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT set_config('app.rls_bypass', 'on', true)`);
    const plan = await tx.subscriptionPlan.findUniqueOrThrow({ where: { code: c.planCode } });
    const tenant = await tx.tenant.create({ data: { slug: c.slug, clinicCode: Array.from(randomBytes(6), (b) => CODE[b % CODE.length]).join(''), nameAr: c.nameAr, nameEn: c.nameEn, timezone: c.timezone, status: 'ACTIVE' } });
    await tx.tenantSettings.create({ data: { tenantId: tenant.id, publicBookingRequests: !!c.publicBookingRequests, showPricesOnline: c.showPricesOnline ?? true } });
    const now = new Date();
    await tx.subscription.create({ data: { tenantId: tenant.id, planId: plan.id, status: 'ACTIVE', startsAt: now, endsAt: new Date(now.getTime() + 365 * 86400000) } });
    await tx.featureFlag.createMany({ data: plan.modules.map((key) => ({ tenantId: tenant.id, key })) });
    const roles: Record<string, string> = {};
    for (const [key, r] of Object.entries(DEFAULT_ROLES)) {
      roles[key] = (await tx.role.create({ data: { tenantId: tenant.id, key, nameEn: r.nameEn, nameAr: r.nameAr, isSystem: true, permissions: r.permissions } })).id;
    }
    await tx.tenantMembership.create({ data: { tenantId: tenant.id, userId: ownerUserId, roleId: roles.CLINIC_OWNER } });
    // One doctor ("doctor") or several ("doctors", each with a "key" that branch schedules refer to).
    const doctorList: any[] = c.doctors ?? [c.doctor];
    // "seats": N makes N bookable rooms that patients see as one option (a branch taking N bookings at a time).
    const doctorIds: Record<string, string[]> = {};
    for (const [i, d] of doctorList.entries()) {
      const key = d.key ?? String(i);
      const seats = Math.max(1, d.seats ?? 1);
      doctorIds[key] = [];
      for (let n = 1; n <= seats; n++) {
        const room = seats > 1 ? { ar: ` (غرفة ${n})`, en: ` (room ${n})` } : { ar: '', en: '' };
        const row = await tx.doctor.create({ data: { tenantId: tenant.id, nameAr: d.nameAr + room.ar, nameEn: d.nameEn + room.en, titleAr: d.titleAr, titleEn: d.titleEn, poolKey: seats > 1 ? key : null } });
        doctorIds[key].push(row.id);
      }
    }
    const doctor = { id: Object.values(doctorIds)[0][0] };
    for (const b of c.branches) {
      const branch = await tx.branch.create({ data: { tenantId: tenant.id, nameAr: b.nameAr, nameEn: b.nameEn, address: b.address, phone: b.phone, isActive: b.isActive ?? true, isPublic: b.isPublic ?? true } });
      if (b.schedule?.length) {
        await tx.doctorSchedule.createMany({
          data: b.schedule.flatMap(({ doctor: key, ...s }: any) => {
            const ids = key ? doctorIds[key] : [doctor.id];
            if (!ids) throw new Error(`Unknown doctor "${key}" in ${c.slug}/${b.nameEn}`);
            return ids.map((doctorId) => ({ tenantId: tenant.id, doctorId, branchId: branch.id, ...s }));
          }),
        });
      }
    }
  });
}

/** Adds listed services that don't exist yet (by Arabic name) and offers them with the clinic's doctors. Never edits existing ones. */
async function ensureServices(db: PrismaClient, c: any) {
  if (!c.services?.length) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT set_config('app.rls_bypass', 'on', true)`);
    const tenant = await tx.tenant.findUniqueOrThrow({ where: { slug: c.slug } });
    const doctors = await tx.doctor.findMany({ where: { tenantId: tenant.id }, select: { id: true } });
    const firstTime = (await tx.service.count({ where: { tenantId: tenant.id } })) === 0;
    // Initial online-price setting is applied once, with the first services; later it is managed in the app.
    if (firstTime && c.showPricesOnline !== undefined) {
      await tx.tenantSettings.update({ where: { tenantId: tenant.id }, data: { showPricesOnline: c.showPricesOnline } });
    }
    for (const s of c.services) {
      if (await tx.service.findFirst({ where: { tenantId: tenant.id, nameAr: s.nameAr } })) continue;
      const svc = await tx.service.create({ data: { tenantId: tenant.id, nameAr: s.nameAr, nameEn: s.nameEn, durationMinutes: s.durationMinutes, priceEgp: s.priceEgp, isPublic: s.isPublic ?? true, categoryAr: s.categoryAr, categoryEn: s.categoryEn, sortOrder: s.sortOrder ?? c.services.indexOf(s) } });
      if (doctors.length) await tx.doctorService.createMany({ data: doctors.map((d) => ({ tenantId: tenant.id, doctorId: d.id, serviceId: svc.id })), skipDuplicates: true });
      console.log(`service added: ${s.nameEn}`);
    }
  });
}

/** "status": "SUSPENDED" in a clinic file takes the clinic off the public site and blocks its staff; "ACTIVE" brings it back. Data is kept. */
async function ensureStatus(db: PrismaClient, c: any) {
  if (!c.status) return;
  const t = await db.tenant.findUniqueOrThrow({ where: { slug: c.slug } });
  if (t.status !== c.status) {
    await db.tenant.update({ where: { id: t.id }, data: { status: c.status } });
    console.log(`clinic ${c.slug} status: ${c.status}`);
  }
}

/** Fills the public profile and site colors once; anything already set (or edited in the app) is left alone. */
async function ensureProfile(db: PrismaClient, c: any) {
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT set_config('app.rls_bypass', 'on', true)`);
    const tenant = await tx.tenant.findUniqueOrThrow({ where: { slug: c.slug } });
    if (c.branding && !tenant.publicBackground) {
      await tx.tenant.update({ where: { id: tenant.id }, data: { brandPrimary: c.branding.brandPrimary, brandSecondary: c.branding.brandSecondary, publicBackground: c.branding.publicBackground } });
      console.log('branding set');
    }
    if (c.doctor?.photoUrl) {
      const updated = await tx.doctor.updateMany({
        where: { tenantId: tenant.id, nameAr: c.doctor.nameAr, photoUrl: null },
        data: { photoUrl: c.doctor.photoUrl, credentials: c.doctor.credentials ?? [], socialLinks: c.doctor.socialLinks ?? {} },
      });
      if (updated.count) console.log('doctor profile set');
    }
  });
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
