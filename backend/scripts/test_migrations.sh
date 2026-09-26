#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TEMP_DIR}"' EXIT

cat >"${TEMP_DIR}/psql" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >>"${MIGRATION_INVOCATIONS}"
cat >"${MIGRATION_CAPTURE}"
SH
chmod +x "${TEMP_DIR}/psql"

run_capture() {
  : >"${TEMP_DIR}/invocations"
  : >"${TEMP_DIR}/sql"
  PATH="${TEMP_DIR}:${PATH}" \
    DATABASE_URL="postgres://local/test" \
    MIGRATION_CAPTURE="${TEMP_DIR}/sql" \
    MIGRATION_INVOCATIONS="${TEMP_DIR}/invocations" \
    "$@" bash "${SCRIPT_DIR}/migrate_psql.sh"
}

run_capture env
[[ "$(wc -l <"${TEMP_DIR}/invocations")" -eq 1 ]]
grep -Fq -- '-v baseline_existing=false' "${TEMP_DIR}/invocations"
grep -Fq 'SELECT pg_advisory_xact_lock(816893754);' "${TEMP_DIR}/sql"
grep -Fq "WHERE version NOT IN ('001_init.sql', '002_create_addresses.sql'" "${TEMP_DIR}/sql"
grep -Fq "\\ir '${SCRIPT_DIR%/scripts}/migrations/001_init.sql'" "${TEMP_DIR}/sql"
if grep -Fq '\quit 1' "${TEMP_DIR}/sql"; then
  echo "migration script uses a psql quit status unsupported by PostgreSQL 16" >&2
  exit 1
fi
grep -Fq "RAISE EXCEPTION 'migration validation failed'" "${TEMP_DIR}/sql"

lock_line="$(grep -nF 'SELECT pg_advisory_xact_lock(816893754);' "${TEMP_DIR}/sql" | cut -d: -f1)"
validation_line="$(grep -nF 'SELECT COUNT(*) AS applied_count' "${TEMP_DIR}/sql" | cut -d: -f1)"
[[ "${lock_line}" -lt "${validation_line}" ]]

run_capture env MIGRATIONS_BASELINE_EXISTING=1
grep -Fq -- '-v baseline_existing=true' "${TEMP_DIR}/invocations"
grep -Fq "VALUES ('009_order_contact.sql', '" "${TEMP_DIR}/sql"

if PATH="${TEMP_DIR}:${PATH}" bash "${SCRIPT_DIR}/migrate_psql.sh" >"${TEMP_DIR}/missing.out" 2>&1; then
  echo "migration script accepted a missing DATABASE_URL" >&2
  exit 1
fi
grep -Fq 'DATABASE_URL is required' "${TEMP_DIR}/missing.out"

echo "migration shell checks passed"
