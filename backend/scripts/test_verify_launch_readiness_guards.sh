#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_UNDER_TEST="${SCRIPT_DIR}/verify_launch_readiness.sh"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "$fake_bin"

cat >"${fake_bin}/curl" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
echo "curl must not be called during early launch guard failures" >&2
exit 91
SH
chmod +x "${fake_bin}/curl"

cat >"${fake_bin}/psql" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
echo "psql must not be called during early launch guard failures" >&2
exit 92
SH
chmod +x "${fake_bin}/psql"

base_env=(
  DATABASE_URL=postgres://user:pass@db.shop.test:5432/ecommerce?sslmode=require
  FRONTEND_BASE_URL=https://shop.test
  BACKEND_BASE_URL=https://api.shop.test
  NEXT_PUBLIC_API_URL=https://api.shop.test/api
  PREVIEW_BASE_URL=https://preview.shop.test
  NEXT_PUBLIC_FIREBASE_API_KEY=firebase-real-key
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=shop-prod.firebaseapp.com
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=shop-prod
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=shop-prod.appspot.com
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1234567890
  NEXT_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:abcdef
  SUPER_ADMIN_ID_TOKEN=real-super-admin-token
  SHOP_ADMIN_ID_TOKENS=real-shop-admin-token
  HOST_SERVICE_CONFIGURED=true
  SUPABASE_DATABASE_CONFIGURED=true
  FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true
  UPTIME_MONITOR_CONFIGURED=true
  BACKUPS_ENABLED_CONFIRMED=true
  BACKUP_RESTORE_DRILL_CONFIRMED=true
)

assert_guard_failure() {
  local name="$1"
  local expected_message="$2"
  shift 2

  local stdout_file="${tmp_dir}/${name}.stdout"
  local stderr_file="${tmp_dir}/${name}.stderr"

  set +e
  env -i \
    PATH="${fake_bin}:${PATH}" \
    "${base_env[@]}" \
    "$@" \
    "$SCRIPT_UNDER_TEST" >"$stdout_file" 2>"$stderr_file"
  local status=$?
  set -e

  if [[ "$status" -eq 0 ]]; then
    echo "expected launch readiness guard failure for ${name}" >&2
    cat "$stdout_file" >&2
    exit 1
  fi

  if [[ "$status" -eq 91 || "$status" -eq 92 ]]; then
    echo "launch readiness guard reached external dependency for ${name}" >&2
    cat "$stderr_file" >&2
    exit 1
  fi

  if ! grep -Fq "$expected_message" "$stderr_file"; then
    echo "launch readiness guard did not report expected message for ${name}" >&2
    echo "expected: ${expected_message}" >&2
    cat "$stderr_file" >&2
    exit 1
  fi
}

assert_guard_failure \
  "missing-database-url" \
  "DATABASE_URL is required" \
  DATABASE_URL=

assert_guard_failure \
  "non-https-frontend" \
  "FRONTEND_BASE_URL must start with https://" \
  FRONTEND_BASE_URL=http://shop.test

assert_guard_failure \
  "placeholder-firebase-project" \
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID still contains a placeholder value" \
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=placeholder-project

assert_guard_failure \
  "provider-confirmation-missing" \
  "HOST_SERVICE_CONFIGURED must be true" \
  HOST_SERVICE_CONFIGURED=false

assert_guard_failure \
  "api-url-mismatch" \
  "NEXT_PUBLIC_API_URL must equal https://api.shop.test/api" \
  NEXT_PUBLIC_API_URL=https://wrong-api.shop.test/api

assert_guard_failure \
  "site-path-with-separate-api-address" \
  "NEXT_PUBLIC_API_URL is /api, so BACKEND_BASE_URL must equal FRONTEND_BASE_URL" \
  NEXT_PUBLIC_API_URL=/api

assert_guard_failure \
  "non-https-preview" \
  "PREVIEW_BASE_URL must start with https://" \
  PREVIEW_BASE_URL=http://preview.shop.test

assert_guard_failure \
  "preview-equals-production" \
  "PREVIEW_BASE_URL must be distinct from FRONTEND_BASE_URL" \
  PREVIEW_BASE_URL=https://shop.test

assert_guard_failure \
  "local-database-url" \
  "DATABASE_URL appears to be local; refusing launch readiness pass" \
  DATABASE_URL=postgres://user:pass@127.0.0.1:5432/ecommerce?sslmode=require

assert_guard_failure \
  "database-url-without-sslmode" \
  "DATABASE_URL must explicitly use sslmode=require, verify-ca, or verify-full for production" \
  DATABASE_URL=postgres://user:pass@db.shop.test:5432/ecommerce

printf '{"event":"verify_launch_readiness_guard_tests_passed"}\n'
