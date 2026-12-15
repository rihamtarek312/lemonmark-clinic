# Tasks

## Done
- [x] Monorepo (pnpm): api, web, mobile, shared
- [x] Prisma schema plus 2 reviewed migrations (tables, exclusion constraint, RLS, grants), migration runner compatible with Prisma
- [x] Synthetic seed: 1 clinic, 1 doctor, 1 branch, owner/receptionist/nurse/accountant/marketing, 30 fictional patients, past/today/future appointments in multiple statuses, today's queue
- [x] Auth: staff login, refresh rotation with reuse detection, logout, `me`; patient OTP request/verify
- [x] Fail-closed access guard, membership-verified tenant, permissions catalog and default roles, custom roles without privilege escalation
- [x] Platform API: plans, create tenant end to end, list tenants, status, platform audit
- [x] Clinic API: catalog, settings/branding, branches (plan limit), services, doctors, weekly schedule, exceptions, setup-complete, staff, roles
- [x] Booking: availability engine, staff/patient/web booking, cancel (patient window), reschedule, waiting list
- [x] Queue: check-in, walk-in, call-next, call/recall/start/complete/skip/restore/no-show/cancel, pause/resume, delay, urgent priority (reason, audited), reorder, ETA, notify-ahead
- [x] WebSocket gateway: staff, patient and public rooms with auth
- [x] Notifications queue (BullMQ) with clinical-detail-free templates
- [x] Web: login (BFF cookie session), reception board, live queue, appointments, new appointment, patients, waiting list, public booking, waiting-room display, AR/EN + RTL
- [x] Mobile: onboarding, clinic code, OTP, join, home, booking, appointment details/cancel, live queue (socket), records placeholder, profile, AR/EN + RTL
- [x] Tests: 24 passing (isolation, RLS, RBAC, OTP limits, refresh reuse, concurrent double booking, real-time queue, audit, notification content, queue logic)
- [x] OpenAPI (`docs/openapi.json`, Swagger at `/docs` in non-production)

## Open: needs credentials or decisions
- [ ] SMS gateway choice and credentials (which provider in Egypt?)
- [ ] WhatsApp Cloud API: Business account, phone number id, token, approved templates
- [ ] FCM project and APNs key for push notifications
- [ ] Paymob account (API key, integration ids, HMAC secret) for Phase 4
- [ ] S3-compatible storage (bucket, region, keys) for medical files
- [ ] Production hosting, domains/subdomains per clinic, TLS
- [ ] Product name / app store listing names
- [ ] Decision: cancellation window and booking-window defaults per clinic (currently 12 h / 30 days, configurable)

## Done (sprint 2)
- [x] Clinic administration UI: settings/branding, branches, services, doctors, working hours, vacations, staff, roles, activity log, setup wizard
- [x] SaaS owner portal: overview/MRR, clinics, create clinic, renew/change plan, modules, domains, plans, security log
- [x] TOTP MFA (mandatory for privileged roles in production), staff MFA reset, session revocation on deactivation
- [x] EMR: versioned medical background, visits with vitals/exam/diagnoses/prescription/lab requests, sign & finalize, amendments with reason, DB-enforced immutability, lab results & ultrasound reports with explicit sharing, audited chart access, printable prescription, doctor worklist
- [x] Patient app records tab (released items only)
- [x] GitHub repository + CI workflow

## Open: engineering
- [ ] Medical file uploads (S3, expiring URLs) — needs storage credentials
- [ ] Web E2E tests (Playwright) and mobile tests
- [ ] iOS bundle verification on macOS (Android bundle verified via `expo export`)
- [ ] Redis throttler storage; structured logging; metrics/health dashboard
- [ ] Run `prisma migrate diff --from-migrations --to-schema` in CI where the Prisma schema engine can be downloaded (drift check)
