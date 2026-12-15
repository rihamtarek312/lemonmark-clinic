-- Whether service prices are shown on the public booking site / patient app.
ALTER TABLE "TenantSettings" ADD COLUMN "showPricesOnline" BOOLEAN NOT NULL DEFAULT true;
