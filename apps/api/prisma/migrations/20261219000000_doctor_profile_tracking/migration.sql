-- Doctor profile on the public booking site, and a no-login tracking link per appointment.
ALTER TABLE "Doctor" ADD COLUMN "photoUrl" TEXT;
ALTER TABLE "Doctor" ADD COLUMN "credentials" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Doctor" ADD COLUMN "socialLinks" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Tenant" ADD COLUMN "publicBackground" TEXT;
-- Unguessable token (192 bits). The tracking page shows only time, place and queue position — no clinical data.
ALTER TABLE "Appointment" ADD COLUMN "trackToken" TEXT;
CREATE UNIQUE INDEX "Appointment_trackToken_key" ON "Appointment"("trackToken");
