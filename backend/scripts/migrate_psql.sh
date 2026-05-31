#!/usr/bin/env bash
set -euo pipefail

alert_migration_failure() {
  local exit_code="$?"
  printf '{"event":"backend_alert","alert_kind":"migration_failure","severity":"page","script":"migrate_psql.sh","exit_code":%s}\n' "${exit_code}" >&2
}

trap alert_migration_failure ERR

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
MIGRATIONS_DIR="${REPO_ROOT}/backend/migrations"

mapfile -t migration_files < <(find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name '*.sql' | sort)

if [[ "${#migration_files[@]}" -eq 0 ]]; then
  echo "No migration files found in ${MIGRATIONS_DIR}" >&2
  exit 1
fi

psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
SQL

applied_count="$(psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -At <<'SQL'
SELECT COUNT(*) FROM schema_migrations;
SQL
)"

shops_table_exists="$(psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -At <<'SQL'
SELECT CASE WHEN to_regclass('public.shops') IS NULL THEN 'false' ELSE 'true' END;
SQL
)"

if [[ "${applied_count}" == "0" && "${shops_table_exists}" == "true" ]]; then
  if [[ "${MIGRATIONS_BASELINE_EXISTING:-}" != "1" && "${MIGRATIONS_BASELINE_EXISTING:-}" != "true" ]]; then
    cat >&2 <<'EOF'
Existing schema detected, but schema_migrations is empty.

This database was likely migrated before migration tracking existed.
If you have verified that all SQL files in backend/migrations are already
applied, rerun with:

  MIGRATIONS_BASELINE_EXISTING=1 ./backend/scripts/migrate_psql.sh

The script refuses to baseline automatically to avoid marking unapplied
production migrations as complete.
EOF
    exit 1
  fi

  echo "Baselining existing schema_migrations records..."
  for file in "${migration_files[@]}"; do
    version="$(basename "${file}")"
    checksum="$(sha256sum "${file}" | awk '{print $1}')"
    psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -v version="${version}" -v checksum="${checksum}" <<'SQL'
INSERT INTO schema_migrations (version, checksum)
VALUES (:'version', :'checksum')
ON CONFLICT (version) DO NOTHING;
SQL
    echo " - recorded ${version}"
  done
  echo "Done."
  exit 0
fi

echo "Applying pending migrations using psql..."
for file in "${migration_files[@]}"; do
  version="$(basename "${file}")"
  checksum="$(sha256sum "${file}" | awk '{print $1}')"

  applied_checksum="$(psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -At -v version="${version}" <<'SQL'
SELECT checksum FROM schema_migrations WHERE version = :'version';
SQL
)"

  if [[ -n "${applied_checksum}" ]]; then
    if [[ "${applied_checksum}" != "${checksum}" ]]; then
      echo "Checksum mismatch for applied migration ${version}" >&2
      echo "Expected: ${applied_checksum}" >&2
      echo "Current:  ${checksum}" >&2
      exit 1
    fi
    echo " - ${version} already applied"
    continue
  fi

  echo " - applying ${version}"
  psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -v version="${version}" -v checksum="${checksum}" <<SQL
BEGIN;
SELECT pg_advisory_xact_lock(816893754);
\\i ${file}
INSERT INTO schema_migrations (version, checksum)
VALUES (:'version', :'checksum');
COMMIT;
SQL
done

echo "Done."
