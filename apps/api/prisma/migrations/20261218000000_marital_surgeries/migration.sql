-- Patient marital details and surgeries (operations).
CREATE TYPE "MaritalStatus" AS ENUM ('SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED');
ALTER TABLE "Patient" ADD COLUMN "maritalStatus" "MaritalStatus";
ALTER TABLE "Patient" ADD COLUMN "husbandName" TEXT;
ALTER TABLE "Patient" ADD COLUMN "marriageDate" DATE;

CREATE TYPE "SurgeryStatus" AS ENUM ('PLANNED', 'SCHEDULED', 'DONE', 'CANCELLED');
CREATE TABLE "Surgery" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "procedure" TEXT NOT NULL,
    "facility" TEXT,
    "scheduledAt" TIMESTAMPTZ(3),
    "status" "SurgeryStatus" NOT NULL DEFAULT 'PLANNED',
    "anesthesia" TEXT,
    "indication" TEXT,
    "preOpNotes" TEXT,
    "operativeNotes" TEXT,
    "postOpNotes" TEXT,
    "complications" TEXT,
    "dischargedAt" TIMESTAMPTZ(3),
    "priceEgp" DECIMAL(12,2),
    "cancelReason" TEXT,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Surgery_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Surgery_tenantId_scheduledAt_idx" ON "Surgery"("tenantId", "scheduledAt");
CREATE INDEX "Surgery_tenantId_patientId_idx" ON "Surgery"("tenantId", "patientId");
ALTER TABLE "Surgery" ADD CONSTRAINT "Surgery_tenantId_patientId_fkey" FOREIGN KEY ("tenantId", "patientId") REFERENCES "Patient"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Surgery" ADD CONSTRAINT "Surgery_tenantId_doctorId_fkey" FOREIGN KEY ("tenantId", "doctorId") REFERENCES "Doctor"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Surgery" ADD CONSTRAINT "Surgery_price_chk" CHECK ("priceEgp" IS NULL OR "priceEgp" >= 0);

ALTER TABLE "Surgery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Surgery" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Surgery" USING ("tenantId" = app_current_tenant() OR app_rls_bypass())
  WITH CHECK ("tenantId" = app_current_tenant() OR app_rls_bypass());
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
    GRANT SELECT, INSERT, UPDATE ON "Surgery" TO clinic_app;
  END IF;
END $$;
