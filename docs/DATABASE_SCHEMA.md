# Database schema

The source of truth is `apps/api/prisma/schema.prisma`. Migrations live in `apps/api/prisma/migrations/`:
- `20261215000000_init`: tables, enums, indexes and composite foreign keys.
- `20261215000100_integrity_rls`: the double-booking exclusion constraint, check constraints, row-level security policies on 21 tenant tables, and least-privilege grants. `AuditLog` and `QueueEvent` are append-only for the app role.

## Implemented (Phases 1–2)
Global: `SubscriptionPlan`, `Tenant`, `User`, `PatientAccount`, `RefreshToken`

Tenant-scoped (RLS): `TenantDomain`, `TenantSettings`, `Subscription`, `FeatureFlag`, `Branch`, `Role`, `TenantMembership`, `Doctor`, `Service`, `DoctorService`, `DoctorSchedule`, `ScheduleException`, `Patient`, `Appointment`, `WaitingListEntry`, `QueueDay`, `QueueTicket`, `QueueEvent`, `Notification`, `Consent`, `AuditLog`

Notes:
- `Permission` is a code catalog (`packages/shared/src/permissions.ts`). It is stored on `Role.permissions[]`, so custom roles are rows, not code.
- `PatientAccount` (phone + OTP identity) is global. It links to one `Patient` file per clinic, so a patient can use several clinics with one phone number while the files stay separate.
- Every tenant table carries `tenantId` plus `@@unique([tenantId, id])`. Child relations reference `(tenantId, id)`.

## ERD (implemented part)
```mermaid
erDiagram
  Tenant ||--o{ Branch : has
  Tenant ||--o{ Role : has
  Tenant ||--o{ TenantMembership : has
  Tenant ||--|| TenantSettings : has
  Tenant ||--o{ Subscription : has
  SubscriptionPlan ||--o{ Subscription : prices
  User ||--o{ TenantMembership : joins
  Role ||--o{ TenantMembership : grants
  TenantMembership |o--o| Doctor : "is"
  Doctor ||--o{ DoctorService : offers
  Service ||--o{ DoctorService : "offered by"
  Doctor ||--o{ DoctorSchedule : works
  Branch ||--o{ DoctorSchedule : at
  Doctor ||--o{ ScheduleException : blocks
  PatientAccount ||--o{ Patient : "links (one per clinic)"
  Patient ||--o{ Appointment : books
  Doctor ||--o{ Appointment : sees
  Service ||--o{ Appointment : for
  Branch ||--o{ Appointment : at
  Appointment |o--o| QueueTicket : "checked in as"
  Patient ||--o{ QueueTicket : holds
  QueueTicket ||--o{ QueueEvent : history
  Doctor ||--o{ QueueDay : "daily queue"
  Patient ||--o{ WaitingListEntry : waits
```

## Planned (Phases 3–4), same tenant pattern
`Encounters` (versioned; finalized rows immutable, amendments as new versions), `MedicalHistory`, `Diagnoses`, `Prescriptions`/`PrescriptionItems`, `LabOrders`/`LabResults`, `MedicalFiles` (private S3 keys + expiring URLs), `Pregnancies`, `AntenatalVisits`, `UltrasoundRecords`, `DeliveryRecords`, `IVFCycles`, `IVFProtocols`, `MedicationSchedules` (clinician-entered only), `FollicleMonitoring`, `EggRetrievals`, `Embryos`, `EmbryoTransfers`, `CryopreservationRecords`, `Invoices`/`InvoiceItems`, `Payments` (provider id + idempotency key, no card data), `Refunds`, `Expenses`, `CashierSessions`, `Leads`/`LeadActivities`/`FollowUpTasks` (marketing schema separate from clinical).

Clinical tables will also get a `visibleToPatient`/`approvedAt` flag, so the app shows approved items only.
