# Production readiness checklist

Status legend: ✅ done · 🟡 partial · ⬜ not started

## Product
- ✅ Booking, reception, live queue, public booking, patient app (booking and queue)
- 🟡 SaaS owner and clinic admin (API done, web UI pending)
- ⬜ EMR, doctor portal, pregnancy, IVF (Phase 3–4)
- ⬜ Finance, cashier, Paymob, CRM (Phase 4)

## Security & privacy
- ✅ Tenant isolation (guard + RLS + composite foreign keys), with tests
- ✅ Hashing, token rotation, OTP limits, audit log, privacy-safe notifications and public screens
- ⬜ MFA for privileged roles
- ⬜ Legal review (Egyptian PDPL, medical records); consent texts
- ⬜ Penetration test
- ⬜ Field-level encryption for clinical notes (Phase 3)

## Operations
- 🟡 Docker files (written, not executed here)
- ⬜ CI pipeline (install, typecheck, lint, test with Postgres + Redis services, Prisma drift check)
- ⬜ Monitoring, alerting, structured logs without personal data
- ⬜ Encrypted backups and a tested restore (RTO/RPO to be agreed)
- ⬜ Incident response runbook: detection, containment, data protection officer notification timeline, patient communication

## Integrations (need credentials)
- ⬜ SMS gateway
- ⬜ WhatsApp Cloud API
- ⬜ FCM/APNs
- ⬜ Paymob
- ⬜ S3 storage

## Clinical validation
- ⬜ Queue and ETA wording reviewed by the clinic
- ⬜ Pregnancy calculations and IVF workflows validated by qualified clinicians before use
