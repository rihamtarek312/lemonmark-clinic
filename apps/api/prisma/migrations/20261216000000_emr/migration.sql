-- CreateEnum
CREATE TYPE "EncounterStatus" AS ENUM ('DRAFT', 'FINALIZED', 'AMENDED');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'FINAL');

-- CreateTable
CREATE TABLE "MedicalHistoryVersion" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "bloodGroup" TEXT,
    "allergies" TEXT[],
    "chronicConditions" TEXT,
    "surgicalHistory" TEXT,
    "familyHistory" TEXT,
    "gynecologicHistory" TEXT,
    "obstetricSummary" TEXT,
    "gravida" INTEGER,
    "para" INTEGER,
    "abortions" INTEGER,
    "currentMedications" TEXT,
    "notes" TEXT,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MedicalHistoryVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Encounter" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "appointmentId" UUID,
    "status" "EncounterStatus" NOT NULL DEFAULT 'DRAFT',
    "encounterDate" TIMESTAMPTZ(3) NOT NULL,
    "chiefComplaint" TEXT,
    "bpSystolic" INTEGER,
    "bpDiastolic" INTEGER,
    "pulse" INTEGER,
    "temperatureC" DECIMAL(4, 1),
    "weightKg" DECIMAL(5, 1),
    "heightCm" DECIMAL(5, 1),
    "examination" TEXT,
    "assessment" TEXT,
    "plan" TEXT,
    "followUpDate" DATE,
    "supersedesId" UUID,
    "amendmentReason" TEXT,
    "createdByUserId" UUID NOT NULL,
    "finalizedByUserId" UUID,
    "finalizedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Encounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Diagnosis" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "encounterId" UUID NOT NULL,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Diagnosis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prescription" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "encounterId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "issuedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Prescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionItem" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "prescriptionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "drugName" TEXT NOT NULL,
    "strength" TEXT,
    "dose" TEXT NOT NULL,
    "route" TEXT,
    "frequency" TEXT NOT NULL,
    "duration" TEXT,
    "instructions" TEXT,

    CONSTRAINT "PrescriptionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabOrder" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "encounterId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "tests" TEXT[],
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabResult" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "labOrderId" UUID,
    "testName" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "unit" TEXT,
    "referenceRange" TEXT,
    "flag" TEXT,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,
    "visibleToPatient" BOOLEAN NOT NULL DEFAULT false,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UltrasoundRecord" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "encounterId" UUID,
    "kind" TEXT NOT NULL,
    "findings" TEXT NOT NULL,
    "impression" TEXT,
    "visibleToPatient" BOOLEAN NOT NULL DEFAULT false,
    "recordedByUserId" UUID NOT NULL,
    "performedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UltrasoundRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MedicalHistoryVersion_tenantId_patientId_version_key" ON "MedicalHistoryVersion"("tenantId", "patientId", "version");

-- CreateIndex
CREATE INDEX "MedicalHistoryVersion_tenantId_patientId_idx" ON "MedicalHistoryVersion"("tenantId", "patientId");

-- CreateIndex
CREATE UNIQUE INDEX "Encounter_tenantId_id_key" ON "Encounter"("tenantId", "id");

-- CreateIndex
CREATE INDEX "Encounter_tenantId_patientId_encounterDate_idx" ON "Encounter"("tenantId", "patientId", "encounterDate");

-- CreateIndex
CREATE INDEX "Encounter_tenantId_doctorId_status_idx" ON "Encounter"("tenantId", "doctorId", "status");

-- CreateIndex
CREATE INDEX "Diagnosis_tenantId_encounterId_idx" ON "Diagnosis"("tenantId", "encounterId");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_tenantId_id_key" ON "Prescription"("tenantId", "id");

-- CreateIndex
CREATE INDEX "Prescription_tenantId_patientId_idx" ON "Prescription"("tenantId", "patientId");

-- CreateIndex
CREATE INDEX "PrescriptionItem_tenantId_prescriptionId_idx" ON "PrescriptionItem"("tenantId", "prescriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "LabOrder_tenantId_id_key" ON "LabOrder"("tenantId", "id");

-- CreateIndex
CREATE INDEX "LabOrder_tenantId_patientId_idx" ON "LabOrder"("tenantId", "patientId");

-- CreateIndex
CREATE INDEX "LabResult_tenantId_patientId_takenAt_idx" ON "LabResult"("tenantId", "patientId", "takenAt");

-- CreateIndex
CREATE INDEX "UltrasoundRecord_tenantId_patientId_performedAt_idx" ON "UltrasoundRecord"("tenantId", "patientId", "performedAt");

-- AddForeignKey
ALTER TABLE "MedicalHistoryVersion" ADD CONSTRAINT "MedicalHistoryVersion_tenantId_patientId_fkey" FOREIGN KEY ("tenantId", "patientId") REFERENCES "Patient"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_tenantId_patientId_fkey" FOREIGN KEY ("tenantId", "patientId") REFERENCES "Patient"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_tenantId_doctorId_fkey" FOREIGN KEY ("tenantId", "doctorId") REFERENCES "Doctor"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diagnosis" ADD CONSTRAINT "Diagnosis_tenantId_encounterId_fkey" FOREIGN KEY ("tenantId", "encounterId") REFERENCES "Encounter"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_tenantId_encounterId_fkey" FOREIGN KEY ("tenantId", "encounterId") REFERENCES "Encounter"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionItem" ADD CONSTRAINT "PrescriptionItem_tenantId_prescriptionId_fkey" FOREIGN KEY ("tenantId", "prescriptionId") REFERENCES "Prescription"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_tenantId_encounterId_fkey" FOREIGN KEY ("tenantId", "encounterId") REFERENCES "Encounter"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_tenantId_patientId_fkey" FOREIGN KEY ("tenantId", "patientId") REFERENCES "Patient"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_tenantId_labOrderId_fkey" FOREIGN KEY ("tenantId", "labOrderId") REFERENCES "LabOrder"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UltrasoundRecord" ADD CONSTRAINT "UltrasoundRecord_tenantId_patientId_fkey" FOREIGN KEY ("tenantId", "patientId") REFERENCES "Patient"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UltrasoundRecord" ADD CONSTRAINT "UltrasoundRecord_tenantId_encounterId_fkey" FOREIGN KEY ("tenantId", "encounterId") REFERENCES "Encounter"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Immutability of finalized clinical documents ───────────────────────────
-- A FINALIZED encounter may only transition to AMENDED (when a newer amendment is finalized);
-- no clinical field may change. Final prescriptions cannot change at all. Children of a
-- finalized encounter (diagnoses, prescription items) cannot be inserted, updated or deleted.
CREATE OR REPLACE FUNCTION enforce_encounter_immutability() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN RAISE EXCEPTION 'Finalized encounters cannot be deleted' USING ERRCODE = 'P0001'; END IF;
    RETURN OLD;
  END IF;
  IF OLD."status" = 'DRAFT' THEN RETURN NEW; END IF;
  IF OLD."status" = 'FINALIZED' AND NEW."status" = 'AMENDED'
     AND (to_jsonb(NEW) - 'status' - 'updatedAt') = (to_jsonb(OLD) - 'status' - 'updatedAt') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Finalized encounters are immutable; create an amendment' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER encounter_immutable BEFORE UPDATE OR DELETE ON "Encounter" FOR EACH ROW EXECUTE FUNCTION enforce_encounter_immutability();

CREATE OR REPLACE FUNCTION enforce_encounter_children_locked() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE enc_status text; enc_id uuid; tid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN enc_id := OLD."encounterId"; tid := OLD."tenantId"; ELSE enc_id := NEW."encounterId"; tid := NEW."tenantId"; END IF;
  SELECT "status" INTO enc_status FROM "Encounter" WHERE "id" = enc_id AND "tenantId" = tid;
  IF enc_status IS NOT NULL AND enc_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Records of a finalized encounter are immutable' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER diagnosis_locked BEFORE INSERT OR UPDATE OR DELETE ON "Diagnosis" FOR EACH ROW EXECUTE FUNCTION enforce_encounter_children_locked();
CREATE TRIGGER labOrder_locked BEFORE INSERT OR UPDATE OR DELETE ON "LabOrder" FOR EACH ROW EXECUTE FUNCTION enforce_encounter_children_locked();

CREATE OR REPLACE FUNCTION enforce_prescription_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'FINAL' THEN RAISE EXCEPTION 'Final prescriptions are immutable' USING ERRCODE = 'P0001'; END IF;
    RETURN OLD;
  END IF;
  IF OLD."status" = 'FINAL' THEN RAISE EXCEPTION 'Final prescriptions are immutable' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER prescription_final BEFORE UPDATE OR DELETE ON "Prescription" FOR EACH ROW EXECUTE FUNCTION enforce_prescription_final();

CREATE OR REPLACE FUNCTION enforce_prescription_items_locked() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st text; pid uuid; tid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN pid := OLD."prescriptionId"; tid := OLD."tenantId"; ELSE pid := NEW."prescriptionId"; tid := NEW."tenantId"; END IF;
  SELECT "status" INTO st FROM "Prescription" WHERE "id" = pid AND "tenantId" = tid;
  IF st = 'FINAL' THEN RAISE EXCEPTION 'Final prescriptions are immutable' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER prescription_items_locked BEFORE INSERT OR UPDATE OR DELETE ON "PrescriptionItem" FOR EACH ROW EXECUTE FUNCTION enforce_prescription_items_locked();

-- History versions are append-only.
CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'P0001'; END $$;
CREATE TRIGGER history_append_only BEFORE UPDATE OR DELETE ON "MedicalHistoryVersion" FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- ─── Row-level security for the new tables ──────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['MedicalHistoryVersion','Encounter','Diagnosis','Prescription','PrescriptionItem','LabOrder','LabResult','UltrasoundRecord'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("tenantId" = app_current_tenant() OR app_rls_bypass()) '
      'WITH CHECK ("tenantId" = app_current_tenant() OR app_rls_bypass())', t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "Encounter", "Diagnosis", "Prescription", "PrescriptionItem", "LabOrder", "LabResult", "UltrasoundRecord" TO clinic_app;
    GRANT SELECT, INSERT ON "MedicalHistoryVersion" TO clinic_app;
  END IF;
END $$;
