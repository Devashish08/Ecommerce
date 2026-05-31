#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_UNDER_TEST="${SCRIPT_DIR}/run_retention.sh"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "$fake_bin"

cat >"${fake_bin}/psql" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

sql="$(cat)"
printf '%s\n' "$sql" >"${RETENTION_TEST_SQL_FILE}"

if [[ "$sql" == *"DELETE FROM carts"* ]]; then
  printf 'guest_order_token_hashes_cleared=1\n'
  printf 'abandoned_guest_carts_deleted=2\n'
  printf 'closed_inquiries_deleted=3\n'
  printf 'audit_logs_deleted=4\n'
else
  printf 'guest_order_token_hashes_to_clear=1\n'
  printf 'abandoned_guest_carts_to_delete=2\n'
  printf 'closed_inquiries_to_delete=3\n'
  printf 'audit_logs_to_delete=4\n'
fi
SH
chmod +x "${fake_bin}/psql"

run_retention() {
  local mode="$1"
  local stdout_file="${tmp_dir}/stdout"
  local stderr_file="${tmp_dir}/stderr"
  local sql_file="${tmp_dir}/sql"
  rm -f "$stdout_file" "$stderr_file" "$sql_file"

  set +e
  if [[ "$mode" == "apply" ]]; then
    PATH="${fake_bin}:${PATH}" \
      DATABASE_URL="postgres://example" \
      RETENTION_TEST_SQL_FILE="$sql_file" \
      APPLY_RETENTION=1 \
      "$SCRIPT_UNDER_TEST" >"$stdout_file" 2>"$stderr_file"
  else
    PATH="${fake_bin}:${PATH}" \
      DATABASE_URL="postgres://example" \
      RETENTION_TEST_SQL_FILE="$sql_file" \
      "$SCRIPT_UNDER_TEST" >"$stdout_file" 2>"$stderr_file"
  fi
  local status=$?
  set -e

  printf '%s\n' "$status"
}

status="$(run_retention dry-run)"
if [[ "$status" -ne 0 ]]; then
  echo "dry run failed with ${status}" >&2
  cat "${tmp_dir}/stderr" >&2
  exit 1
fi
grep -q 'guest_order_token_hashes_to_clear=1' "${tmp_dir}/stdout"
grep -q '{"event":"retention_dry_run","apply":false}' "${tmp_dir}/stdout"
if grep -q 'DELETE FROM carts' "${tmp_dir}/sql"; then
  echo "dry run must not issue DELETE statements" >&2
  exit 1
fi

status="$(run_retention apply)"
if [[ "$status" -ne 0 ]]; then
  echo "apply failed with ${status}" >&2
  cat "${tmp_dir}/stderr" >&2
  exit 1
fi
grep -q 'abandoned_guest_carts_deleted=2' "${tmp_dir}/stdout"
grep -q '{"event":"retention_applied","apply":true}' "${tmp_dir}/stdout"
grep -q 'DELETE FROM carts' "${tmp_dir}/sql"
grep -q 'UPDATE orders' "${tmp_dir}/sql"

set +e
PATH="${fake_bin}:${PATH}" \
  DATABASE_URL="postgres://example" \
  RETENTION_TEST_SQL_FILE="${tmp_dir}/short-sql" \
  GUEST_ORDER_TOKEN_RETENTION_DAYS=1 \
  "$SCRIPT_UNDER_TEST" >"${tmp_dir}/short-stdout" 2>"${tmp_dir}/short-stderr"
short_status=$?
set -e

if [[ "$short_status" -eq 0 ]]; then
  echo "short retention without override should fail" >&2
  exit 1
fi
grep -q 'at least 90 days' "${tmp_dir}/short-stderr"

printf '{"event":"retention_tests_passed"}\n'
