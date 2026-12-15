/**
 * Synthetic demo data ONLY — every person, phone number and appointment here is fictional.
 * Refuses to run when NODE_ENV=production. Demo passwords come from SEED_DEMO_PASSWORD.
 */
import 'dotenv/config';
import * as argon2 from 'argon2';
import { DateTime } from 'luxon';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { DEFAULT_ROLES } from '@lm/shared';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data in production.');
  process.exit(1);
}
const PASSWORD = process.env.SEED_DEMO_PASSWORD;
if (!PASSWORD || PASSWORD.length < 12) {
  console.error('Set SEED_DEMO_PASSWORD (min 12 chars) in apps/api/.env before seeding.');
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_MIGRATION_URL! }) });
const TZ = 'Africa/Cairo';

const FIRST = ['Salma', 'Nour', 'Mariam', 'Habiba', 'Farida', 'Yasmin', 'Laila', 'Hana', 'Dina', 'Rana', 'Malak', 'Jana', 'Reem', 'Aya', 'Sara'];
const FIRST_AR = ['سلمى', 'نور', 'مريم', 'حبيبة', 'فريدة', 'ياسمين', 'ليلى', 'هنا', 'دينا', 'رنا', 'ملك', 'جنى', 'ريم', 'آية', 'سارة'];
const LAST_AR = ['عبد الحميد', 'الشريف', 'منصور', 'فؤاد', 'السيد'];

async function main() {
  const hash = await argon2.hash(PASSWORD!, { type: argon2.argon2id });

  // Wipe demo tenant if re-seeding (demo only).
  const old = await db.tenant.findUnique({ where: { slug: 'demo-clinic' } });
  if (old) {
    const t = old.id;
    // Demo reset only: bypass immutability triggers (superuser, this transaction only).
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
      for (const table of ['CryoRecord', 'EmbryoTransfer', 'Embryo', 'EggRetrieval', 'FollicleScan', 'IvfMedication', 'IvfCycle', 'DeliveryRecord', 'PregnancyScheduleItem', 'AntenatalVisit', 'Pregnancy', 'PrescriptionItem', 'Prescription', 'Diagnosis', 'LabResult', 'LabOrder', 'UltrasoundRecord', 'Encounter', 'MedicalHistoryVersion', 'QueueEvent', 'QueueTicket', 'QueueDay', 'WaitingListEntry', 'Appointment', 'Notification', 'Consent', 'AuditLog', 'Patient', 'ScheduleException', 'DoctorSchedule', 'DoctorService', 'Doctor', 'Service', 'TenantMembership', 'Role', 'Branch', 'FeatureFlag', 'Subscription', 'TenantSettings', 'TenantDomain']) {
        await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "tenantId" = $1::uuid`, t);
      }
      await tx.tenant.delete({ where: { id: t } });
    }, { timeout: 60000 });
  }

  const plans = [
    { code: 'starter', nameEn: 'Starter', nameAr: 'المبتدئ', priceEgp: 2500, maxDoctors: 1, maxBranches: 1, maxStaff: 6, modules: ['booking', 'queue'] },
    { code: 'clinic', nameEn: 'Clinic', nameAr: 'العيادة', priceEgp: 6000, maxDoctors: 3, maxBranches: 2, maxStaff: 20, modules: ['booking', 'queue', 'emr', 'pregnancy', 'finance', 'crm'] },
    { code: 'fertility', nameEn: 'Fertility Center', nameAr: 'مركز الخصوبة', priceEgp: 15000, maxDoctors: 10, maxBranches: 5, maxStaff: 60, modules: ['booking', 'queue', 'emr', 'pregnancy', 'ivf', 'finance', 'crm'] },
  ];
  for (const p of plans) {
    await db.subscriptionPlan.upsert({ where: { code: p.code }, update: p, create: { ...p, billingPeriod: 'MONTHLY' } });
  }
  const plan = await db.subscriptionPlan.findUniqueOrThrow({ where: { code: 'fertility' } });

  const owner = await db.user.upsert({
    where: { email: 'owner@platform.demo' }, update: { passwordHash: hash },
    create: { email: 'owner@platform.demo', fullName: 'Platform Owner (demo)', passwordHash: hash, platformRole: 'SAAS_OWNER' },
  });

  const tenant = await db.tenant.create({
    data: {
      slug: 'demo-clinic', clinicCode: 'DEMO26', nameEn: 'Demo Women\'s Health Clinic', nameAr: 'عيادة صحة المرأة (تجريبية)',
      status: 'ACTIVE', setupCompletedAt: new Date(),
      settings: { create: { bookingWindowDays: 30, minBookingNoticeMinutes: 30, cancellationNoticeHours: 12, queueNotifyAhead: 2, slotIntervalMinutes: 15 } },
      subscriptions: { create: { planId: plan.id, status: 'ACTIVE', startsAt: new Date(), endsAt: DateTime.now().plus({ months: 1 }).toJSDate() } },
      featureFlags: { create: plan.modules.map((key) => ({ key })) },
    },
  });
  const T = tenant.id;

  const roles: Record<string, string> = {};
  for (const [key, r] of Object.entries(DEFAULT_ROLES)) {
    roles[key] = (await db.role.create({ data: { tenantId: T, key, nameEn: r.nameEn, nameAr: r.nameAr, isSystem: true, permissions: r.permissions } })).id;
  }
  const branch = await db.branch.create({ data: { tenantId: T, nameEn: 'Main Branch', nameAr: 'الفرع الرئيسي', address: '12 Demo Street, Smouha, Alexandria (fictional)' } });

  const staff = [
    { email: 'owner@clinic.demo', fullName: 'Clinic Owner (demo)', role: 'CLINIC_OWNER' },
    { email: 'doctor@clinic.demo', fullName: 'د. هالة منصور', role: 'DOCTOR' },
    { email: 'reception@clinic.demo', fullName: 'Reception Desk (demo)', role: 'RECEPTIONIST' },
    { email: 'nurse@clinic.demo', fullName: 'Nurse (demo)', role: 'NURSE' },
    { email: 'accountant@clinic.demo', fullName: 'Accountant (demo)', role: 'ACCOUNTANT' },
    { email: 'marketing@clinic.demo', fullName: 'Marketing (demo)', role: 'MARKETING_MANAGER' },
    { email: 'embryology@clinic.demo', fullName: 'Embryologist (demo)', role: 'EMBRYOLOGIST' },
  ];
  const memberships: Record<string, string> = {};
  for (const s of staff) {
    const u = await db.user.upsert({ where: { email: s.email }, update: { passwordHash: hash, fullName: s.fullName }, create: { email: s.email, fullName: s.fullName, passwordHash: hash } });
    memberships[s.role] = (await db.tenantMembership.create({ data: { tenantId: T, userId: u.id, roleId: roles[s.role] } })).id;
  }

  const services = await Promise.all(
    [
      { nameEn: 'Gynecology consultation', nameAr: 'كشف نساء', durationMinutes: 20, priceEgp: 500 },
      { nameEn: 'Pregnancy follow-up', nameAr: 'متابعة حمل', durationMinutes: 20, priceEgp: 450 },
      { nameEn: 'Ultrasound scan', nameAr: 'سونار', durationMinutes: 15, priceEgp: 350 },
      { nameEn: 'Fertility consultation', nameAr: 'استشارة تأخر إنجاب', durationMinutes: 30, priceEgp: 800 },
      { nameEn: 'Follow-up visit', nameAr: 'إعادة كشف', durationMinutes: 15, priceEgp: 0 },
    ].map((s) => db.service.create({ data: { tenantId: T, ...s } })),
  );
  const doctor = await db.doctor.create({
    data: {
      tenantId: T, membershipId: memberships.DOCTOR, nameEn: 'Dr. Hala Mansour', nameAr: 'د. هالة منصور',
      titleEn: 'Consultant, Obstetrics & Gynecology', titleAr: 'استشاري أمراض النساء والتوليد',
      bioEn: 'Fictional doctor profile for the demo environment.', bioAr: 'ملف طبيب تجريبي لبيئة العرض.',
    },
  });
  await db.doctorService.createMany({ data: services.map((s) => ({ tenantId: T, doctorId: doctor.id, serviceId: s.id })) });
  // Saturday–Thursday (ISO 6,7,1,2,3,4); Friday off. Two shifts.
  for (const weekday of [6, 7, 1, 2, 3, 4]) {
    await db.doctorSchedule.createMany({
      data: [
        { tenantId: T, doctorId: doctor.id, branchId: branch.id, weekday, startTime: '10:00', endTime: '14:00' },
        { tenantId: T, doctorId: doctor.id, branchId: branch.id, weekday, startTime: '16:00', endTime: '22:00' },
      ],
    });
  }

  const patients: { id: string }[] = [];
  for (let i = 0; i < 30; i++) {
    const nameEn = `${FIRST[i % FIRST.length]} Demo-${String(i + 1).padStart(2, '0')}`;
    const nameAr = `${FIRST_AR[i % FIRST_AR.length]} ${LAST_AR[i % LAST_AR.length]} (تجريبي)`;
    patients.push(
      await db.patient.create({
        data: {
          tenantId: T, mrn: `P26${String(100001 + i)}`, fullName: i % 2 ? nameEn : nameAr,
          phone: `+20100000${String(1000 + i)}`.slice(0, 13),
          dateOfBirth: new Date(Date.UTC(1985 + (i % 15), i % 12, 1 + (i % 27))),
        },
      }),
    );
  }

  // Appointments: past (completed / no-show / cancelled), today (mixed, some checked in), future (booked).
  const now = DateTime.now().setZone(TZ);
  const today = now.toISODate()!;
  let refN = 1000;
  const mk = async (date: string, hhmm: string, pi: number, si: number, status: any, source: any = 'RECEPTION') => {
    const start = DateTime.fromISO(`${date}T${hhmm}`, { zone: TZ });
    const svc = services[si];
    return db.appointment.create({
      data: {
        tenantId: T, reference: `BK-DEMO${refN++}`, branchId: branch.id, doctorId: doctor.id, serviceId: svc.id, patientId: patients[pi].id,
        startAt: start.toJSDate(), endAt: start.plus({ minutes: svc.durationMinutes }).toJSDate(), serviceDate: new Date(`${date}T00:00:00Z`),
        status, source, priceEgp: svc.priceEgp, paymentMethod: 'CLINIC',
      },
    });
  };
  for (let d = 1; d <= 6; d++) {
    const date = now.minus({ days: d }).toISODate()!;
    await mk(date, '10:00', d, 0, 'COMPLETED');
    await mk(date, '10:30', d + 6, 1, d % 3 === 0 ? 'NO_SHOW' : 'COMPLETED', 'PATIENT_APP');
    await mk(date, '11:00', d + 12, 2, d % 2 === 0 ? 'CANCELLED' : 'COMPLETED', 'WEBSITE');
  }
  const todaySlots = ['16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'];
  const todayAppts = [];
  for (let i = 0; i < todaySlots.length; i++) {
    todayAppts.push(await mk(today, todaySlots[i], 18 + (i % 12), i % 4, i < 6 ? 'CHECKED_IN' : 'CONFIRMED', i % 3 === 0 ? 'PATIENT_APP' : 'RECEPTION'));
  }
  for (let d = 1; d <= 5; d++) {
    const date = now.plus({ days: d }).toISODate()!;
    await mk(date, '10:00', (d * 3) % 30, d % 5, 'BOOKED', 'PATIENT_APP');
    await mk(date, '17:00', (d * 5) % 30, (d + 1) % 5, 'CONFIRMED');
  }

  // Today's queue: 6 checked-in — 1 completed, 1 in consultation, 4 waiting.
  const states = ['COMPLETED', 'IN_CONSULTATION', 'WAITING', 'WAITING', 'WAITING', 'WAITING'] as const;
  for (let i = 0; i < 6; i++) {
    const a = todayAppts[i];
    const checkedIn = now.minus({ minutes: 90 - i * 12 });
    const ticket = await db.queueTicket.create({
      data: {
        tenantId: T, branchId: branch.id, doctorId: doctor.id, patientId: a.patientId, appointmentId: a.id,
        serviceDate: new Date(`${today}T00:00:00Z`), number: i + 1, label: String(i + 1).padStart(3, '0'), state: states[i],
        sortKey: (i + 1) * 1000, expectedMinutes: 20, checkedInAt: checkedIn.toJSDate(),
        calledAt: i < 2 ? checkedIn.plus({ minutes: 10 }).toJSDate() : null,
        startedAt: i < 2 ? checkedIn.plus({ minutes: 11 }).toJSDate() : null,
        completedAt: i === 0 ? checkedIn.plus({ minutes: 29 }).toJSDate() : null,
        callCount: i < 2 ? 1 : 0,
      },
    });
    await db.queueEvent.create({ data: { tenantId: T, ticketId: ticket.id, action: 'CHECK_IN', toState: 'WAITING' } });
    if (states[i] === 'COMPLETED') await db.appointment.update({ where: { id: a.id }, data: { status: 'COMPLETED' } });
  }
  await db.queueDay.create({ data: { tenantId: T, doctorId: doctor.id, serviceDate: new Date(`${today}T00:00:00Z`), lastNumber: 6 } });

  // Synthetic medical records (fictional) for a few patients: background + one signed past visit.
  const drUser = await db.user.findUniqueOrThrow({ where: { email: 'doctor@clinic.demo' } });
  for (let i = 0; i < 8; i++) {
    const pt = patients[i];
    await db.medicalHistoryVersion.create({
      data: {
        tenantId: T, patientId: pt.id, version: 1, recordedByUserId: drUser.id,
        bloodGroup: ['A+', 'O+', 'B+', 'AB+'][i % 4], allergies: i % 3 === 0 ? ['Penicillin'] : [],
        gravida: i % 4, para: Math.max(0, (i % 4) - 1), abortions: i % 4 > 1 ? 1 : 0,
        gynecologicHistory: 'Demo: regular cycles (synthetic data).',
      },
    });
    const visitDay = now.minus({ days: 10 + i });
    const enc = await db.encounter.create({
      data: {
        tenantId: T, patientId: pt.id, doctorId: doctor.id, encounterDate: visitDay.toJSDate(), createdByUserId: drUser.id,
        chiefComplaint: 'Routine follow-up (demo)', bpSystolic: 110 + i, bpDiastolic: 70 + (i % 5), weightKg: 60 + i,
        assessment: 'Synthetic demo note.', plan: 'Review in 4 weeks (demo).',
      },
    });
    await db.diagnosis.create({ data: { tenantId: T, encounterId: enc.id, description: 'Demo diagnosis (synthetic)', isPrimary: true } });
    const rx = await db.prescription.create({ data: { tenantId: T, encounterId: enc.id, patientId: pt.id } });
    await db.prescriptionItem.create({ data: { tenantId: T, prescriptionId: rx.id, position: 0, drugName: 'Demo medicine', dose: '1 tablet', frequency: 'once daily', duration: '30 days' } });
    await db.prescription.update({ where: { id: rx.id }, data: { status: 'FINAL', issuedAt: visitDay.toJSDate() } });
    await db.encounter.update({ where: { id: enc.id }, data: { status: 'FINALIZED', finalizedAt: visitDay.toJSDate(), finalizedByUserId: drUser.id } });
    await db.labResult.create({ data: { tenantId: T, patientId: pt.id, testName: 'Hemoglobin', value: String(11 + (i % 3)), unit: 'g/dL', referenceRange: '12–16', takenAt: visitDay.toJSDate(), visibleToPatient: i % 2 === 0, recordedByUserId: drUser.id } });
  }

  // Synthetic pregnancy (patient 9) and IVF cycle (patient 10).
  const eddDemo = now.plus({ weeks: 26 }).toISODate()!;
  const preg = await db.pregnancy.create({
    data: {
      tenantId: T, patientId: patients[8].id, lmp: new Date(`${now.minus({ weeks: 14 }).toISODate()}T00:00:00Z`),
      eddConfirmed: new Date(`${eddDemo}T00:00:00Z`), eddSource: 'ULTRASOUND', eddConfirmedBy: drUser.id, eddConfirmedAt: new Date(),
      visibleToPatient: true, createdByUserId: drUser.id,
    },
  });
  for (const w of [8, 12]) {
    await db.antenatalVisit.create({ data: { tenantId: T, pregnancyId: preg.id, visitDate: new Date(`${now.minus({ weeks: 14 - w }).toISODate()}T00:00:00Z`), gaWeeks: w, gaDays: 0, bpSystolic: 112, bpDiastolic: 72, weightKg: 64, fetalHeartRate: w >= 12 ? 156 : null, recordedByUserId: drUser.id } });
  }
  await db.pregnancyScheduleItem.createMany({ data: [
    { tenantId: T, pregnancyId: preg.id, title: 'Anomaly scan (demo)', dueDate: new Date(`${now.plus({ weeks: 6 }).toISODate()}T00:00:00Z`) },
    { tenantId: T, pregnancyId: preg.id, title: 'Glucose test (demo)', dueDate: new Date(`${now.plus({ weeks: 12 }).toISODate()}T00:00:00Z`) },
  ] });
  const cyc = await db.ivfCycle.create({
    data: {
      tenantId: T, patientId: patients[9].id, cycleNumber: 1, treatmentType: 'ICSI', status: 'STIMULATION', startDate: new Date(`${now.minus({ days: 6 }).toISODate()}T00:00:00Z`),
      partnerConsentOnFile: true, protocolName: 'Antagonist (demo)', protocolApprovedBy: drUser.id, protocolApprovedAt: new Date(), visibleToPatient: true, createdByUserId: drUser.id,
    },
  });
  await db.ivfMedication.create({ data: { tenantId: T, cycleId: cyc.id, drugName: 'Demo FSH', dose: 'As prescribed (demo)', timeOfDay: '20:00', startDate: new Date(`${now.minus({ days: 6 }).toISODate()}T00:00:00Z`), approvedByUserId: drUser.id } });
  await db.follicleScan.create({ data: { tenantId: T, cycleId: cyc.id, scanDate: new Date(`${now.minus({ days: 1 }).toISODate()}T00:00:00Z`), cycleDay: 8, endometriumMm: 8.5, rightFollicles: [12, 13.5, 14], leftFollicles: [11, 12.5], recordedByUserId: drUser.id } });

  console.log('Seeded demo tenant "demo-clinic" (clinic code DEMO26) with synthetic data.');
  console.log('Demo staff logins (password = SEED_DEMO_PASSWORD): ' + staff.map((s) => s.email).join(', ') + ', owner@platform.demo');
  console.log('Not yet seeded: invoices/payments, CRM leads.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
