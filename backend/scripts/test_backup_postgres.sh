#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_UNDER_TEST="${SCRIPT_DIR}/backup_postgres.sh"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "$fake_bin"

cat >"${fake_bin}/pg_dump" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

output_file=""
database_url=""

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --file=*)
      output_file="${1#--file=}"
      shift
      ;;
    --file)
      output_file="$2"
      shift 2
      ;;
    --format=*|--no-owner|--no-privileges)
      shift
      ;;
    --schema=*)
      printf '%s\n' "${1#--schema=}" >"${PG_DUMP_SCHEMA_LOG:?}"
      shift
      ;;
    *)
      database_url="$1"
      shift
      ;;
  esac
done

if [[ -z "$output_file" ]]; then
  echo "missing --file" >&2
  exit 1
fi

if [[ "$database_url" != "postgres://backup-test" ]]; then
  echo "unexpected database url: ${database_url}" >&2
  exit 1
fi

printf 'custom dump content\n' >"$output_file"
SH
chmod +x "${fake_bin}/pg_dump"

cat >"${fake_bin}/pg_restore" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

if [[ "$1" != "--list" ]]; then
  echo "expected pg_restore --list" >&2
  exit 1
fi

if [[ ! -f "$2" ]]; then
  echo "backup file missing: $2" >&2
  exit 1
fi

printf 'table public.shops\n'
SH
chmod +x "${fake_bin}/pg_restore"

backup_dir="${tmp_dir}/backups"
stdout_file="${tmp_dir}/stdout"
stderr_file="${tmp_dir}/stderr"

set +e
PATH="${fake_bin}:${PATH}" \
  DATABASE_URL="postgres://backup-test" \
  BACKUP_DIR="$backup_dir" \
  "$SCRIPT_UNDER_TEST" >"$stdout_file" 2>"$stderr_file"
status=$?
set -e

if [[ "$status" -ne 0 ]]; then
  echo "backup script failed with ${status}" >&2
  cat "$stderr_file" >&2
  exit 1
fi

backup_file="$(jq -r '.file' "$stdout_file")"
metadata_file="$(jq -r '.metadata' "$stdout_file")"

if [[ ! -f "$backup_file" ]]; then
  echo "backup file was not created" >&2
  exit 1
fi

if [[ ! -f "$metadata_file" ]]; then
  echo "metadata file was not created" >&2
  exit 1
fi

if [[ "$(stat -c '%a' "$backup_dir")" != "700" ]]; then
  echo "backup directory must be 700" >&2
  exit 1
fi

if [[ "$(stat -c '%a' "$backup_file")" != "600" ]]; then
  echo "backup file must be 600" >&2
  exit 1
fi

if [[ "$(stat -c '%a' "$metadata_file")" != "600" ]]; then
  echo "metadata file must be 600" >&2
  exit 1
fi

jq -e \
  --arg file "$backup_file" \
  '.format == "pg_dump_custom"
    and .file == $file
    and .verified_with_pg_restore_list == true
    and (.created_at_utc | test("^[0-9]{8}T[0-9]{6}Z$"))' \
  "$metadata_file" >/dev/null

set +e
PATH="${fake_bin}:${PATH}" \
  BACKUP_DIR="${tmp_dir}/missing-db-url" \
  "$SCRIPT_UNDER_TEST" >"${tmp_dir}/missing-stdout" 2>"${tmp_dir}/missing-stderr"
missing_status=$?
set -e

if [[ "$missing_status" -eq 0 ]]; then
  echo "backup should fail without DATABASE_URL" >&2
  exit 1
fi
grep -q 'DATABASE_URL is required' "${tmp_dir}/missing-stderr"

schema_log="${tmp_dir}/schema-log"
if [[ -e "$schema_log" ]]; then
  echo "a schema limit must not be set without BACKUP_SCHEMA" >&2
  exit 1
fi

PATH="${fake_bin}:${PATH}" \
  DATABASE_URL="postgres://backup-test" \
  BACKUP_DIR="${tmp_dir}/schema-backups" \
  BACKUP_SCHEMA="public" \
  PG_DUMP_SCHEMA_LOG="$schema_log" \
  "$SCRIPT_UNDER_TEST" >"${tmp_dir}/schema-stdout" 2>"${tmp_dir}/schema-stderr"

if [[ "$(cat "$schema_log")" != "public" ]]; then
  echo "BACKUP_SCHEMA must reach pg_dump as --schema" >&2
  exit 1
fi

printf '{"event":"backup_postgres_tests_passed"}\n'
