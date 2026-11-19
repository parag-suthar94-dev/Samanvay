#!/bin/sh
set -e

if [ "${SKIP_DB_PUSH:-0}" != "1" ] && [ -n "${DATABASE_URL:-}" ]; then
  echo "[samanvay] Pushing Prisma schema to database..."
  node ./node_modules/prisma/build/index.js db push --skip-generate --accept-data-loss
fi

exec node server.js
