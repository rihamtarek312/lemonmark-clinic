#!/usr/bin/env bash
# Starts the demo API + web in the background each time the codespace starts.
set -uo pipefail
cd "$(dirname "$0")/../.."
bash infra/demo/env.sh
pkill -f "src/main.ts" 2>/dev/null; pkill -f "next start" 2>/dev/null
(cd apps/api && setsid nohup npx ts-node --transpile-only src/main.ts > /tmp/api.log 2>&1 < /dev/null &)
(cd apps/web && setsid nohup bash -c "npx next build > /tmp/web-build.log 2>&1 && npx next start -p 3000 > /tmp/web.log 2>&1" < /dev/null > /dev/null 2>&1 &)
# Make both ports reachable from a phone without a GitHub login (synthetic data only).
if [ -n "${CODESPACE_NAME:-}" ] && command -v gh >/dev/null; then
  for i in $(seq 1 30); do gh codespace ports visibility 3000:public 4000:public -c "$CODESPACE_NAME" >/dev/null 2>&1 && break; sleep 10; done
fi
echo "Demo starting at $(cat /tmp/demo-web-url) — web build takes ~2 minutes (log: /tmp/web-build.log)"
