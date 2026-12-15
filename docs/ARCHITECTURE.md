# Architecture

```
lm-clinic/                      pnpm monorepo (node-linker=hoisted for React Native)
├─ apps/api        NestJS 11 · Prisma 7 (driver adapter pg) · PostgreSQL 16 · Redis/BullMQ · socket.io
├─ apps/web        Next.js 15 (App Router) · Tailwind 4 · shadcn-style primitives · reception, booking site, display
├─ apps/mobile     Expo SDK 54 · expo-router · React Native 0.81 · patient app
├─ packages/shared Types, i18n dictionaries (ar/en), permission catalog, queue state machine
├─ docs/           Specs, schema, security, plan, OpenAPI
└─ infra/          docker-compose, Dockerfiles, DB bootstrap
```

## Request path and tenant isolation
1. The client sends `Authorization: Bearer <JWT>` and `X-Tenant-Id`.
2. The global `AccessGuard` **fails closed**: a route with no access decorator returns 403.
   - `@Public()` applies only to auth entry points and public booking data.
   - `@Staff(...permissions)` loads the caller's **active membership** in that tenant. A header with no membership returns 403. Every listed permission must be held.
   - `@PatientAuth()` resolves the patient's own `Patient` row inside that tenant.
   - `@PlatformOwner()` is for SaaS-owner routes, which return no patient data.
3. Services access tenant data only through `PrismaService.withTenant(tenantId, fn)`. It opens a transaction and sets `app.tenant_id`.
4. PostgreSQL **row-level security** (`FORCE`d, app connects as non-superuser `clinic_app`) restricts every statement to that tenant, even if a query forgets its filter.
5. Composite foreign keys `(tenantId, id)` make it impossible to link rows across tenants (e.g. an appointment of tenant A to a doctor of tenant B).
6. `asSystem()` bypasses RLS and is used only for: listing the caller's own memberships at login, a patient's own clinic list, platform provisioning and seeding.

## Booking integrity
- Free slots are computed from weekly hours at a branch, minus exceptions (vacations, breaks and closures), minus active appointments, minus anything too soon or in the past. Everything is evaluated in the tenant's timezone (luxon).
- A booking is accepted only if the requested start time is one of the currently offered slots.
- **Double booking is impossible at the database level**: an `EXCLUDE USING gist` constraint on `(tenantId, doctorId, tstzrange(startAt,endAt))` covers active statuses. Concurrent requests that race past the slot check fail with `SLOT_TAKEN` (409). A test sends 8 parallel bookings for the same slot: exactly 1 succeeds.

## Live queue
- Tickets are created at check-in (or walk-in). Numbers are allocated per doctor per day by an atomic upsert on `QueueDay`.
- The state machine lives in `packages/shared/src/queue.ts` and is enforced by the API with optimistic concurrency (`updateMany … where state in validFrom`).
- `call-next` locks the doctor-day row (`SELECT … FOR UPDATE`), completes the current patient and calls the next one, ordered by priority, then position.
- Real time: socket.io namespace `/queue`, with rooms granted only after the same checks as REST:
  - `staff:{tenant}:{doctor}:{date}` gives the full view to staff with `queue.read`.
  - `patient:{tenant}:{patient}` gives a patient her own ticket, the number of patients ahead and an ETA.
  - `public:{tenant}:{doctor}:{date}` gives ticket numbers and counts only (waiting-room screen).
- The ETA is the average of the last 5 consultations of that doctor today (3–120 min, outliers dropped). With no history it uses service durations. It subtracts the elapsed time of the patient currently in consultation and adds the registered doctor delay. It is always labelled as an estimate, and returns null while the queue is paused.
- A "your turn is near" notification is sent once per ticket when the number ahead falls to `queueNotifyAhead` or below.

## Notifications
`NotificationsService.enqueue` creates a `Notification` row and a BullMQ job. Templates carry no service names or clinical information. Providers:
- `console`: development only, blocked in production.
- `memory`: tests.
- `none`: messages are recorded as `SKIPPED_NO_PROVIDER`.

The WhatsApp Cloud API and production SMS providers are **not implemented**. Their abstraction is in place.

## Sessions
- **Web:** the refresh token sits in an httpOnly, SameSite=Strict cookie, set by a Next route handler (BFF at `/api/session/*`). The access token (15 min) is kept in memory only. Rotation includes reuse detection, which revokes the whole token family.
- **Mobile:** the refresh token is stored in the Keychain/Keystore via expo-secure-store (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).

## Key decisions and why
| Decision | Reason |
|---|---|
| Prisma 7 (WASM query compiler + `@prisma/adapter-pg`) | No native engine download needed at runtime; works in locked-down environments |
| Hand-reviewed SQL migrations + `scripts/migrate.ts` | RLS, exclusion constraints and grants are raw SQL anyway. The runner writes Prisma's `_prisma_migrations` format, so `prisma migrate deploy/status` stay compatible |
| One patient app with clinic codes | As requested for v1. Branding comes from the tenant, and separate store builds stay possible later via app.json variants |
| Staff UI in a single Next app with `[locale]` routes | One deployment, shared session, bilingual routing |
