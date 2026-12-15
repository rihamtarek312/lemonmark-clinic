-- Branches hidden from the public website (staff-only booking, e.g. online consultations by phone).
ALTER TABLE "Branch" ADD COLUMN "isPublic" BOOLEAN NOT NULL DEFAULT true;
