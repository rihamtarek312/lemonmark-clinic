-- The platform owner may turn two-factor login off for their own account (password + current code required).
ALTER TABLE "User" ADD COLUMN "mfaOptOut" BOOLEAN NOT NULL DEFAULT false;
