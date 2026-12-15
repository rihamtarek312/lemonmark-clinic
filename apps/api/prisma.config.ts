import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Migrations run with the privileged migration role; the app connects as the
// non-superuser `clinic_app` role so PostgreSQL row-level security applies.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'ts-node --transpile-only prisma/seed.ts' },
  datasource: { url: process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL ?? '' },
});
