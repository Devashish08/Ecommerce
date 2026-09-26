#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND_DIR="${ROOT_DIR}/frontend"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

common_env=(
  REQUIRE_FRONTEND_HOSTED_ENV=true
  # Explicit empties prevent Next.js dotenv loading from refilling missing values.
  VERCEL_ENV=
  NEXT_PUBLIC_API_URL=
  NEXT_PUBLIC_FIREBASE_API_KEY=firebase-real-key
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=shop-prod.firebaseapp.com
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=shop-prod
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=shop-prod.appspot.com
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1234567890
  NEXT_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:abcdef
)

assert_build_fails() {
  local name="$1"
  local expected_message="$2"
  shift 2

  local output_file="${tmp_dir}/${name}.log"

  set +e
  (
    cd "$FRONTEND_DIR"
    env \
      -u VERCEL_ENV \
      -u NEXT_PUBLIC_API_URL \
      -u NEXT_PUBLIC_FIREBASE_API_KEY \
      -u NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN \
      -u NEXT_PUBLIC_FIREBASE_PROJECT_ID \
      -u NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET \
      -u NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID \
      -u NEXT_PUBLIC_FIREBASE_APP_ID \
      "${common_env[@]}" \
      "$@" \
      npm run build
  ) >"$output_file" 2>&1
  local status=$?
  set -e

  if [[ "$status" -eq 0 ]]; then
    echo "expected hosted frontend build guard to fail for ${name}" >&2
    cat "$output_file" >&2
    exit 1
  fi

  if ! grep -Fq "$expected_message" "$output_file"; then
    echo "hosted frontend build guard did not report expected message for ${name}" >&2
    echo "expected: ${expected_message}" >&2
    cat "$output_file" >&2
    exit 1
  fi
}

assert_build_fails \
  "missing-api-url" \
  "NEXT_PUBLIC_API_URL is required for hosted frontend builds"

assert_build_fails \
  "insecure-api-url" \
  "NEXT_PUBLIC_API_URL must use https:// for hosted frontend builds" \
  NEXT_PUBLIC_API_URL=http://api.shop.test/api

assert_build_fails \
  "wrong-api-path" \
  "NEXT_PUBLIC_API_URL must point to the backend /api base for hosted frontend builds" \
  NEXT_PUBLIC_API_URL=https://api.shop.test/v1

assert_build_fails \
  "private-api-host" \
  "NEXT_PUBLIC_API_URL must not point to a local or private host for hosted frontend builds" \
  NEXT_PUBLIC_API_URL=https://127.0.0.1/api

assert_build_fails \
  "placeholder-firebase-config" \
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID still contains a placeholder value" \
  NEXT_PUBLIC_API_URL=https://api.shop.test/api \
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=placeholder-project

printf '{"event":"frontend_hosted_env_guard_tests_passed"}\n'
