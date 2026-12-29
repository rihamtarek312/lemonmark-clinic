-- Bookable "seats" that share a pool (e.g. three rooms at one branch) show to patients as one option;
-- a booking takes any free seat, so a branch can take as many bookings per time as it has seats.
ALTER TABLE "Doctor" ADD COLUMN "poolKey" TEXT;
CREATE INDEX "Doctor_tenantId_poolKey_idx" ON "Doctor"("tenantId", "poolKey");
