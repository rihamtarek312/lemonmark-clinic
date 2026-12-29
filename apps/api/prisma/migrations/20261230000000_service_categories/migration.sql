-- Services grouped by category on the booking page (e.g. Laser, Derma, Skin care), in a set order.
ALTER TABLE "Service" ADD COLUMN "categoryAr" TEXT;
ALTER TABLE "Service" ADD COLUMN "categoryEn" TEXT;
ALTER TABLE "Service" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
