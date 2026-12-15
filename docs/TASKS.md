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
- [ ] Paymob account (online payments stay disabled until a real provider is connected)
- [ ] Accountant review of invoice format / tax requirements (e-invoicing) before go-live
- [ ] Product name / app store listing names
- [ ] Decision: cancellation window and booking-window defaults per clinic (currently 12 h / 30 days, configurable)

## Done (sprint 2)
- [x] Clinic administration UI: settings/branding, branches, services, doctors, working hours, vacations, staff, roles, activity log, setup wizard
- [x] SaaS owner portal: overview/MRR, clinics, create clinic, renew/change plan, modules, domains, plans, security log
- [x] TOTP MFA (mandatory for privileged roles in production), staff MFA reset, session revocation on deactivation
- [x] EMR: versioned medical background, visits with vitals/exam/diagnoses/prescription/lab requests, sign & finalize, amendments with reason, DB-enforced immutability, lab results & ultrasound reports with explicit sharing, audited chart access, printable prescription, doctor worklist
- [x] Patient app records tab (released items only)
- [x] GitHub repository + CI workflow
- [x] Pregnancy tracker (EDD suggestion → clinician confirmation, antenatal visits, schedule, delivery) and IVF cycles (protocol/consent gates, medications, follicle scans, retrieval, embryology with witness ≠ performer, transfer, cryo), patient app views
- [x] Finance: invoices with server-side pricing, discounts/price overrides only with finance permission + reason, idempotent payments with row lock and overpayment guard, refunds (finance.manage), void only when nothing is paid, daily cashier open/close with expected vs counted cash, expenses, reports (by method/service/doctor/branch/day) with print and Excel export, invoice button on reception
- [x] CRM: leads pipeline (kanban), activities, follow-up tasks, campaigns with spend, link lead → booking reference with automatic stage from attendance, conversion/cost/attributed-revenue reports, anonymised patient feedback (rating from patient app after a completed visit)

## Go-live: Dr. Omar Abouali (4 branches)
- [x] Website booking without SMS (clinic setting): patient leaves name + phone, slot is held as unconfirmed, reception confirms by phone; honeypot + rate limits; international numbers (e.g. Libya +218)
- [x] Clinic created from prisma/clinics/dromaraboali.json on first production deploy: 3 public branches with the doctor's hours, staff-only Online branch (booked by phone), Libya branch inactive
- [x] Patient marital status, husband's name and marriage date; surgeries (operations) with operating list for the front desk
- [ ] Services and prices per branch; decision on currency for the Libya branch (system currently has one currency per clinic)
- [ ] Per-branch time zone if a branch runs on a different clock from Egypt (Libya does not use summer time; Egypt does)
- [ ] Railway account (owner: clinic or LemonMark), payment method, production database with daily backups
- [ ] DNS for dromaraboali.com (where is the domain registered?)
- [ ] Legal review (Egypt PDPL 151/2020, health data, cross-border hosting) before real patient records
- [ ] MFA enforced, demo accounts removed, demo seed never run in production

## Open: engineering
- [ ] Medical file uploads (S3, expiring URLs) — needs storage credentials
- [ ] Web E2E tests (Playwright) and mobile tests
- [ ] iOS bundle verification on macOS (Android bundle verified via `expo export`)
- [ ] Redis throttler storage; structured logging; metrics/health dashboard
- [ ] Run `prisma migrate diff --from-migrations --to-schema` in CI where the Prisma schema engine can be downloaded (drift check)
