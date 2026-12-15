# Deployment, administration and developer notes

> Production deployment and real patient data require explicit approval (brief §24). Nothing has been deployed.

## Topology
- **API**: stateless containers, one or more, behind TLS. Sticky sessions or the socket.io Redis adapter are required for WebSockets across several instances (not yet added).
- **Web**: a Next.js container, reached as a per-clinic subdomain or custom domain.
- **Data**: managed PostgreSQL 16 with encryption at rest and point-in-time recovery, and managed Redis.
- **Files** (Phase 3): private S3-compatible bucket with expiring signed URLs.

## Database roles
| Role | Used by | Rights |
|---|---|---|
| `postgres` (or an owner role) | migrations, seed, backups | DDL |
| `clinic_app` | the running API | DML only; RLS enforced; no UPDATE/DELETE on `AuditLog` and `QueueEvent` |

Create `clinic_app` before migrating (`infra/db/init.sql`). In production, change its password: `ALTER ROLE clinic_app PASSWORD '…'`.

## Release steps
1. `pnpm install --frozen-lockfile && pnpm build:shared`
2. `DATABASE_MIGRATION_URL=… pnpm db:migrate`, run once per release before the new API version starts.
3. Deploy the API with `NODE_ENV=production` and secrets from a secrets manager. `SMS_PROVIDER` must not be `console`.
4. Deploy the web app with `NEXT_PUBLIC_API_URL` (build time) and `API_INTERNAL_URL`.
5. Smoke test: `GET /health`, then staff login and the public booking page.

## Mobile release
- `apps/mobile/app.json`: set `extra.apiUrl`, the bundle id and package, icons and splash.
- Build with EAS (`eas build -p android|ios`), which needs an Expo account plus Apple and Google developer accounts.
- Push notifications need FCM and APNs credentials (not configured).
- Enterprise white-label apps: a separate `app.config.ts` variant per client with its own bundle id and branding, using the same code.

## Administrator guide (current capabilities)
- **New clinic** (SaaS owner): `POST /v1/platform/tenants` with slug, names, plan, owner email and temporary password, and the first branch. This creates the settings, trial subscription, default roles, owner membership and a clinic code.
- **Clinic setup** (clinic owner): add services, then doctors (linked to services), then weekly hours per branch (`PUT /clinic/doctors/:id/schedule`), then `POST /clinic/setup/complete`. After that the clinic is ACTIVE and bookable.
- **Staff**: `POST /clinic/staff` with a role key (`RECEPTIONIST`, `DOCTOR`, …). Custom roles: `POST /clinic/roles`.
- **Suspend a clinic**: `PATCH /platform/tenants/:id/status`. Data is never deleted.

The web screens for these admin tasks are the next sprint (see IMPLEMENTATION_PLAN.md).

## Developer notes
- Add a tenant table by including `tenantId` and `@@unique([tenantId, id])`, using composite relations, then adding it to the RLS list in a new migration and to `resetDatabase()` handling where needed.
- Always query through `db.withTenant(tenantId, tx => …)`. Use `asSystem` only with a written justification.
- Every new route needs an access decorator; undecorated routes return 403.
- Add a cross-tenant test for every new resource.
- Strings go in `packages/shared/src/i18n.ts`, in both `ar` and `en`.

## Backups (to implement before go-live)
Nightly encrypted logical backups plus managed point-in-time recovery, and a quarterly restore drill into a staging environment. Record the RTO and RPO in PRODUCTION_READINESS.md.

## Online demo (GitHub Codespaces, synthetic data only)
Open the repository on GitHub → **Code → Codespaces → Create codespace on main**. The `.devcontainer` starts PostgreSQL and Redis, installs, migrates, seeds synthetic data and starts the API and web app (first start ≈ 5–8 minutes). Ports 3000/4000 are made public so the demo opens on a phone; the phone code in the demo is always `123456` (`DEMO_FIXED_OTP`, refused in production). Stop the codespace when not in use; never enter real patient data.
