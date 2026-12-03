#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

for binary in pg_dump pg_restore; do
  if ! command -v "$binary" >/dev/null 2>&1; then
    echo "${binary} is required" >&2
    exit 1
  fi
done

umask 077

BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_file="${BACKUP_DIR%/}/ecommerce-${timestamp}.dump"
metadata_file="${backup_file}.json"

# A managed database also holds the provider's own schemas, which a plain
# PostgreSQL cannot restore. BACKUP_SCHEMA limits the copy to the application's.
schema_args=()
if [[ -n "${BACKUP_SCHEMA:-}" ]]; then
  schema_args=(--schema="${BACKUP_SCHEMA}")
fi

pg_dump \
  --format=custom \
  --no-owner \
  --no-privileges \
  "${schema_args[@]}" \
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

chmod 600 "${backup_file}" "${metadata_file}"

printf '{"event":"postgres_backup","file":"%s","metadata":"%s"}\n' "${backup_file}" "${metadata_file}"
