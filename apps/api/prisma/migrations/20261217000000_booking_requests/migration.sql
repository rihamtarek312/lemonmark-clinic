-- Website booking requests (no SMS): reception confirms each request by phone.
ALTER TABLE "TenantSettings" ADD COLUMN "publicBookingRequests" BOOLEAN NOT NULL DEFAULT false;
