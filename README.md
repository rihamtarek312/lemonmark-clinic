# LemonMark Clinic Platform

A multi-tenant, white-label SaaS for women's health, pregnancy and IVF clinics. This delivery covers **Phase 1–2**:
- multi-tenant foundation, authentication and permissions;
- booking, reception and the live queue;
- the public booking website;
- the patient mobile app (booking and queue).

See `docs/` for the specification, architecture, schema, security, plan and task list.

## Prerequisites
Node 22, pnpm 10, PostgreSQL 16, Redis 7. Docker is optional: `docker-compose.yml` is included but was **not run in the build environment**.

## First run (local)
```bash
pnpm install
cp apps/api/.env.example apps/api/.env          # fill JWT_ACCESS_SECRET, OTP_PEPPER, SEED_DEMO_PASSWORD, DB passwords
cp apps/web/.env.example apps/web/.env.local
psql -U postgres -f infra/db/init.sql           # creates role clinic_app (non-superuser) + test DB
createdb -U postgres lm_clinic                  # if it doesn't exist
pnpm build:shared
pnpm --filter @lm/api prisma:generate
pnpm db:migrate                                 # applies reviewed SQL migrations (Prisma-compatible history)
pnpm db:seed                                    # synthetic demo data — refuses NODE_ENV=production
pnpm dev:api                                    # http://localhost:4000  · Swagger: /docs
pnpm dev:web                                    # http://localhost:3000
pnpm dev:mobile                                 # Expo; set expo.extra.apiUrl in apps/mobile/app.json to your LAN IP
```

Where Prisma's engines can be downloaded, `npx prisma migrate deploy` (run from `apps/api`) is equivalent to `pnpm db:migrate`.

## Demo access (development only)
- Staff: `reception@clinic.demo`, `owner@clinic.demo`, `doctor@clinic.demo`, `nurse@clinic.demo`, `accountant@clinic.demo`, `marketing@clinic.demo`. The password is the value of `SEED_DEMO_PASSWORD`.
- SaaS owner (API only for now): `owner@platform.demo`.
- Public booking: `/ar/book/demo-clinic`. Patient app clinic code: `DEMO26`. With `SMS_PROVIDER=console` the OTP appears in the API log.
- Waiting-room screen: open "Waiting-room screen" from the Live queue page.

## Tests
```bash
pnpm test        # 24 API tests against real PostgreSQL (lm_clinic_test, migrated) + Redis
pnpm typecheck   # shared, api, web, mobile
pnpm lint
```

## Layout
`apps/api` (NestJS), `apps/web` (Next.js), `apps/mobile` (Expo), `packages/shared`, `docs`, `infra`.
