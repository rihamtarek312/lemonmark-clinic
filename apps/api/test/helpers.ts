import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Client } from 'pg';
import * as argon2 from 'argon2';
import Redis from 'ioredis';

export const TEST_DB = process.env.TEST_DATABASE_NAME ?? 'lm_clinic_test';
const PG_HOST = process.env.TEST_PG_HOST ?? 'localhost';
const PG_SUPER = process.env.PGPASSWORD ? `postgres:${encodeURIComponent(process.env.PGPASSWORD)}` : 'postgres';

export function configureTestEnv() {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: `postgresql://clinic_app:clinic_app_dev@${PG_HOST}:5432/${TEST_DB}`,
    DATABASE_MIGRATION_URL: `postgresql://${PG_SUPER}@${PG_HOST}:5432/${TEST_DB}`,
    REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1',
    JWT_ACCESS_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
    OTP_PEPPER: 'test-pepper-0123456789',
    SMS_PROVIDER: 'memory',
    CORS_ORIGINS: 'http://localhost:3000',
    MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    MFA_ENFORCED: 'false',
  });
}

export const PASSWORD = 'Test-Password-2026!';

/** Truncates every table (superuser connection) and inserts the platform plan + SaaS owner. */
export async function resetDatabase() {
  const c = new Client({ connectionString: process.env.DATABASE_MIGRATION_URL });
  await c.connect();
  const { rows } = await c.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`);
  await c.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  await c.query(
    `INSERT INTO "SubscriptionPlan" (id, code, "nameEn", "nameAr", "priceEgp", "billingPeriod", "maxDoctors", "maxBranches", "maxStaff", modules, "updatedAt")
     VALUES (gen_random_uuid(), 'clinic', 'Clinic', 'العيادة', 6000, 'MONTHLY', 3, 2, 20, ARRAY['booking','queue'], now())`,
  );
  await c.query(
    `INSERT INTO "User" (id, email, "passwordHash", "fullName", "platformRole", "updatedAt") VALUES (gen_random_uuid(), 'saas@test.local', $1, 'SaaS Owner', 'SAAS_OWNER', now())`,
    [await argon2.hash(PASSWORD)],
  );
  await c.end();
  const r = new Redis(process.env.REDIS_URL!);
  await r.flushdb();
  await r.quit();
}

/** Runs SQL as the application role (RLS enforced) — used to prove database-level isolation. */
export async function asAppRole<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export async function bootApp(): Promise<INestApplication> {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/bootstrap');
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(mod.createNestApplication({ logger: ['error'] }));
  await app.listen(0);
  return app;
}

export const api = (app: INestApplication) => request(app.getHttpServer());

export async function login(app: INestApplication, email: string, password = PASSWORD) {
  const r = await api(app).post('/v1/auth/staff/login').send({ email, password });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body as { accessToken: string; refreshToken: string; profile: any };
}

export const auth = (token: string, tenantId?: string) => ({
  Authorization: `Bearer ${token}`,
  ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}),
});

export interface ClinicFixture {
  tenantId: string;
  slug: string;
  clinicCode: string;
  branchId: string;
  doctorId: string;
  serviceId: string;
  ownerToken: string;
  receptionToken: string;
  marketingToken: string;
}

/** Creates and fully configures a clinic purely through the public API (no source edits). */
export async function createClinic(app: INestApplication, saasToken: string, slug: string): Promise<ClinicFixture> {
  const created = await api(app)
    .post('/v1/platform/tenants')
    .set(auth(saasToken))
    .send({
      slug, nameEn: `Clinic ${slug}`, nameAr: `عيادة ${slug}`, planCode: 'clinic',
      owner: { email: `owner@${slug}.test`, fullName: 'Owner', temporaryPassword: PASSWORD },
      firstBranch: { nameEn: 'Main', nameAr: 'الرئيسي' },
    });
  if (created.status !== 201) throw new Error(`create tenant: ${created.status} ${JSON.stringify(created.body)}`);
  const { id: tenantId, branchId, clinicCode } = created.body;
  const owner = await login(app, `owner@${slug}.test`);
  const h = auth(owner.accessToken, tenantId);

  const svc = await api(app).post('/v1/clinic/services').set(h).send({ nameEn: 'Consultation', nameAr: 'كشف', durationMinutes: 20, priceEgp: 500 });
  const doc = await api(app).post('/v1/clinic/doctors').set(h).send({ nameEn: 'Dr Test', nameAr: 'د. تجربة', titleEn: 'OBGYN', titleAr: 'نساء', serviceIds: [svc.body.id] });
  const weekly = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startTime: '00:00', endTime: '23:59' }));
  const sch = await api(app).put(`/v1/clinic/doctors/${doc.body.id}/schedule`).set(h).send({ branchId, weekly });
  if (sch.status !== 200) throw new Error(`schedule: ${JSON.stringify(sch.body)}`);
  const done = await api(app).post('/v1/clinic/setup/complete').set(h);
  if (done.status !== 200) throw new Error(`setup: ${JSON.stringify(done.body)}`);

  for (const [email, roleKey] of [[`reception@${slug}.test`, 'RECEPTIONIST'], [`marketing@${slug}.test`, 'MARKETING_MANAGER']]) {
    const r = await api(app).post('/v1/clinic/staff').set(h).send({ email, fullName: roleKey, roleKey, temporaryPassword: PASSWORD });
    if (r.status !== 201) throw new Error(`staff: ${JSON.stringify(r.body)}`);
  }
  return {
    tenantId, slug, clinicCode, branchId, doctorId: doc.body.id, serviceId: svc.body.id,
    ownerToken: owner.accessToken,
    receptionToken: (await login(app, `reception@${slug}.test`)).accessToken,
    marketingToken: (await login(app, `marketing@${slug}.test`)).accessToken,
  };
}
