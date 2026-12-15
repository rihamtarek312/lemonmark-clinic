#!/usr/bin/env bash
# One-time setup of the Codespaces demo. Synthetic data only.
set -euo pipefail
cd "$(dirname "$0")/../.."
corepack enable >/dev/null 2>&1 || npm i -g pnpm@10.28.0
pnpm install --frozen-lockfile
bash infra/demo/env.sh
pnpm build:shared
(cd apps/api && npx prisma generate && npx ts-node --transpile-only scripts/migrate.ts && npx ts-node --transpile-only prisma/seed.ts)
