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

expected_versions_sql=""
for file in "${migration_files[@]}"; do
  version="$(basename "${file}")"
  if [[ ! "${version}" =~ ^[0-9]{3}_[a-z0-9_]+\.sql$ ]]; then
    echo "Invalid migration filename: ${version}" >&2
    exit 1
  fi
  if [[ -n "${expected_versions_sql}" ]]; then
    expected_versions_sql+=", "
  fi
  expected_versions_sql+="'${version}'"
done

baseline_existing="false"
if [[ "${MIGRATIONS_BASELINE_EXISTING:-}" == "1" || "${MIGRATIONS_BASELINE_EXISTING:-}" == "true" ]]; then
  baseline_existing="true"
fi

{
  cat <<SQL
BEGIN;
SELECT pg_advisory_xact_lock(816893754);
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
SELECT COUNT(*) AS applied_count FROM schema_migrations \gset
SELECT (:'applied_count'::bigint = 0 AND to_regclass('public.shops') IS NOT NULL) AS legacy_schema \gset
\if :legacy_schema
  \if :baseline_existing
    \echo 'Baselining existing schema_migrations records...'
SQL
  for file in "${migration_files[@]}"; do
    version="$(basename "${file}")"
    checksum="$(sha256sum "${file}" | awk '{print $1}')"
    cat <<SQL
INSERT INTO schema_migrations (version, checksum)
VALUES ('${version}', '${checksum}');
\echo ' - recorded ${version}'
SQL
  done
  cat <<SQL
    COMMIT;
    \echo 'Done.'
    \quit
  \else
    \warn 'Existing schema detected, but schema_migrations is empty.'
    \warn 'Verify every SQL file is already applied, then rerun with MIGRATIONS_BASELINE_EXISTING=1.'
    \warn 'Refusing to baseline automatically.'
    DO \$\$ BEGIN
      RAISE EXCEPTION 'migration validation failed';
    END \$\$;
  \endif
\endif

SELECT EXISTS (
  SELECT 1 FROM schema_migrations WHERE version NOT IN (${expected_versions_sql})
) AS has_unknown,
COALESCE((
  SELECT string_agg(version, ', ' ORDER BY version)
  FROM schema_migrations
  WHERE version NOT IN (${expected_versions_sql})
), '') AS unknown_migrations \gset
\if :has_unknown
  \warn 'schema_migrations contains versions not present in this checkout:' :unknown_migrations
  DO \$\$ BEGIN
    RAISE EXCEPTION 'migration validation failed';
  END \$\$;
\endif

\echo 'Applying pending migrations using psql...'
\set pending_seen false
SQL
  for file in "${migration_files[@]}"; do
    version="$(basename "${file}")"
    checksum="$(sha256sum "${file}" | awk '{print $1}')"
    cat <<SQL
\set version '${version}'
\set checksum '${checksum}'
SELECT EXISTS (
  SELECT 1 FROM schema_migrations WHERE version = :'version'
) AS applied,
COALESCE((
  SELECT checksum = :'checksum' FROM schema_migrations WHERE version = :'version'
), false) AS checksum_matches \gset
\if :applied
  \if :pending_seen
    \warn 'Applied migrations are not an ordered prefix; found applied migration after a gap:' :version
    DO \$\$ BEGIN
      RAISE EXCEPTION 'migration validation failed';
    END \$\$;
  \endif
  \if :checksum_matches
    \echo ' -' :version 'already applied'
  \else
    \warn 'Checksum mismatch for applied migration' :version
    DO \$\$ BEGIN
      RAISE EXCEPTION 'migration validation failed';
    END \$\$;
  \endif
\else
  \set pending_seen true
  \echo ' - applying' :version
  \ir '${file}'
  INSERT INTO schema_migrations (version, checksum)
  VALUES (:'version', :'checksum');
\endif
SQL
  done
  cat <<'SQL'
COMMIT;
\echo 'Done.'
SQL
} | psql "${DATABASE_URL}" -X -v ON_ERROR_STOP=1 -v baseline_existing="${baseline_existing}"
