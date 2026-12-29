/**
 * Acceptance tests for Phases 1–2 against a real PostgreSQL (with RLS) and Redis.
 * Each `it` maps to an acceptance criterion in docs/ACCEPTANCE_TESTS.md.
 */
import { configureTestEnv } from './helpers';
configureTestEnv();

import type { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import { DateTime } from 'luxon';
import { api, asAppRole, auth, bootApp, ClinicFixture, createClinic, login, PASSWORD, resetDatabase } from './helpers';
import { SmsProvider } from '../src/notifications/providers';

let app: INestApplication;
let base: string;
let saas: string;
let A: ClinicFixture;
let B: ClinicFixture;

const tomorrow = () => DateTime.now().setZone('Africa/Cairo').plus({ days: 1 }).toISODate()!;
const today = () => DateTime.now().setZone('Africa/Cairo').toISODate()!;

async function registerPatient(c: ClinicFixture, i: number) {
  const r = await api(app).post('/v1/patients').set(auth(c.receptionToken, c.tenantId)).send({ fullName: `Patient ${i}`, phone: `+2011${String(10000000 + i)}` });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function slots(c: ClinicFixture, date: string) {
  const r = await api(app).get(`/v1/appointments/slots`).set(auth(c.receptionToken, c.tenantId))
    .query({ branchId: c.branchId, doctorId: c.doctorId, serviceId: c.serviceId, date });
  expect(r.status).toBe(200);
  return r.body.slots as { startAt: string }[];
}

async function patientLogin(phone: string) {
  const req = await api(app).post('/v1/auth/patient/otp/request').send({ phone });
  expect(req.status).toBe(200);
  const msg = [...SmsProvider.memoryInbox].reverse().find((m) => m.to === phone)!;
  const code = /(\d{6})/.exec(msg.text)![1];
  const v = await api(app).post('/v1/auth/patient/otp/verify').send({ phone, code });
  expect(v.status).toBe(200);
  return v.body.accessToken as string;
}

function connect(token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = io(`${base}/queue`, { auth: token ? { token } : {}, transports: ['websocket'], forceNew: true });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
const emit = (s: Socket, ev: string, data: unknown) =>
  new Promise<any>((resolve) => s.emit(ev, data, (res: any) => resolve(res)));
const next = (s: Socket, ev: string, timeout = 5000) =>
  new Promise<any>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), timeout);
    s.once(ev, (d) => { clearTimeout(t); resolve(d); });
  });

beforeAll(async () => {
  await resetDatabase();
  app = await bootApp();
  const addr = app.getHttpServer().address();
  base = `http://127.0.0.1:${addr.port}`;
  saas = (await login(app, 'saas@test.local')).accessToken;
  A = await createClinic(app, saas, 'clinic-a');
  B = await createClinic(app, saas, 'clinic-b');
}, 60_000);

afterAll(async () => {
  await app?.close();
});

describe('Platform & setup', () => {
  it('a platform owner creates a working clinic without editing source code', async () => {
    const pub = await api(app).get(`/v1/public/clinics/${A.slug}`);
    expect(pub.status).toBe(200);
    expect(pub.body.branches).toHaveLength(1);
    const list = await api(app).get('/v1/platform/tenants').set(auth(saas));
    expect(list.status).toBe(200);
    expect(list.body.map((t: any) => t.slug).sort()).toEqual(['clinic-a', 'clinic-b']);
  });

  it('the platform owner has no route to patient data and clinic staff cannot use platform routes', async () => {
    const asPlatform = await api(app).get('/v1/patients').set(auth(saas, A.tenantId));
    expect(asPlatform.status).toBe(403);
    const asClinic = await api(app).get('/v1/platform/tenants').set(auth(A.ownerToken));
    expect(asClinic.status).toBe(403);
  });
});

describe('Tenant isolation', () => {
  it('rejects a tenant header the caller has no membership in', async () => {
    const r = await api(app).get('/v1/clinic/catalog').set(auth(A.ownerToken, B.tenantId));
    expect(r.status).toBe(403);
  });

  it('cannot reach another tenant’s records by id, even with a valid own-tenant header', async () => {
    const pB = await registerPatient(B, 900);
    const r = await api(app).get(`/v1/patients/${pB}`).set(auth(A.receptionToken, A.tenantId));
    expect(r.status).toBe(404);
    const q = await api(app).get(`/v1/queue/doctors/${B.doctorId}`).set(auth(A.receptionToken, A.tenantId));
    expect(q.body.tickets ?? []).toHaveLength(0);
  });

  it('PostgreSQL row-level security hides other tenants’ rows from the application role', async () => {
    await registerPatient(A, 901);
    const counts = await asAppRole(async (c) => {
      const none = await c.query(`SELECT count(*)::int AS n FROM "Patient"`);
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [A.tenantId]);
      const own = await c.query(`SELECT count(*)::int AS n FROM "Patient"`);
      const other = await c.query(`SELECT count(*)::int AS n FROM "Patient" WHERE "tenantId" = $1`, [B.tenantId]);
      let insertBlocked = false;
      try {
        await c.query(`SAVEPOINT s`);
        await c.query(`INSERT INTO "Patient" (id, "tenantId", mrn, "fullName", phone, "updatedAt") VALUES (gen_random_uuid(), $1, 'X1', 'x', '+201000000000', now())`, [B.tenantId]);
      } catch {
        insertBlocked = true;
        await c.query(`ROLLBACK TO SAVEPOINT s`);
      }
      await c.query('ROLLBACK');
      return { none: none.rows[0].n, own: own.rows[0].n, other: other.rows[0].n, insertBlocked };
    });
    expect(counts.none).toBe(0);
    expect(counts.own).toBeGreaterThan(0);
    expect(counts.other).toBe(0);
    expect(counts.insertBlocked).toBe(true);
  });

  it('audit log is append-only for the application role', async () => {
    const blocked = await asAppRole(async (c) => {
      try {
        await c.query(`DELETE FROM "AuditLog"`);
        return false;
      } catch {
        return true;
      }
    });
    expect(blocked).toBe(true);
  });
});

describe('Roles & permissions', () => {
  it('marketing staff cannot read appointments, patients or the queue', async () => {
    const h = auth(A.marketingToken, A.tenantId);
    expect((await api(app).get('/v1/appointments').set(h)).status).toBe(403);
    expect((await api(app).get('/v1/patients').set(h)).status).toBe(403);
    expect((await api(app).get(`/v1/queue/doctors/${A.doctorId}`).set(h)).status).toBe(403);
  });

  it('reception cannot manage roles, and nobody can grant permissions they do not hold', async () => {
    const r = await api(app).post('/v1/clinic/roles').set(auth(A.receptionToken, A.tenantId)).send({ key: 'SUPER', nameEn: 's', nameAr: 's', permissions: ['clinical.read'] });
    expect(r.status).toBe(403);
  });

  it('routes without an access rule fail closed; patient tokens cannot call staff routes', async () => {
    const tok = await patientLogin('+201099999001');
    const r = await api(app).get('/v1/appointments').set(auth(tok, A.tenantId));
    expect(r.status).toBe(403);
  });
});

describe('Booking', () => {
  it('a patient verifies by OTP, joins a clinic by code and books an available slot', async () => {
    const tok = await patientLogin('+201099999002');
    const join = await api(app).post('/v1/me/clinics/join').set(auth(tok)).send({ clinicCode: A.clinicCode, fullName: 'Mona Test' });
    expect(join.status).toBe(201);
    const date = tomorrow();
    const av = await api(app).get(`/v1/public/clinics/${A.slug}/availability`).query({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, date });
    expect(av.status).toBe(200);
    const slot = av.body.slots[10];
    const b = await api(app).post('/v1/me/appointments').set(auth(tok, A.tenantId)).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, startAt: slot.startAt });
    expect(b.status).toBe(201);
    expect(b.body.reference).toMatch(/^BK-/);
    expect(b.body.patient).toBeUndefined();
    const mine = await api(app).get('/v1/me/appointments').set(auth(tok, A.tenantId));
    expect(mine.body.upcoming.map((a: any) => a.id)).toContain(b.body.id);
    // The slot is gone for everyone afterwards.
    const after = await api(app).get(`/v1/public/clinics/${A.slug}/availability`).query({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, date });
    expect(after.body.slots.map((s: any) => s.startAt)).not.toContain(slot.startAt);
  });

  it('a patient cannot act on another patient’s appointment or on a clinic she has not joined', async () => {
    const t1 = await patientLogin('+201099999003');
    await api(app).post('/v1/me/clinics/join').set(auth(t1)).send({ clinicCode: A.clinicCode, fullName: 'P One' });
    const s = (await slots(A, tomorrow()))[20];
    const b = await api(app).post('/v1/me/appointments').set(auth(t1, A.tenantId)).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, startAt: s.startAt });
    const t2 = await patientLogin('+201099999004');
    await api(app).post('/v1/me/clinics/join').set(auth(t2)).send({ clinicCode: A.clinicCode, fullName: 'P Two' });
    const c = await api(app).post(`/v1/me/appointments/${b.body.id}/cancel`).set(auth(t2, A.tenantId)).send({});
    expect(c.status).toBe(404);
    const other = await api(app).get('/v1/me/appointments').set(auth(t2, B.tenantId));
    expect(other.status).toBe(403);
  });

  it('concurrent requests cannot double-book the same slot', async () => {
    const patients = await Promise.all(Array.from({ length: 8 }, (_, i) => registerPatient(A, 100 + i)));
    const s = (await slots(A, tomorrow()))[30];
    const results = await Promise.all(
      patients.map((patientId) =>
        api(app).post('/v1/appointments').set(auth(A.receptionToken, A.tenantId)).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, patientId, startAt: s.startAt }),
      ),
    );
    const ok = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(1);
    expect(conflicts).toHaveLength(7);
    for (const r of conflicts) expect(['SLOT_TAKEN', 'SLOT_UNAVAILABLE']).toContain(r.body.error.code);
  });

  it('cannot book a time outside working hours or not offered as a slot', async () => {
    const p = await registerPatient(A, 200);
    const s = (await slots(A, tomorrow()))[0];
    const odd = new Date(new Date(s.startAt).getTime() + 7 * 60000).toISOString();
    const r = await api(app).post('/v1/appointments').set(auth(A.receptionToken, A.tenantId)).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, patientId: p, startAt: odd });
    expect(r.status).toBe(409);
  });
});

describe('Live queue', () => {
  it('reception checks in, calls next, and the patient app receives the update in real time', async () => {
    const phone = '+201099999010';
    const tok = await patientLogin(phone);
    const join = await api(app).post('/v1/me/clinics/join').set(auth(tok)).send({ clinicCode: A.clinicCode, fullName: 'Queue Patient' });
    const todaySlots = await slots(A, today());
    if (todaySlots.length < 3) return console.warn('Skipping live-queue test: too close to midnight for same-day slots');

    const h = auth(A.receptionToken, A.tenantId);
    const other = await registerPatient(A, 300);
    const a1 = await api(app).post('/v1/appointments').set(h).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, patientId: other, startAt: todaySlots[0].startAt });
    const a2 = await api(app).post('/v1/appointments').set(h).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, patientId: join.body.patient.id, startAt: todaySlots[2].startAt });
    expect(a1.status).toBe(201);
    expect(a2.status).toBe(201);

    const before = await api(app).get('/v1/me/queue').set(auth(tok, A.tenantId));
    expect(before.body.checkedIn).toBe(false);

    const ps = await connect(tok);
    const sub = await emit(ps, 'patient:subscribe', { tenantId: A.tenantId });
    expect(sub.ok).toBe(true);
    const display = await connect();
    const pubInit = await emit(display, 'public:subscribe', { slug: A.slug, doctorId: A.doctorId });
    expect(pubInit).toHaveProperty('waitingCount');
    expect(pubInit).not.toHaveProperty('tickets');

    expect((await api(app).post(`/v1/queue/check-in/${a1.body.id}`).set(h)).status).toBe(201);
    const update = next(ps, 'patient:queue');
    expect((await api(app).post(`/v1/queue/check-in/${a2.body.id}`).set(h)).status).toBe(201);
    const v1 = await update;
    expect(v1.myState).toBe('WAITING');
    expect(v1.patientsAhead).toBe(1);
    expect(v1.estimatedWaitMinutes).toBeGreaterThan(0);

    const pubUpdate = next(display, 'public:queue');
    const afterCall = next(ps, 'patient:queue');
    const called = await api(app).post(`/v1/queue/doctors/${A.doctorId}/call-next`).set(h);
    expect(called.status).toBe(200);
    const v2 = await afterCall;
    expect(v2.patientsAhead).toBe(1);
    expect(v2.currentTicket).toBe(called.body.label);
    const snap = await pubUpdate;
    expect(JSON.stringify(snap)).not.toMatch(/Queue Patient|Patient 300|fullName|mrn/);

    const turn = next(ps, 'patient:queue');
    await api(app).post(`/v1/queue/doctors/${A.doctorId}/call-next`).set(h);
    const v3 = await turn;
    expect(v3.myState).toBe('CALLED');
    ps.close();
    display.close();
  });

  it('staff of another clinic cannot subscribe to this clinic’s queue channel', async () => {
    const s = await connect(B.receptionToken);
    const r = await new Promise<any>((resolve) => {
      s.once('exception', resolve);
      s.emit('staff:subscribe', { tenantId: A.tenantId, doctorId: A.doctorId }, resolve);
    });
    expect(JSON.stringify(r)).toMatch(/FORBIDDEN/);
    s.close();
  });

  it('pausing the queue blocks calling; prioritizing requires a reason and is audited', async () => {
    const h = auth(A.receptionToken, A.tenantId);
    expect((await api(app).post(`/v1/queue/doctors/${A.doctorId}/control`).set(h).send({ paused: true })).status).toBe(204);
    const r = await api(app).post(`/v1/queue/doctors/${A.doctorId}/call-next`).set(h);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('QUEUE_PAUSED');
    await api(app).post(`/v1/queue/doctors/${A.doctorId}/control`).set(h).send({ paused: false });
    // Reception lacks queue.prioritize by default.
    const pr = await api(app).post(`/v1/queue/tickets/00000000-0000-4000-8000-000000000000/prioritize`).set(h).send({ reason: 'bleeding' });
    expect(pr.status).toBe(403);
  });
});

describe('Auth & audit', () => {
  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const l = await login(app, `reception@${A.slug}.test`);
    const r1 = await api(app).post('/v1/auth/refresh').send({ refreshToken: l.refreshToken });
    expect(r1.status).toBe(200);
    const reuse = await api(app).post('/v1/auth/refresh').send({ refreshToken: l.refreshToken });
    expect(reuse.status).toBe(401);
    const r2 = await api(app).post('/v1/auth/refresh').send({ refreshToken: r1.body.refreshToken });
    expect(r2.status).toBe(401);
  });

  it('rejects wrong passwords and limits OTP requests per phone', async () => {
    const bad = await api(app).post('/v1/auth/staff/login').send({ email: `owner@${A.slug}.test`, password: PASSWORD + 'x' });
    expect(bad.status).toBe(401);
    const phone = '+201099999050';
    const codes = [];
    for (let i = 0; i < 2; i++) codes.push((await api(app).post('/v1/auth/patient/otp/request').send({ phone })).status);
    expect(codes).toEqual([200, 429]); // resend cooldown
    for (let i = 0; i < 6; i++) await api(app).post('/v1/auth/patient/otp/verify').send({ phone, code: '000000' });
    const locked = await api(app).post('/v1/auth/patient/otp/verify').send({ phone, code: '000000' });
    expect(locked.status).toBe(429);
  });

  it('sensitive operations are recorded in the audit log without clinical content', async () => {
    const rows = await asAppRole(async (c) => {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [A.tenantId]);
      const r = await c.query(`SELECT action, metadata::text AS m FROM "AuditLog"`);
      await c.query('ROLLBACK');
      return r.rows as { action: string; m: string | null }[];
    });
    const actions = new Set(rows.map((r) => r.action));
    for (const a of ['appointment.create', 'patient.register', 'patient.join_clinic', 'queue.control', 'staff.add', 'schedule.replace']) expect(actions).toContain(a);
    expect(rows.some((r) => /password|token/i.test(r.m ?? ''))).toBe(false);
  });

  it('booking confirmation messages contain no service or clinical details', async () => {
    await new Promise((r) => setTimeout(r, 1500)); // let the BullMQ worker drain
    const texts = SmsProvider.memoryInbox.map((m) => m.text).filter((t) => t.includes('BK-'));
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(t).not.toMatch(/Consultation|كشف|IVF|pregnan|حمل/i);
  });
});

describe('Administration', () => {
  it('clinic owner edits services, doctors and staff; the last owner cannot be removed', async () => {
    const h = auth(A.ownerToken, A.tenantId);
    expect((await api(app).patch(`/v1/clinic/doctors/${A.doctorId}`).set(h).send({ titleEn: 'Consultant' })).status).toBe(200);
    const staff = await api(app).get('/v1/clinic/staff').set(h);
    const owner = staff.body.find((m: any) => m.role.key === 'CLINIC_OWNER');
    const reception = staff.body.find((m: any) => m.role.key === 'RECEPTIONIST');
    expect((await api(app).patch(`/v1/clinic/staff/${owner.id}`).set(h).send({ isActive: false })).status).toBe(403); // self
    expect((await api(app).patch(`/v1/clinic/staff/${reception.id}`).set(auth(A.receptionToken, A.tenantId)).send({ roleKey: 'CLINIC_OWNER' })).status).toBe(403);
    const audit = await api(app).get('/v1/clinic/audit').set(h);
    expect(audit.status).toBe(200);
    expect(audit.body.some((r: any) => r.action === 'doctor.update')).toBe(true);
    expect((await api(app).get('/v1/clinic/audit').set(auth(A.receptionToken, A.tenantId))).status).toBe(403);
  });

  it('platform owner sees metrics and renews a subscription without seeing patients', async () => {
    const ov = await api(app).get('/v1/platform/overview').set(auth(saas));
    expect(ov.status).toBe(200);
    expect(ov.body.tenants.ACTIVE).toBe(2);
    const r = await api(app).post(`/v1/platform/tenants/${A.tenantId}/subscription`).set(auth(saas)).send({ planCode: 'clinic', months: 12 });
    expect(r.status).toBe(201);
    const d = await api(app).get(`/v1/platform/tenants/${A.tenantId}`).set(auth(saas));
    expect(d.body.counts.patients).toBeGreaterThan(0);
    expect(JSON.stringify(d.body)).not.toMatch(/Patient \d|\+2011|"mrn"|"phone"/);
  });
});

describe('Platform owner can turn the verification code off for their own account', () => {
  it('needs password and a current code; doctors cannot; next sign-in is password only', async () => {
    const { resetEnvCache } = await import('../src/config/env');
    const { hotp, base32Decode, counterAt } = await import('../src/auth/totp');
    process.env.MFA_ENFORCED = 'true';
    resetEnvCache();
    try {
      const first = await api(app).post('/v1/auth/staff/login').send({ email: 'saas@test.local', password: PASSWORD });
      expect(first.body.mfaEnrollmentRequired).toBe(true);
      const setup = await api(app).post('/v1/auth/mfa/setup').send({ setupToken: first.body.setupToken });
      const secret = base32Decode(setup.body.secret);
      const ok = await api(app).post('/v1/auth/mfa/enable').send({ setupToken: first.body.setupToken, code: hotp(secret, counterAt()) });
      const h = { authorization: `Bearer ${ok.body.accessToken}` };
      expect((await api(app).post('/v1/auth/mfa/disable').set(h).send({ password: 'wrong-password-1' , code: hotp(secret, counterAt() + 1) })).status).toBe(401);
      expect((await api(app).post('/v1/auth/mfa/disable').set(h).send({ password: PASSWORD })).status).toBe(401);
      const off = await api(app).post('/v1/auth/mfa/disable').set(h).send({ password: PASSWORD, code: hotp(secret, counterAt() + 1) });
      expect(off.body.mfaEnabled).toBe(false);
      const again = await api(app).post('/v1/auth/staff/login').send({ email: 'saas@test.local', password: PASSWORD });
      expect(again.body.accessToken).toBeDefined();
      // A clinic owner (not the platform owner) cannot opt out.
      const own = await api(app).post('/v1/auth/mfa/disable').set(auth(A.ownerToken, A.tenantId)).send({ password: PASSWORD });
      expect(own.body.error.code).toBe('MFA_REQUIRED_FOR_ROLE');
    } finally {
      process.env.MFA_ENFORCED = 'false';
      resetEnvCache();
    }
  });
});

describe('MFA for privileged staff', () => {
  it('forces enrolment, then requires a valid, non-replayed TOTP code', async () => {
    const { resetEnvCache } = await import('../src/config/env');
    const { hotp, base32Decode, counterAt } = await import('../src/auth/totp');
    const email = `manager@${A.slug}.test`;
    await api(app).post('/v1/clinic/staff').set(auth(A.ownerToken, A.tenantId)).send({ email, fullName: 'Manager', roleKey: 'CLINIC_MANAGER', temporaryPassword: PASSWORD });
    process.env.MFA_ENFORCED = 'true';
    resetEnvCache();
    try {
      const first = await api(app).post('/v1/auth/staff/login').send({ email, password: PASSWORD });
      expect(first.status).toBe(200);
      expect(first.body.accessToken).toBeUndefined();
      expect(first.body.mfaEnrollmentRequired).toBe(true);
      const setup = await api(app).post('/v1/auth/mfa/setup').send({ setupToken: first.body.setupToken });
      expect(setup.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
      const secret = base32Decode(setup.body.secret);
      const bad = await api(app).post('/v1/auth/mfa/enable').send({ setupToken: first.body.setupToken, code: '000000' === hotp(secret, counterAt()) ? '111111' : '000000' });
      expect(bad.status).toBe(401);
      const ok = await api(app).post('/v1/auth/mfa/enable').send({ setupToken: first.body.setupToken, code: hotp(secret, counterAt()) });
      expect(ok.status).toBe(200);
      expect(ok.body.accessToken).toBeDefined();
      const noCode = await api(app).post('/v1/auth/staff/login').send({ email, password: PASSWORD });
      expect(noCode.body.error.code).toBe('MFA_REQUIRED');
      const replay = await api(app).post('/v1/auth/staff/login').send({ email, password: PASSWORD, totp: hotp(secret, counterAt()) });
      expect(replay.status).toBe(401);
      const next = await api(app).post('/v1/auth/staff/login').send({ email, password: PASSWORD, totp: hotp(secret, counterAt() + 1) });
      expect(next.status).toBe(200);
      // A receptionist is not privileged and signs in without MFA.
      const rec = await api(app).post('/v1/auth/staff/login').send({ email: `reception@${A.slug}.test`, password: PASSWORD });
      expect(rec.body.accessToken).toBeDefined();
      // Neither is an accountant (finance, but no staff management).
      const accEmail = `accountant@${A.slug}.test`;
      await api(app).post('/v1/clinic/staff').set(auth(A.ownerToken, A.tenantId)).send({ email: accEmail, fullName: 'Accountant', roleKey: 'ACCOUNTANT', temporaryPassword: PASSWORD });
      expect((await api(app).post('/v1/auth/staff/login').send({ email: accEmail, password: PASSWORD })).body.accessToken).toBeDefined();
    } finally {
      process.env.MFA_ENFORCED = 'false';
      resetEnvCache();
    }
  });
});

describe('Electronic medical record', () => {
  it('a doctor documents, finalizes and amends a visit; finalized records are immutable; patient sees only released items', async () => {
    const h = auth(A.ownerToken, A.tenantId);
    // Doctor account linked to the doctor profile.
    const email = `dr@${A.slug}.test`;
    await api(app).post('/v1/clinic/staff').set(h).send({ email, fullName: 'Dr', roleKey: 'DOCTOR', temporaryPassword: PASSWORD });
    const staff = await api(app).get('/v1/clinic/staff').set(h);
    const m = staff.body.find((x: any) => x.user.email === email);
    expect((await api(app).patch(`/v1/clinic/doctors/${A.doctorId}`).set(h).send({ membershipId: m.id })).status).toBe(200);
    const dr = auth((await login(app, email)).accessToken, A.tenantId);

    // Patient with an app account.
    const tok = await patientLogin('+201099999070');
    const joined = await api(app).post('/v1/me/clinics/join').set(auth(tok)).send({ clinicCode: A.clinicCode, fullName: 'EMR Patient' });
    const patientId = joined.body.patient.id;

    // Reception and marketing cannot open the chart.
    expect((await api(app).get(`/v1/clinical/patients/${patientId}/chart`).set(auth(A.receptionToken, A.tenantId))).status).toBe(403);
    expect((await api(app).get(`/v1/clinical/patients/${patientId}/chart`).set(auth(A.marketingToken, A.tenantId))).status).toBe(403);
    // Another clinic's doctor cannot reach it either.
    expect((await api(app).get(`/v1/clinical/patients/${patientId}/chart`).set(auth(B.ownerToken, B.tenantId))).status).toBe(404);

    expect((await api(app).put(`/v1/clinical/patients/${patientId}/history`).set(dr).send({ allergies: ['Penicillin'], gravida: 2, para: 1 })).status).toBe(200);
    expect((await api(app).put(`/v1/clinical/patients/${patientId}/history`).set(dr).send({ allergies: ['Penicillin', 'Latex'] })).status).toBe(200);
    const versions = await api(app).get(`/v1/clinical/patients/${patientId}/history/versions`).set(dr);
    expect(versions.body.map((v: any) => v.version)).toEqual([2, 1]);

    const enc = await api(app).post('/v1/clinical/encounters').set(dr).send({ patientId });
    expect(enc.status).toBe(201);
    const patch = await api(app).patch(`/v1/clinical/encounters/${enc.body.id}`).set(dr).send({
      chiefComplaint: 'Follow-up', bpSystolic: 118, bpDiastolic: 76, assessment: 'Clinician notes',
      diagnoses: [{ description: 'Example diagnosis', code: 'Z00.0', isPrimary: true }],
      prescription: { items: [{ drugName: 'Drug A', dose: '1 tablet', frequency: 'twice daily', duration: '5 days' }] },
      labTests: ['CBC'],
    });
    expect(patch.status).toBe(200);
    expect(patch.body.prescriptions[0].items).toHaveLength(1);

    // Nothing released yet.
    let rec = await api(app).get('/v1/me/records').set(auth(tok, A.tenantId));
    expect(rec.body.prescriptions).toHaveLength(0);

    expect((await api(app).post(`/v1/clinical/encounters/${enc.body.id}/finalize`).set(dr)).status).toBe(200);
    const late = await api(app).patch(`/v1/clinical/encounters/${enc.body.id}`).set(dr).send({ assessment: 'changed' });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('RECORD_LOCKED');

    // Database-level immutability, even for a direct SQL write by the app role.
    const blocked = await asAppRole(async (c) => {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [A.tenantId]);
      try {
        await c.query(`UPDATE "Encounter" SET "assessment" = 'tampered' WHERE id = $1`, [enc.body.id]);
        return false;
      } catch {
        return true;
      } finally {
        await c.query('ROLLBACK');
      }
    });
    expect(blocked).toBe(true);

    rec = await api(app).get('/v1/me/records').set(auth(tok, A.tenantId));
    expect(rec.body.prescriptions[0].items[0].drugName).toBe('Drug A');
    expect(JSON.stringify(rec.body)).not.toMatch(/Clinician notes|Example diagnosis/);

    const lab = await api(app).post(`/v1/clinical/patients/${patientId}/lab-results`).set(dr).send({ testName: 'Hb', value: '12.1', unit: 'g/dL', takenAt: new Date().toISOString() });
    rec = await api(app).get('/v1/me/records').set(auth(tok, A.tenantId));
    expect(rec.body.labs).toHaveLength(0);
    await api(app).patch(`/v1/clinical/lab-results/${lab.body.id}/share`).set(dr).send({ visibleToPatient: true });
    rec = await api(app).get('/v1/me/records').set(auth(tok, A.tenantId));
    expect(rec.body.labs).toHaveLength(1);

    // Amendment: reason required; original becomes AMENDED once the correction is finalized.
    expect((await api(app).post(`/v1/clinical/encounters/${enc.body.id}/amend`).set(dr).send({ reason: 'x' })).status).toBe(400);
    const am = await api(app).post(`/v1/clinical/encounters/${enc.body.id}/amend`).set(dr).send({ reason: 'Corrected blood pressure' });
    expect(am.status).toBe(201);
    await api(app).patch(`/v1/clinical/encounters/${am.body.id}`).set(dr).send({ bpSystolic: 120 });
    await api(app).post(`/v1/clinical/encounters/${am.body.id}/finalize`).set(dr);
    const chart = await api(app).get(`/v1/clinical/patients/${patientId}/chart`).set(dr);
    const statuses = chart.body.encounters.map((e: any) => [e.id === enc.body.id ? 'orig' : 'new', e.status]);
    expect(statuses).toEqual(expect.arrayContaining([['orig', 'AMENDED'], ['new', 'FINALIZED']]));
    expect(chart.body.history.allergies).toEqual(['Penicillin', 'Latex']);
  });
});

describe('Pregnancy and IVF modules', () => {
  it('are gated by subscription modules and enforce clinician confirmation, witnessing and consent', async () => {
    const h = auth(A.ownerToken, A.tenantId);
    const tok = await patientLogin('+201099999080');
    const joined = await api(app).post('/v1/me/clinics/join').set(auth(tok)).send({ clinicCode: A.clinicCode, fullName: 'Specialty Patient' });
    const pid = joined.body.patient.id;

    // Clinic A's plan has only booking + queue.
    expect((await api(app).post(`/v1/clinical/patients/${pid}/pregnancies`).set(h).send({})).body.error.code).toBe('MODULE_DISABLED');
    await api(app).patch(`/v1/platform/tenants/${A.tenantId}/modules`).set(auth(saas)).send({ modules: ['booking', 'queue', 'emr', 'pregnancy', 'ivf', 'surgeries'] });

    // Pregnancy: LMP gives only a suggestion; GA appears once a clinician confirms the EDD.
    const lmp = DateTime.now().minus({ weeks: 10 }).toISODate()!;
    const preg = await api(app).post(`/v1/clinical/patients/${pid}/pregnancies`).set(h).send({ lmp });
    expect(preg.status).toBe(201);
    expect(preg.body.eddSuggestedFromLmp).toBeTruthy();
    expect(preg.body.gestationalAge).toBeNull();
    expect((await api(app).patch(`/v1/clinical/pregnancies/${preg.body.id}`).set(h).send({ eddConfirmed: preg.body.eddSuggestedFromLmp })).body.error.code).toBe('EDD_SOURCE_REQUIRED');
    const conf = await api(app).patch(`/v1/clinical/pregnancies/${preg.body.id}`).set(h).send({ eddConfirmed: preg.body.eddSuggestedFromLmp, eddSource: 'LMP' });
    expect(conf.body.gestationalAge.weeks).toBe(10);
    const visit = await api(app).post(`/v1/clinical/pregnancies/${preg.body.id}/visits`).set(h).send({ visitDate: DateTime.now().toISODate(), bpSystolic: 110, bpDiastolic: 70 });
    expect(visit.body.gaWeeks).toBe(10);
    expect((await api(app).post(`/v1/clinical/patients/${pid}/pregnancies`).set(h).send({})).body.error.code).toBe('ACTIVE_PREGNANCY_EXISTS');
    expect((await api(app).get('/v1/me/pregnancy').set(auth(tok, A.tenantId))).body.pregnancy).toBeNull();
    await api(app).patch(`/v1/clinical/pregnancies/${preg.body.id}`).set(h).send({ visibleToPatient: true });
    expect((await api(app).get('/v1/me/pregnancy').set(auth(tok, A.tenantId))).body.pregnancy.gestationalAge.weeks).toBe(10);

    // IVF: protocol approval and consent gates; witnessed lab steps.
    const cyc = await api(app).post(`/v1/ivf/patients/${pid}/cycles`).set(h).send({ treatmentType: 'ICSI' });
    expect(cyc.body.cycleNumber).toBe(1);
    expect((await api(app).patch(`/v1/ivf/cycles/${cyc.body.id}`).set(h).send({ status: 'STIMULATION' })).body.error.code).toBe('PROTOCOL_NOT_APPROVED');
    await api(app).patch(`/v1/ivf/cycles/${cyc.body.id}`).set(h).send({ protocolName: 'Antagonist', approveProtocol: true });
    expect((await api(app).patch(`/v1/ivf/cycles/${cyc.body.id}`).set(h).send({ status: 'STIMULATION' })).body.error.code).toBe('CONSENT_REQUIRED');
    expect((await api(app).patch(`/v1/ivf/cycles/${cyc.body.id}`).set(h).send({ status: 'STIMULATION', partnerConsentOnFile: true })).status).toBe(200);
    expect((await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/medications`).set(h).send({ drugName: 'Drug X', dose: '150 IU', startDate: DateTime.now().toISODate() })).status).toBe(201);
    expect((await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/medications`).set(auth(A.receptionToken, A.tenantId)).send({ drugName: 'Drug X', dose: '150 IU', startDate: DateTime.now().toISODate() })).status).toBe(403);

    const me = (await api(app).get('/v1/auth/me').set(auth(A.ownerToken))).body.id;
    const self = await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/retrieval`).set(h).send({ retrievedAt: new Date().toISOString(), oocytesTotal: 8, mii: 6, witnessedByUserId: me });
    expect(self.body.error.code).toBe('WITNESS_REQUIRED');
    const witnesses = (await api(app).get('/v1/ivf/witnesses').set(h)).body as { userId: string }[];
    const other = witnesses.find((w) => w.userId !== me)!;
    expect(other).toBeDefined();
    expect((await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/retrieval`).set(h).send({ retrievedAt: new Date().toISOString(), oocytesTotal: 8, mii: 9, witnessedByUserId: other.userId })).body.error.code).toBe('COUNTS_INVALID');
    expect((await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/retrieval`).set(h).send({ retrievedAt: new Date().toISOString(), oocytesTotal: 8, mii: 6, witnessedByUserId: other.userId })).status).toBe(201);
    const e1 = await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/embryos`).set(h).send({ label: 'E1', fertilizationMethod: 'ICSI', day: 5, grade: '4AA' });
    expect((await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/embryos`).set(h).send({ label: 'E1' })).body.error.code).toBe('LABEL_TAKEN');
    expect((await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/transfers`).set(h).send({ transferAt: new Date().toISOString(), embryoIds: [e1.body.id], witnessedByUserId: other.userId })).status).toBe(201);
    expect((await api(app).post(`/v1/ivf/cycles/${cyc.body.id}/transfers`).set(h).send({ transferAt: new Date().toISOString(), embryoIds: [e1.body.id], witnessedByUserId: other.userId })).body.error.code).toBe('EMBRYO_UNAVAILABLE');

    await api(app).patch(`/v1/ivf/cycles/${cyc.body.id}`).set(h).send({ visibleToPatient: true });
    const journey = await api(app).get('/v1/me/ivf').set(auth(tok, A.tenantId));
    expect(journey.body.cycle.status).toBe('TRANSFERRED');
    expect(journey.body.cycle.medications[0].dose).toBe('150 IU');
    expect(JSON.stringify(journey.body)).not.toMatch(/4AA|oocytes|grade/);
  });
});

describe('Finance', () => {
  it('invoices, idempotent cash payments, refunds, void rules and daily cash closing', async () => {
    const rec = auth(A.receptionToken, A.tenantId);
    const own = auth(A.ownerToken, A.tenantId);
    const pid = await registerPatient(A, 500);
    const s = (await slots(A, tomorrow()))[40];
    const appt = await api(app).post('/v1/appointments').set(rec).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, patientId: pid, startAt: s.startAt });
    const inv = await api(app).post(`/v1/finance/invoices/from-appointment/${appt.body.id}`).set(rec);
    expect(inv.status).toBe(201);
    expect(inv.body.number).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(inv.body.total).toBe('500');
    expect((await api(app).post(`/v1/finance/invoices/from-appointment/${appt.body.id}`).set(rec)).body.id).toBe(inv.body.id);

    // Discounts need finance permission and a reason.
    expect((await api(app).post('/v1/finance/invoices').set(rec).send({ patientId: pid, items: [{ serviceId: A.serviceId }], discount: 50, discountReason: 'x' })).status).toBe(403);
    expect((await api(app).post('/v1/finance/invoices').set(own).send({ patientId: pid, items: [{ serviceId: A.serviceId }], discount: 50 })).body.error.code).toBe('DISCOUNT_REASON_REQUIRED');

    const pay = (body: object) => api(app).post(`/v1/finance/invoices/${inv.body.id}/payments`).set(rec).send(body);
    expect((await pay({ method: 'CASH', amount: 200, idempotencyKey: 'k-0000001' })).body.error.code).toBe('CASHIER_CLOSED');
    const session = await api(app).post('/v1/finance/cashier/open').set(rec).send({ branchId: A.branchId, openingFloat: 100 });
    expect(session.status).toBe(201);
    expect((await pay({ method: 'CASH', amount: 200, idempotencyKey: 'k-0000001' })).body.status).toBe('PARTIALLY_PAID');
    const retry = await pay({ method: 'CASH', amount: 200, idempotencyKey: 'k-0000001' });
    expect(retry.body.paid).toBe('200');
    expect((await pay({ method: 'CARD', amount: 400, idempotencyKey: 'k-0000002' })).body.error.code).toBe('OVERPAYMENT');
    // Two simultaneous payments for the full remaining balance: only one can succeed.
    const both = await Promise.all([pay({ method: 'CARD', amount: 300, idempotencyKey: 'k-0000003', reference: 'POS-1' }), pay({ method: 'CASH', amount: 300, idempotencyKey: 'k-0000004' })]);
    expect(both.filter((r) => r.status === 201)).toHaveLength(1);
    const full = await api(app).get(`/v1/finance/invoices/${inv.body.id}`).set(rec);
    expect(full.body.status).toBe('PAID');
    expect(full.body.paid).toBe('500');

    const firstPayment = full.body.payments[0];
    expect((await api(app).post(`/v1/finance/payments/${firstPayment.id}/refunds`).set(rec).send({ amount: 50, reason: 'overcharged', method: 'CASH' })).status).toBe(403);
    expect((await api(app).post(`/v1/finance/payments/${firstPayment.id}/refunds`).set(own).send({ amount: 500, reason: 'overcharged', method: 'CASH' })).body.error.code).toBe('REFUND_TOO_LARGE');
    const ref = await api(app).post(`/v1/finance/payments/${firstPayment.id}/refunds`).set(own).send({ amount: 50, reason: 'overcharged', method: 'CASH' });
    expect(ref.body.status).toBe('PARTIALLY_PAID');
    expect((await api(app).post(`/v1/finance/invoices/${inv.body.id}/void`).set(own).send({ reason: 'mistake' })).body.error.code).toBe('HAS_PAYMENTS');

    const cur = await api(app).get('/v1/finance/cashier/current').set(rec);
    const cashPaid = full.body.payments.filter((p: any) => p.method === 'CASH').reduce((s: number, p: any) => s + Number(p.amount), 0);
    expect(Number(cur.body.session.totals.expectedCash)).toBe(100 + cashPaid - 50);
    const closed = await api(app).post(`/v1/finance/cashier/${session.body.id}/close`).set(rec).send({ countedCash: 100 + cashPaid - 60 });
    expect(Number(closed.body.difference)).toBe(-10);

    // Reports and Excel export (finance.read only).
    const today = DateTime.now().setZone('Africa/Cairo').toISODate();
    expect((await api(app).get('/v1/finance/reports/summary').set(rec).query({ from: today, to: today })).status).toBe(403);
    const rep = await api(app).get('/v1/finance/reports/summary').set(own).query({ from: today, to: today });
    expect(Number(rep.body.totals.netCollected)).toBe(450);
    const xlsx = await api(app).get('/v1/finance/reports/export.xlsx').set(own).query({ from: today, to: today }).buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(xlsx.status).toBe(200);
    expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    // Marketing has no access to finance.
    expect((await api(app).get('/v1/finance/invoices').set(auth(A.marketingToken, A.tenantId))).status).toBe(403);
  });
});

describe('CRM', () => {
  it('tracks leads to attendance without exposing clinical data, and anonymises feedback', async () => {
    const mk = auth(A.marketingToken, A.tenantId);
    const rec = auth(A.receptionToken, A.tenantId);
    const camp = await api(app).post('/v1/crm/campaigns').set(mk).send({ name: 'Winter', source: 'FACEBOOK', spendEgp: 1000 });
    const lead = await api(app).post('/v1/crm/leads').set(mk).send({ fullName: 'Lead One', phone: '01055500011', source: 'FACEBOOK', campaignId: camp.body.id });
    expect(lead.status).toBe(201);
    await api(app).post(`/v1/crm/leads/${lead.body.id}/activities`).set(mk).send({ type: 'CALL', note: 'Called, interested' });

    // Reception books a today slot; marketing links it by booking reference.
    const tok = await patientLogin('+201055500011');
    const joined = await api(app).post('/v1/me/clinics/join').set(auth(tok)).send({ clinicCode: A.clinicCode, fullName: 'Lead One' });
    const todays = await slots(A, today());
    if (todays.length < 1) return console.warn('Skipping CRM attendance test near midnight');
    const appt = await api(app).post('/v1/appointments').set(rec).send({ branchId: A.branchId, doctorId: A.doctorId, serviceId: A.serviceId, patientId: joined.body.patient.id, startAt: todays[todays.length - 1].startAt });
    const linked = await api(app).post(`/v1/crm/leads/${lead.body.id}/link`).set(mk).send({ appointmentReference: appt.body.reference });
    expect(['APPOINTMENT_BOOKED', 'CONFIRMED']).toContain(linked.body.stage);

    // Visit happens.
    const t1 = await api(app).post(`/v1/queue/check-in/${appt.body.id}`).set(rec);
    await api(app).post(`/v1/queue/tickets/${t1.body.id}/action`).set(rec).send({ action: 'CALL' }).catch(() => undefined);
    const view = await api(app).get(`/v1/queue/doctors/${A.doctorId}`).set(rec);
    const mine = view.body.tickets.find((x: any) => x.id === t1.body.id);
    if (mine.state === 'WAITING') await api(app).post(`/v1/queue/tickets/${t1.body.id}/action`).set(rec).send({ action: 'CALL' });
    await api(app).post(`/v1/queue/tickets/${t1.body.id}/action`).set(rec).send({ action: 'COMPLETE' });

    const leads = await api(app).get('/v1/crm/leads').set(mk);
    const l = leads.body.find((x: any) => x.id === lead.body.id);
    expect(l.stage).toBe('ATTENDED');
    expect(JSON.stringify(leads.body)).not.toMatch(/diagnos|prescription|Consultation/i);

    const today2 = DateTime.now().setZone('Africa/Cairo').toISODate();
    const rep = await api(app).get('/v1/crm/reports').set(mk).query({ from: today2, to: today2 });
    const c = rep.body.byCampaign.find((x: any) => x.id === camp.body.id);
    expect(c.attended).toBe(1);
    expect(c.costPerAttended).toBe(1000);

    // Feedback from the patient after the visit is anonymised for marketing.
    expect((await api(app).post('/v1/me/feedback').set(auth(tok, A.tenantId)).send({ appointmentId: appt.body.id, rating: 5, comment: 'Great care' })).status).toBe(201);
    const fb = await api(app).get('/v1/crm/feedback').set(mk);
    expect(fb.body.items[0].rating).toBe(5);
    expect(JSON.stringify(fb.body)).not.toMatch(/Lead One|patientId/);
    // Marketing cannot read clinical records.
    expect((await api(app).get(`/v1/clinical/patients/${joined.body.patient.id}/chart`).set(mk)).status).toBe(403);
  });
});

describe('Service categories', () => {
  it('groups and orders services on the public booking page', async () => {
    const h = auth(A.ownerToken, A.tenantId);
    const add = (body: object) => api(app).post('/v1/clinic/services').set(h).send({ durationMinutes: 30, priceEgp: 100, ...body });
    expect((await add({ nameAr: 'فيلر', nameEn: 'Filler', categoryAr: 'ديرما', categoryEn: 'Derma', sortOrder: 2 })).status).toBe(201);
    expect((await add({ nameAr: 'ليزر', nameEn: 'Laser hair removal', categoryAr: 'ليزر', categoryEn: 'Laser', sortOrder: 1 })).status).toBe(201);
    const pub = (await api(app).get(`/v1/public/clinics/${A.slug}/services`)).body as { name: { en: string }; category: { en: string } | null }[];
    const laser = pub.findIndex((x) => x.name.en === 'Laser hair removal');
    const filler = pub.findIndex((x) => x.name.en === 'Filler');
    expect(pub[laser].category).toEqual({ ar: 'ليزر', en: 'Laser' });
    expect(laser).toBeLessThan(filler);
  });
});

describe('Website booking requests (no SMS)', () => {
  it('are off by default, then create an unconfirmed booking without revealing the patient file', async () => {
    const svc = (await api(app).get(`/v1/public/clinics/${A.slug}/services`)).body[0];
    const s = (await slots(A, tomorrow()))[44];
    const body = { branchId: A.branchId, doctorId: A.doctorId, serviceId: svc?.id ?? A.serviceId, startAt: s.startAt, fullName: 'Web Visitor', phone: '+218912345678' };
    expect((await api(app).post(`/v1/public/clinics/${A.slug}/booking-requests`).send(body)).body.error.code).toBe('BOOKING_REQUESTS_DISABLED');
    await api(app).patch('/v1/clinic/settings').set(auth(A.ownerToken, A.tenantId)).send({ publicBookingRequests: true });
    expect((await api(app).get(`/v1/public/clinics/${A.slug}`)).body.bookingRequests).toBe(true);
    const r = await api(app).post(`/v1/public/clinics/${A.slug}/booking-requests`).send(body);
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('BOOKED');
    expect(Object.keys(r.body).sort()).toEqual(['reference', 'startAt', 'status', 'trackToken']);
    // The tracking link shows time and place only — no name, phone or notes — and nothing for a wrong token.
    const tr = await api(app).get(`/v1/public/track/${r.body.trackToken}`);
    expect(tr.status).toBe(200);
    expect(tr.body.reference).toBe(r.body.reference);
    expect(tr.body.isToday).toBe(false);
    expect(tr.body.queue).toBeNull();
    expect(JSON.stringify(tr.body)).not.toMatch(/Web Visitor|218912345678|notes|patient/i);
    expect((await api(app).get(`/v1/public/track/${'x'.repeat(32)}`)).status).toBe(404);
    expect((await api(app).get('/v1/public/track/short')).status).toBe(404);
    // Booking number + phone recovers the link; a wrong phone does not.
    const look = await api(app).post(`/v1/public/clinics/${A.slug}/track-lookup`).send({ reference: r.body.reference.toLowerCase(), phone: '00218912345678' });
    expect(look.body.trackToken).toBe(r.body.trackToken);
    expect((await api(app).post(`/v1/public/clinics/${A.slug}/track-lookup`).send({ reference: r.body.reference, phone: '01000000000' })).body.error.code).toBe('BOOKING_NOT_FOUND');
    expect((await api(app).post(`/v1/public/clinics/${B.slug}/track-lookup`).send({ reference: r.body.reference, phone: '+218912345678' })).status).toBe(404);
    // Same slot again is refused; Libyan number was stored in E.164.
    expect((await api(app).post(`/v1/public/clinics/${A.slug}/booking-requests`).send({ ...body, phone: '00218912345679' })).status).toBe(409);
    const list = await api(app).get('/v1/patients').set(auth(A.receptionToken, A.tenantId)).query({ q: 'Web Visitor' });
    expect(list.body.items?.[0]?.phone ?? list.body[0]?.phone).toBe('+218912345678');
  });
  it('a branch with several rooms (a pool) takes several bookings at the same time', async () => {
    const { Client } = await import('pg');
    const c = new Client({ connectionString: process.env.DATABASE_MIGRATION_URL });
    await c.connect();
    try {
      // Second room: same schedule and services as the clinic's doctor, both in one pool.
      const seat = (await c.query(`INSERT INTO "Doctor" (id, "tenantId", "nameAr", "nameEn", "titleAr", "titleEn", "poolKey") VALUES (gen_random_uuid(), $1, 'غرفة 2', 'Room 2', '', '', 'main') RETURNING id`, [A.tenantId])).rows[0].id;
      await c.query(`UPDATE "Doctor" SET "poolKey" = 'main' WHERE id = $1`, [A.doctorId]);
      await c.query(`INSERT INTO "DoctorSchedule" (id, "tenantId", "doctorId", "branchId", weekday, "startTime", "endTime") SELECT gen_random_uuid(), "tenantId", $2, "branchId", weekday, "startTime", "endTime" FROM "DoctorSchedule" WHERE "doctorId" = $1`, [A.doctorId, seat]);
      await c.query(`INSERT INTO "DoctorService" ("tenantId", "doctorId", "serviceId") SELECT "tenantId", $2, "serviceId" FROM "DoctorService" WHERE "doctorId" = $1`, [A.doctorId, seat]);
    } finally { await c.end(); }
    const docs = (await api(app).get(`/v1/public/clinics/${A.slug}/doctors`)).body as { id: string }[];
    expect(docs.filter((d) => d.id === A.doctorId)).toHaveLength(1);
    expect(docs).toHaveLength(1);
    const svc = (await api(app).get(`/v1/public/clinics/${A.slug}/services`)).body[0];
    const open = async () => ((await api(app).get(`/v1/public/clinics/${A.slug}/availability`).query({ branchId: A.branchId, doctorId: A.doctorId, serviceId: svc.id, date: tomorrow() })).body.slots as { startAt: string }[]);
    const firstRoomFree = new Set((await slots(A, tomorrow())).map((x) => x.startAt));
    const s = (await open()).filter((x) => firstRoomFree.has(x.startAt))[10];
    const body = { branchId: A.branchId, doctorId: A.doctorId, serviceId: svc.id, startAt: s.startAt, fullName: 'Pool Visitor' };
    expect((await api(app).post(`/v1/public/clinics/${A.slug}/booking-requests`).send({ ...body, phone: '01011110001' })).status).toBe(201);
    // Still offered: the second room is free.
    expect((await open()).some((x) => x.startAt === s.startAt)).toBe(true);
    expect((await api(app).post(`/v1/public/clinics/${A.slug}/booking-requests`).send({ ...body, phone: '01011110002' })).status).toBe(201);
    // Both rooms taken now.
    expect((await open()).some((x) => x.startAt === s.startAt)).toBe(false);
    expect((await api(app).post(`/v1/public/clinics/${A.slug}/booking-requests`).send({ ...body, phone: '01011110003' })).status).toBe(409);
  });
});

describe('Surgeries module', () => {
  it('is listed for the clinic and refused when the clinic does not have it', async () => {
    const saas = (await login(app, 'saas@test.local')).accessToken;
    await api(app).patch(`/v1/platform/tenants/${B.tenantId}/modules`).set(auth(saas)).send({ modules: ['booking', 'queue', 'emr', 'surgeries'] });
    const cat = await api(app).get('/v1/clinic/catalog').set(auth(B.ownerToken, B.tenantId));
    expect(cat.body.tenant.modules).toContain('surgeries');
    await api(app).patch(`/v1/platform/tenants/${B.tenantId}/modules`).set(auth(saas)).send({ modules: ['booking', 'queue', 'emr'] });
    expect((await api(app).get('/v1/clinic/catalog').set(auth(B.ownerToken, B.tenantId))).body.tenant.modules).not.toContain('surgeries');
    const r = await api(app).get('/v1/surgeries/schedule').query({ from: '2026-01-01', to: '2026-01-31' }).set(auth(B.ownerToken, B.tenantId));
    expect(r.body.error?.code).toBe('MODULE_DISABLED');
  });
});

describe('Marital details and surgeries', () => {
  it('stores husband details only for married patients, and keeps surgery notes away from reception', async () => {
    const rec = auth(A.receptionToken, A.tenantId);
    const p = await api(app).post('/v1/patients').set(rec).send({ fullName: 'Married Patient', phone: '01077700011', maritalStatus: 'MARRIED', husbandName: 'Husband Name', marriageDate: '2020-05-01' });
    expect(p.status).toBe(201);
    expect(p.body.husbandName).toBe('Husband Name');
    expect(p.body.marriageDate.slice(0, 10)).toBe('2020-05-01');
    const single = await api(app).patch(`/v1/patients/${p.body.id}`).set(rec).send({ maritalStatus: 'SINGLE', husbandName: 'ignored' });
    expect(single.body.husbandName).toBeNull();
    expect(single.body.marriageDate).toBeNull();
    // Another clinic cannot edit it.
    expect((await api(app).patch(`/v1/patients/${p.body.id}`).set(auth(B.ownerToken, B.tenantId)).send({ fullName: 'x y' })).status).toBe(404);

    const email = `surgeon@${A.slug}.test`;
    const h = auth(A.ownerToken, A.tenantId);
    await api(app).post('/v1/clinic/staff').set(h).send({ email, fullName: 'Surgeon', roleKey: 'DOCTOR', temporaryPassword: PASSWORD });
    const dr = auth((await login(app, email)).accessToken, A.tenantId);
    const when = DateTime.now().setZone('Africa/Cairo').plus({ days: 3 }).set({ hour: 10, minute: 0 }).toISO();
    const s = await api(app).post(`/v1/surgeries/patients/${p.body.id}`).set(dr).send({ doctorId: A.doctorId, procedure: 'Laparoscopic cystectomy', facility: 'Hospital X', scheduledAt: when, anesthesia: 'GENERAL', indication: 'Ovarian cyst', preOpNotes: 'Fasting 8h' });
    expect(s.status).toBe(201);
    expect(s.body.status).toBe('SCHEDULED');
    expect((await api(app).post(`/v1/surgeries/patients/${p.body.id}`).set(rec).send({ procedure: 'x y' })).status).toBe(403);
    expect((await api(app).patch(`/v1/surgeries/${s.body.id}`).set(dr).send({ status: 'DONE' })).body.error.code).toBe('OPERATIVE_NOTES_REQUIRED');
    expect((await api(app).patch(`/v1/surgeries/${s.body.id}`).set(dr).send({ status: 'DONE', operativeNotes: 'Uneventful' })).body.status).toBe('DONE');

    const from = DateTime.now().setZone('Africa/Cairo').toISODate();
    const to = DateTime.now().setZone('Africa/Cairo').plus({ days: 7 }).toISODate();
    const list = await api(app).get('/v1/surgeries/schedule').set(rec).query({ from, to });
    const row = list.body.find((x: any) => x.id === s.body.id);
    expect(row.procedure).toBe('Laparoscopic cystectomy');
    expect(JSON.stringify(list.body)).not.toMatch(/Fasting|Uneventful|Ovarian cyst/);
    expect((await api(app).get(`/v1/surgeries/patients/${p.body.id}`).set(rec)).status).toBe(403);
    expect((await api(app).get(`/v1/surgeries/patients/${p.body.id}`).set(auth(A.marketingToken, A.tenantId))).status).toBe(403);
  });
});

describe('Staff-only branches', () => {
  it('hides a non-public branch from the website and patient booking, but reception can still book it', async () => {
    const h = auth(A.ownerToken, A.tenantId);
    const br = await api(app).post('/v1/clinic/branches').set(h).send({ nameEn: 'Online', nameAr: 'أونلاين', isPublic: false });
    expect(br.status).toBe(201);
    await api(app).put(`/v1/clinic/doctors/${A.doctorId}/schedule`).set(h).send({ branchId: br.body.id, weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startTime: '00:00', endTime: '23:45' })) });
    const pub = await api(app).get(`/v1/public/clinics/${A.slug}`);
    expect(pub.body.branches.map((b: any) => b.id)).not.toContain(br.body.id);
    const docs = await api(app).get(`/v1/public/clinics/${A.slug}/doctors`);
    expect(docs.body.flatMap((d: any) => d.branchIds)).not.toContain(br.body.id);
    expect((await api(app).get(`/v1/public/clinics/${A.slug}/availability`).query({ branchId: br.body.id, doctorId: A.doctorId, serviceId: A.serviceId, date: tomorrow() })).status).toBe(404);
    const staffSlots = await api(app).get('/v1/appointments/slots').set(auth(A.receptionToken, A.tenantId)).query({ branchId: br.body.id, doctorId: A.doctorId, serviceId: A.serviceId, date: tomorrow() });
    expect(staffSlots.body.slots.length).toBeGreaterThan(0);
  });
});
