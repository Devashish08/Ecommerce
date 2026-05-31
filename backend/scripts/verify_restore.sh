#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${BACKUP_FILE:-}" ]]; then
  echo "BACKUP_FILE is required" >&2
  exit 1
fi

if [[ -z "${RESTORE_DATABASE_URL:-}" ]]; then
  echo "RESTORE_DATABASE_URL is required" >&2
  exit 1
fi

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "BACKUP_FILE does not exist: ${BACKUP_FILE}" >&2
  exit 1
fi

for binary in pg_restore psql; do
  if ! command -v "$binary" >/dev/null 2>&1; then
    echo "${binary} is required" >&2
    exit 1
  fi
done

if [[ "${DATABASE_URL:-}" != "" && "${DATABASE_URL}" == "${RESTORE_DATABASE_URL}" ]]; then
  echo "RESTORE_DATABASE_URL must not equal DATABASE_URL" >&2
  exit 1
fi

if [[ "${ALLOW_RESTORE_OVERWRITE:-}" != "1" ]]; then
  cat >&2 <<'EOF'
Refusing to restore without ALLOW_RESTORE_OVERWRITE=1.

Restore drills must target a disposable or newly restored database, never the
live production database.
EOF
  exit 1
fi

pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --file=- \
  "${BACKUP_FILE}" \
  | sed '/^SET transaction_timeout = 0;$/d' \
  | psql "${RESTORE_DATABASE_URL}" -v ON_ERROR_STOP=1

psql "${RESTORE_DATABASE_URL}" -v ON_ERROR_STOP=1 -At <<'SQL'
SELECT
  'shops=' || COUNT(*) FROM shops
UNION ALL
SELECT
  'products=' || COUNT(*) FROM products
UNION ALL
SELECT
  'orders=' || COUNT(*) FROM orders
UNION ALL
SELECT
  'payments=' || COUNT(*) FROM payments
UNION ALL
SELECT
  'audit_logs=' || COUNT(*) FROM audit_logs;
SQL

printf '{"event":"postgres_restore_verified","backup_file":"%s"}\n' "${BACKUP_FILE}"
