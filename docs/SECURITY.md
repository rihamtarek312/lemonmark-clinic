# Security & privacy

> **Implementation is not compliance.** Before production, Egyptian Personal Data Protection Law (Law 151/2020 and its executive regulations) and the applicable medical regulations must be reviewed with qualified legal and healthcare professionals. Nothing here claims regulatory compliance.

## Implemented
| Control | Where |
|---|---|
| Tenant isolation: membership-verified tenant header, fail-closed guard | `auth/access.guard.ts` |
| PostgreSQL RLS (FORCE) on all tenant tables; app runs as non-superuser `clinic_app` | migration `…_integrity_rls` |
| Tenant-aware composite foreign keys | `schema.prisma` |
| Cross-tenant tests: API by id, header spoofing, raw SQL under RLS, websocket rooms | `test/app.e2e.spec.ts` |
| Passwords: argon2id; login timing equalised for unknown emails | `auth.controller.ts` |
| JWT HS256 with pinned algorithm, issuer and audience; 15-min access tokens | `tokens.service.ts` |
| Refresh rotation with family revocation on reuse; hashed at rest | `tokens.service.ts` |
| OTP: 6 digits, HMAC-peppered and hashed in Redis, 5-min TTL, 45 s resend cooldown, 5 sends/phone/hour, 20/IP/hour, 5 verify attempts | `otp.service.ts` |
| IP throttling on auth routes | `@nestjs/throttler` |
| Web: refresh token in an httpOnly SameSite=Strict cookie; access token in memory; same-origin check | `apps/web/src/app/api/session` |
| Mobile: refresh token in Keychain/Keystore (this device only) | `apps/mobile/src/lib/api.ts` |
| Security headers: helmet (API); CSP without third-party script hosts, no framing, nosniff (web) | `bootstrap.ts`, `next.config.ts` |
| Least privilege: reception sees demographics only; marketing sees no patients, appointments or queue; no granting permissions beyond your own | `packages/shared/permissions.ts`, `clinic.controller.ts` |
| Platform owner routes expose no patient data | `platform.controller.ts` |
| Audit log (append-only for the app role) for logins, failed logins, bookings, cancellations, check-ins, queue control, prioritization (reason required), staff/roles/schedules/settings changes | `audit.service.ts` |
| Audit metadata strips keys like password, token, otp, code, note, diagnosis | `audit.service.ts` |
| Error responses never include SQL, stack traces or request bodies; logs record the error class only | `common/errors.ts` |
| Notifications and public display contain no names, services or clinical data | `notifications.service.ts`, `queue-views.service.ts` |
| No advertising pixels or third-party scripts anywhere; fonts self-hosted | CSP |
| Tenant suspension never deletes data | `platform.controller.ts` |
| Demo seed refuses `NODE_ENV=production`; demo password comes from env | `prisma/seed.ts` |
| `SMS_PROVIDER=console` (prints OTPs) blocked in production | `config/env.ts` |

## Not yet implemented (tracked in TASKS.md)
- **MFA (TOTP) for privileged staff.** The schema fields exist, but enforcement is not built.
- Account lockout and alerting after repeated failed staff logins. Currently only IP throttling and audit apply.
- Encryption at rest: use managed PostgreSQL/S3 encryption plus encrypted backups. Field-level encryption for clinical notes is planned for Phase 3.
- File upload validation and expiring signed URLs (Phase 3, with medical files).
- Exceptional, time-limited, audited **support access** for the platform owner.
- Consent capture UI. The `Consent` table exists.
- Redis-backed throttler storage for multi-instance deployments.
- Backup automation and restore drills, security monitoring, data export procedures, retention jobs.
- Incident response runbook (template in PRODUCTION_READINESS.md).
- Payment webhook signature verification and idempotency (Phase 4, Paymob).

## Security checklist before go-live
- [ ] Legal/clinical review completed and signed off (PDPL, medical records, IVF/embryology)
- [ ] Strong secrets in a secrets manager; rotate `JWT_ACCESS_SECRET`, `OTP_PEPPER`
- [ ] `clinic_app` password rotated; migration role not used by the app
- [ ] TLS everywhere; HSTS at the edge
- [ ] MFA enforced for owner, manager, doctor and platform roles
- [ ] Production SMS/WhatsApp provider configured and tested; templates approved
- [ ] Encrypted automated backups plus a documented, tested restore
- [ ] Penetration test, including cross-tenant and IDOR checks
- [ ] Demo data and credentials absent; `NODE_ENV=production`
- [ ] Log pipeline confirmed free of personal or clinical data
