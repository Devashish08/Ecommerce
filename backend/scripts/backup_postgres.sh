#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "${BACKUP_DIR}"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_file="${BACKUP_DIR%/}/ecommerce-${timestamp}.dump"
metadata_file="${backup_file}.json"

pg_dump \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="${backup_file}" \
  "${DATABASE_URL}"

pg_restore --list "${backup_file}" >/dev/null

cat >"${metadata_file}" <<JSON
{
  "created_at_utc": "${timestamp}",
  "format": "pg_dump_custom",
  "file": "${backup_file}",
  "verified_with_pg_restore_list": true
}
JSON

printf '{"event":"postgres_backup","file":"%s","metadata":"%s"}\n' "${backup_file}" "${metadata_file}"
