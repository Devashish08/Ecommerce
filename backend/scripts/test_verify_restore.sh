#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_UNDER_TEST="${SCRIPT_DIR}/verify_restore.sh"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "$fake_bin"

cat >"${fake_bin}/pg_restore" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

backup_file="${@: -1}"
if [[ ! -f "$backup_file" ]]; then
  echo "backup file missing: $backup_file" >&2
  exit 1
fi

printf 'SET transaction_timeout = 0;\n'
printf 'CREATE TABLE shops (id text);\n'
printf 'INSERT INTO shops VALUES ('\''shop-1'\'');\n'
SH
chmod +x "${fake_bin}/pg_restore"

cat >"${fake_bin}/psql" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

database_url="$1"
sql="$(cat)"

if [[ "$database_url" != "postgres://restore-target" ]]; then
  echo "unexpected restore database url: ${database_url}" >&2
  exit 1
fi

if [[ "$sql" == *"SELECT"* ]]; then
  printf 'shops=2\n'
  printf 'products=3\n'
  printf 'orders=4\n'
  printf 'payments=5\n'
  printf 'audit_logs=6\n'
else
  printf '%s\n' "$sql" >"${RESTORE_TEST_SQL_FILE}"
fi
SH
chmod +x "${fake_bin}/psql"

backup_file="${tmp_dir}/backup.dump"
printf 'custom backup\n' >"$backup_file"

run_restore() {
  local stdout_file="$1"
  local stderr_file="$2"
  shift 2

  set +e
  PATH="${fake_bin}:${PATH}" \
    RESTORE_TEST_SQL_FILE="${tmp_dir}/restore.sql" \
    BACKUP_FILE="$backup_file" \
    RESTORE_DATABASE_URL="postgres://restore-target" \
    "$@" \
    "$SCRIPT_UNDER_TEST" >"$stdout_file" 2>"$stderr_file"
  local status=$?
  set -e

  printf '%s\n' "$status"
}

stdout_file="${tmp_dir}/stdout"
stderr_file="${tmp_dir}/stderr"

status="$(run_restore "$stdout_file" "$stderr_file" env)"
if [[ "$status" -eq 0 ]]; then
  echo "restore should fail without ALLOW_RESTORE_OVERWRITE=1" >&2
  exit 1
fi
grep -q 'ALLOW_RESTORE_OVERWRITE=1' "$stderr_file"

set +e
PATH="${fake_bin}:${PATH}" \
  BACKUP_FILE="$backup_file" \
  DATABASE_URL="postgres://restore-target" \
  RESTORE_DATABASE_URL="postgres://restore-target" \
  ALLOW_RESTORE_OVERWRITE=1 \
  "$SCRIPT_UNDER_TEST" >"${tmp_dir}/same-url-stdout" 2>"${tmp_dir}/same-url-stderr"
same_url_status=$?
set -e

if [[ "$same_url_status" -eq 0 ]]; then
  echo "restore should fail when RESTORE_DATABASE_URL equals DATABASE_URL" >&2
  exit 1
fi
grep -q 'RESTORE_DATABASE_URL must not equal DATABASE_URL' "${tmp_dir}/same-url-stderr"

status="$(run_restore "$stdout_file" "$stderr_file" env ALLOW_RESTORE_OVERWRITE=1)"
if [[ "$status" -ne 0 ]]; then
  echo "restore script failed with ${status}" >&2
  cat "$stderr_file" >&2
  exit 1
fi

if grep -q '^SET transaction_timeout = 0;$' "${tmp_dir}/restore.sql"; then
  echo "restore script must filter transaction_timeout for compatibility" >&2
  exit 1
fi
grep -q 'CREATE TABLE shops' "${tmp_dir}/restore.sql"
grep -q 'shops=2' "$stdout_file"
grep -q 'products=3' "$stdout_file"
tail -n 1 "$stdout_file" >"${tmp_dir}/restore-event.json"
jq -e --arg backup_file "$backup_file" \
  '.event == "postgres_restore_verified" and .backup_file == $backup_file' \
  "${tmp_dir}/restore-event.json" >/dev/null

set +e
PATH="${fake_bin}:${PATH}" \
  BACKUP_FILE="${tmp_dir}/missing.dump" \
  RESTORE_DATABASE_URL="postgres://restore-target" \
  ALLOW_RESTORE_OVERWRITE=1 \
  "$SCRIPT_UNDER_TEST" >"${tmp_dir}/missing-stdout" 2>"${tmp_dir}/missing-stderr"
missing_status=$?
set -e

if [[ "$missing_status" -eq 0 ]]; then
  echo "restore should fail when BACKUP_FILE does not exist" >&2
  exit 1
fi
grep -q 'BACKUP_FILE does not exist' "${tmp_dir}/missing-stderr"

printf '{"event":"verify_restore_tests_passed"}\n'
