-- CreateEnum
CREATE TYPE "PregnancyStatus" AS ENUM ('ACTIVE', 'DELIVERED', 'ENDED');

-- CreateEnum
CREATE TYPE "IvfCycleStatus" AS ENUM ('PLANNED', 'STIMULATION', 'TRIGGERED', 'RETRIEVED', 'FERTILIZATION', 'TRANSFERRED', 'FREEZE_ALL', 'PREGNANCY_TEST', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Pregnancy" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "status" "PregnancyStatus" NOT NULL DEFAULT 'ACTIVE',
    "lmp" DATE,
    "eddConfirmed" DATE,
    "eddSource" TEXT,
    "eddConfirmedBy" UUID,
    "eddConfirmedAt" TIMESTAMPTZ(3),
    "riskNotes" TEXT,
    "outcome" TEXT,
    "endedAt" DATE,
    "visibleToPatient" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Pregnancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AntenatalVisit" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "pregnancyId" UUID NOT NULL,
    "phase" TEXT NOT NULL DEFAULT 'ANTENATAL',
    "visitDate" DATE NOT NULL,
    "gaWeeks" INTEGER,
    "gaDays" INTEGER,
    "bpSystolic" INTEGER,
    "bpDiastolic" INTEGER,
    "weightKg" DECIMAL(5, 1),
    "fundalHeightCm" DECIMAL(4, 1),
    "fetalHeartRate" INTEGER,
    "presentation" TEXT,
    "urineProtein" TEXT,
    "notes" TEXT,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AntenatalVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PregnancyScheduleItem" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "pregnancyId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PregnancyScheduleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryRecord" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "pregnancyId" UUID NOT NULL,
    "deliveryDate" TIMESTAMPTZ(3) NOT NULL,
    "mode" TEXT NOT NULL,
    "gestationWeeks" INTEGER,
    "babies" JSONB NOT NULL,
    "complications" TEXT,
    "notes" TEXT,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IvfCycle" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "cycleNumber" INTEGER NOT NULL,
    "treatmentType" TEXT NOT NULL,
    "status" "IvfCycleStatus" NOT NULL DEFAULT 'PLANNED',
    "startDate" DATE,
    "partnerName" TEXT,
    "partnerConsentOnFile" BOOLEAN NOT NULL DEFAULT false,
    "protocolName" TEXT,
    "protocolNotes" TEXT,
    "protocolApprovedBy" UUID,
    "protocolApprovedAt" TIMESTAMPTZ(3),
    "triggerAt" TIMESTAMPTZ(3),
    "triggerDrug" TEXT,
    "triggerDose" TEXT,
    "betaHcgDate" DATE,
    "betaHcgValue" TEXT,
    "outcome" TEXT,
    "visibleToPatient" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "IvfCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IvfMedication" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "drugName" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "route" TEXT,
    "timeOfDay" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "instructions" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "approvedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IvfMedication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollicleScan" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "scanDate" DATE NOT NULL,
    "cycleDay" INTEGER,
    "endometriumMm" DECIMAL(4, 1),
    "rightFollicles" DECIMAL(4, 1)[],
    "leftFollicles" DECIMAL(4, 1)[],
    "e2" TEXT,
    "lh" TEXT,
    "p4" TEXT,
    "notes" TEXT,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollicleScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EggRetrieval" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "retrievedAt" TIMESTAMPTZ(3) NOT NULL,
    "oocytesTotal" INTEGER NOT NULL,
    "mii" INTEGER,
    "mi" INTEGER,
    "gv" INTEGER,
    "notes" TEXT,
    "performedByUserId" UUID NOT NULL,
    "witnessedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EggRetrieval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Embryo" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "fertilizationMethod" TEXT,
    "day" INTEGER,
    "grade" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DEVELOPING',
    "notes" TEXT,
    "updatedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Embryo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmbryoTransfer" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "transferAt" TIMESTAMPTZ(3) NOT NULL,
    "embryoIds" UUID[],
    "notes" TEXT,
    "performedByUserId" UUID NOT NULL,
    "witnessedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmbryoTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CryoRecord" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "embryoId" UUID,
    "specimen" TEXT NOT NULL,
    "frozenAt" TIMESTAMPTZ(3) NOT NULL,
    "tank" TEXT NOT NULL,
    "canister" TEXT,
    "straw" TEXT NOT NULL,
    "position" TEXT,
    "status" TEXT NOT NULL DEFAULT 'STORED',
    "notes" TEXT,
    "performedByUserId" UUID NOT NULL,
    "witnessedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CryoRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pregnancy_tenantId_id_key" ON "Pregnancy"("tenantId", "id");

-- CreateIndex
CREATE INDEX "Pregnancy_tenantId_patientId_idx" ON "Pregnancy"("tenantId", "patientId");

-- CreateIndex
CREATE INDEX "AntenatalVisit_tenantId_pregnancyId_visitDate_idx" ON "AntenatalVisit"("tenantId", "pregnancyId", "visitDate");

-- CreateIndex
CREATE INDEX "PregnancyScheduleItem_tenantId_pregnancyId_dueDate_idx" ON "PregnancyScheduleItem"("tenantId", "pregnancyId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryRecord_tenantId_pregnancyId_key" ON "DeliveryRecord"("tenantId", "pregnancyId");

-- CreateIndex
CREATE UNIQUE INDEX "IvfCycle_tenantId_id_key" ON "IvfCycle"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "IvfCycle_tenantId_patientId_cycleNumber_key" ON "IvfCycle"("tenantId", "patientId", "cycleNumber");

-- CreateIndex
CREATE INDEX "IvfMedication_tenantId_cycleId_idx" ON "IvfMedication"("tenantId", "cycleId");

-- CreateIndex
CREATE INDEX "FollicleScan_tenantId_cycleId_scanDate_idx" ON "FollicleScan"("tenantId", "cycleId", "scanDate");

-- CreateIndex
CREATE UNIQUE INDEX "EggRetrieval_tenantId_cycleId_key" ON "EggRetrieval"("tenantId", "cycleId");

-- CreateIndex
CREATE UNIQUE INDEX "Embryo_tenantId_id_key" ON "Embryo"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Embryo_tenantId_cycleId_label_key" ON "Embryo"("tenantId", "cycleId", "label");

-- CreateIndex
CREATE INDEX "EmbryoTransfer_tenantId_cycleId_idx" ON "EmbryoTransfer"("tenantId", "cycleId");

-- CreateIndex
CREATE INDEX "CryoRecord_tenantId_cycleId_idx" ON "CryoRecord"("tenantId", "cycleId");

-- AddForeignKey
ALTER TABLE "Pregnancy" ADD CONSTRAINT "Pregnancy_tenantId_patientId_fkey" FOREIGN KEY ("tenantId", "patientId") REFERENCES "Patient"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AntenatalVisit" ADD CONSTRAINT "AntenatalVisit_tenantId_pregnancyId_fkey" FOREIGN KEY ("tenantId", "pregnancyId") REFERENCES "Pregnancy"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PregnancyScheduleItem" ADD CONSTRAINT "PregnancyScheduleItem_tenantId_pregnancyId_fkey" FOREIGN KEY ("tenantId", "pregnancyId") REFERENCES "Pregnancy"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "DeliveryRecord_tenantId_pregnancyId_fkey" FOREIGN KEY ("tenantId", "pregnancyId") REFERENCES "Pregnancy"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IvfCycle" ADD CONSTRAINT "IvfCycle_tenantId_patientId_fkey" FOREIGN KEY ("tenantId", "patientId") REFERENCES "Patient"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IvfMedication" ADD CONSTRAINT "IvfMedication_tenantId_cycleId_fkey" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "IvfCycle"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollicleScan" ADD CONSTRAINT "FollicleScan_tenantId_cycleId_fkey" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "IvfCycle"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EggRetrieval" ADD CONSTRAINT "EggRetrieval_tenantId_cycleId_fkey" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "IvfCycle"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Embryo" ADD CONSTRAINT "Embryo_tenantId_cycleId_fkey" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "IvfCycle"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmbryoTransfer" ADD CONSTRAINT "EmbryoTransfer_tenantId_cycleId_fkey" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "IvfCycle"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CryoRecord" ADD CONSTRAINT "CryoRecord_tenantId_cycleId_fkey" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "IvfCycle"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Two-person rule for embryology steps: the witness must be a different person than the performer.
ALTER TABLE "EggRetrieval" ADD CONSTRAINT "EggRetrieval_witness_chk" CHECK ("witnessedByUserId" <> "performedByUserId");
ALTER TABLE "EmbryoTransfer" ADD CONSTRAINT "EmbryoTransfer_witness_chk" CHECK ("witnessedByUserId" <> "performedByUserId");
ALTER TABLE "CryoRecord" ADD CONSTRAINT "CryoRecord_witness_chk" CHECK ("witnessedByUserId" <> "performedByUserId");
ALTER TABLE "EggRetrieval" ADD CONSTRAINT "EggRetrieval_counts_chk" CHECK ("oocytesTotal" >= 0 AND coalesce("mii",0) + coalesce("mi",0) + coalesce("gv",0) <= "oocytesTotal");

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Pregnancy','AntenatalVisit','PregnancyScheduleItem','DeliveryRecord','IvfCycle','IvfMedication','FollicleScan','EggRetrieval','Embryo','EmbryoTransfer','CryoRecord'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("tenantId" = app_current_tenant() OR app_rls_bypass()) '
      'WITH CHECK ("tenantId" = app_current_tenant() OR app_rls_bypass())', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO clinic_app', t);
    END IF;
  END LOOP;
  -- Clinical/lab records are never deleted by the application.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
    GRANT DELETE ON "PregnancyScheduleItem", "IvfMedication" TO clinic_app;
  END IF;
END $$;

-- New permission for embryology lab records, granted to existing default roles.
UPDATE "Role" SET "permissions" = array_append("permissions", 'ivf.lab.write')
WHERE "key" IN ('CLINIC_OWNER', 'EMBRYOLOGIST') AND NOT ('ivf.lab.write' = ANY("permissions"));
