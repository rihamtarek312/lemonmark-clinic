#!/usr/bin/env bash
# Writes demo-only configuration (random secrets, public Codespaces URLs).
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ -n "${CODESPACE_NAME:-}" ]; then
  WEB="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
  API="https://${CODESPACE_NAME}-4000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
else
  WEB="http://localhost:3000"; API="http://localhost:4000"
fi
if [ ! -f apps/api/.env ]; then
  cat > apps/api/.env <<ENV
NODE_ENV=development
PORT=4000
DATABASE_URL=postgresql://clinic_app:clinic_app_dev@db:5432/lm_clinic
DATABASE_MIGRATION_URL=postgresql://postgres:postgres_dev@db:5432/lm_clinic
REDIS_URL=redis://redis:6379
JWT_ACCESS_SECRET=$(openssl rand -base64 48 | tr -d '\n')
OTP_PEPPER=$(openssl rand -base64 24 | tr -d '\n')
MFA_ENCRYPTION_KEY=$(openssl rand -base64 32 | tr -d '\n')
MFA_ENFORCED=false
SMS_PROVIDER=console
DEMO_FIXED_OTP=123456
ENABLE_SWAGGER=true
SEED_DEMO_PASSWORD="DemoClinic#2026"
CORS_ORIGINS=${WEB}
ENV
fi
sed -i "s#^CORS_ORIGINS=.*#CORS_ORIGINS=${WEB}#" apps/api/.env
printf 'NEXT_PUBLIC_API_URL=%s\nAPI_INTERNAL_URL=http://localhost:4000\n' "$API" > apps/web/.env.production.local
echo "$WEB" > /tmp/demo-web-url
