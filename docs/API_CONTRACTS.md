# API contracts

The full machine-readable contract is in `docs/openapi.json` (49 paths), generated from the code with `pnpm --filter @lm/api openapi`. Swagger UI is served at `http://localhost:4000/docs` outside production. Shared TypeScript types are in `packages/shared/src/types.ts`.

Base URL: `/v1`. Tenant-scoped routes need `X-Tenant-Id`. Errors always take the form `{ "error": { "code", "message", "details?" } }`.

| Area | Method & path | Access |
|---|---|---|
| Auth | POST `/auth/staff/login` · `/auth/refresh` · `/auth/logout` · GET `/auth/me` | public / staff |
| Auth | POST `/auth/patient/otp/request` · `/auth/patient/otp/verify` | public |
| Platform | GET `/platform/plans` · GET/POST `/platform/tenants` · PATCH `/platform/tenants/:id/status` · GET `/platform/audit` | SaaS owner |
| Clinic | GET `/clinic/catalog` · PATCH `/clinic/settings` · POST `/clinic/branches` · POST/PATCH `/clinic/services` · POST `/clinic/doctors` · PUT `/clinic/doctors/:id/schedule` · POST `/clinic/doctors/:id/exceptions` · POST `/clinic/setup/complete` · GET/POST `/clinic/staff` · GET/POST `/clinic/roles` | staff + permission |
| Public | GET `/public/clinics/:slug` · `/by-code/:code` · `/:slug/doctors` · `/:slug/services` · `/:slug/availability` | public |
| Patients | POST/GET `/patients` · GET `/patients/:id` | `patient.register` / `patient.demographics.read` |
| Appointments | GET `/appointments` · GET `/appointments/slots` · POST `/appointments` · POST `/:id/cancel` · POST `/:id/reschedule` · GET/POST `/appointments/waiting-list` | `appointment.*` |
| Queue | GET `/queue/doctors/:id` · POST `/queue/check-in/:appointmentId` · POST `/queue/walk-in` · POST `/queue/doctors/:id/call-next` · POST `/queue/tickets/:id/action` · POST `/queue/doctors/:id/control` · POST `/queue/tickets/:id/prioritize` · POST `/queue/tickets/:id/reorder` | `queue.*` |
| Patient portal | GET `/me/clinics` · POST `/me/clinics/join` · PATCH `/me/preferences` · GET/POST `/me/appointments` · POST `/me/appointments/:id/cancel` · POST `/me/waiting-list` · GET `/me/queue` | patient |

## WebSocket `/queue` (socket.io)
Handshake: `auth: { token }`. The token is optional for public rooms.

| Emit (with ack) | Payload | Ack → then pushes |
|---|---|---|
| `staff:subscribe` | `{ tenantId, doctorId, date? }` | `StaffQueueView` → `staff:queue` |
| `patient:subscribe` | `{ tenantId }` | `{ ok }` → `patient:queue` (`PatientQueueView`) |
| `public:subscribe` | `{ slug, doctorId }` | `PublicQueueSnapshot` → `public:queue` |

Stable error codes include `SLOT_TAKEN`, `SLOT_UNAVAILABLE`, `QUEUE_PAUSED`, `INVALID_TRANSITION`, `CONCURRENT_UPDATE`, `ALREADY_CHECKED_IN`, `NOT_TODAY`, `CANCELLATION_WINDOW_PASSED`, `ONLINE_PAYMENT_UNAVAILABLE`, `OTP_INVALID`, `OTP_COOLDOWN`, `RATE_LIMITED`, `TENANT_REQUIRED`, `FORBIDDEN`, `PLAN_LIMIT`, `SETUP_INCOMPLETE`.
