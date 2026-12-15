-- Reviewed hand-written migration: booking integrity, tenant row-level security, least-privilege grants.
-- Prerequisite: the application role (default "clinic_app") exists — see infra/db/init.sql.

-- ─── 1. Double-booking protection ────────────────────────────────────────────
-- A doctor can never hold two active appointments whose [startAt, endAt) ranges overlap.
-- Enforced by PostgreSQL itself, so concurrent requests cannot race past it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_time_order_chk" CHECK ("endAt" > "startAt");

ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_no_overlap"
  EXCLUDE USING gist (
    "tenantId" WITH =,
    "doctorId" WITH =,
    tstzrange("startAt", "endAt", '[)') WITH &&
  ) WHERE ("status" IN ('BOOKED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'));

ALTER TABLE "QueueTicket" ADD CONSTRAINT "QueueTicket_number_positive_chk" CHECK ("number" > 0);
ALTER TABLE "QueueDay" ADD CONSTRAINT "QueueDay_delay_range_chk" CHECK ("delayMinutes" BETWEEN 0 AND 600);

-- ─── 2. Row-level security ───────────────────────────────────────────────────
-- Every request that touches tenant data runs inside a transaction that sets
-- app.tenant_id (from the verified membership, never from the client).
-- app.rls_bypass='on' is set only by a small number of audited system paths
-- (authentication lookups, platform tenant provisioning, seeding).
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION app_rls_bypass() RETURNS boolean
  LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.rls_bypass', true), '') = 'on' $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'TenantDomain','TenantSettings','Subscription','FeatureFlag','Branch','Role','TenantMembership',
    'Doctor','Service','DoctorService','DoctorSchedule','ScheduleException','Patient','Appointment',
    'WaitingListEntry','QueueDay','QueueTicket','QueueEvent','Notification','Consent','AuditLog'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("tenantId" = app_current_tenant() OR app_rls_bypass()) '
      'WITH CHECK ("tenantId" = app_current_tenant() OR app_rls_bypass())', t);
  END LOOP;
END $$;

-- ─── 3. Least-privilege grants for the application role ──────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
    GRANT USAGE ON SCHEMA public TO clinic_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clinic_app;
    -- Audit log is append-only for the application.
    REVOKE UPDATE, DELETE ON "AuditLog" FROM clinic_app;
    REVOKE UPDATE, DELETE ON "QueueEvent" FROM clinic_app;
    GRANT EXECUTE ON FUNCTION app_current_tenant(), app_rls_bypass() TO clinic_app;
  ELSE
    RAISE WARNING 'Role clinic_app not found: create it (infra/db/init.sql) and re-run grants';
  END IF;
END $$;
