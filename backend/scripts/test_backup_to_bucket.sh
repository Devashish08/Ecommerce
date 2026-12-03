#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_UNDER_TEST="${SCRIPT_DIR}/backup_to_bucket.sh"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "$fake_bin"

cat >"${fake_bin}/pg_dump" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail
for argument in "$@"; do
  case "$argument" in
    --file=*) printf 'custom dump content\n' >"${argument#--file=}" ;;
  esac
done
FAKE

cat >"${fake_bin}/pg_restore" <<'FAKE'
#!/usr/bin/env bash
printf 'table public.shops\n'
FAKE

# Stands in for the metadata server and for Cloud Storage. It records what it
# was asked, so that the test can read the request.
cat >"${fake_bin}/curl" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail

printf '%s\n' "$*" >>"${CURL_LOG:?}/arguments"

url=""
header_file=""
data_file=""
metadata_header=false
while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --header)
      if [[ "$2" == "Metadata-Flavor: Google" ]]; then metadata_header=true; fi
      if [[ "$2" == @* ]]; then header_file="${2#@}"; fi
      shift 2
      ;;
    --data-binary) data_file="${2#@}"; shift 2 ;;
    --max-time|--request) shift 2 ;;
    --fail|--silent|--show-error) shift ;;
    *) url="$1"; shift ;;
  esac
done

case "$url" in
  http://metadata.google.internal/*)
    if [[ "$metadata_header" != true ]]; then
      echo "the metadata server needs the Metadata-Flavor header" >&2
      exit 22
    fi
    if [[ "${FAKE_TOKEN_FAILS:-}" == "1" ]]; then
      echo "curl: (22) token request refused" >&2
      exit 22
    fi
    printf '{"access_token":"test-token-value","expires_in":3599}\n'
    ;;
  https://storage.googleapis.com/upload/*)
    printf '%s\n' "$url" >"${CURL_LOG}/upload-url"
    cp "$header_file" "${CURL_LOG}/upload-header"
    if [[ "${FAKE_UPLOAD_FAILS:-}" == "1" ]]; then
      echo "curl: (22) The requested URL returned error: 403" >&2
      exit 22
    fi
    size="$(wc -c <"$data_file" | tr -d '[:space:]')"
    if [[ "${FAKE_UPLOAD_TRUNCATES:-}" == "1" ]]; then size=1; fi
    printf '{"name":"stored","size":"%s"}\n' "$size"
    ;;
  *)
    echo "unexpected url: ${url}" >&2
    exit 1
    ;;
esac
FAKE
chmod +x "${fake_bin}/pg_dump" "${fake_bin}/pg_restore" "${fake_bin}/curl"

run_case() {
  local name="$1"
  shift
  mkdir -p "${tmp_dir}/${name}"
  set +e
  env PATH="${fake_bin}:${PATH}" CURL_LOG="${tmp_dir}/${name}" "$@" \
    "$SCRIPT_UNDER_TEST" >"${tmp_dir}/${name}/stdout" 2>"${tmp_dir}/${name}/stderr"
  case_status=$?
  set -e
}

expect_failure() {
  local name="$1"
  local message="$2"
  if [[ "$case_status" -eq 0 ]]; then
    echo "${name}: the script must fail" >&2
    exit 1
  fi
  if grep -q 'postgres_backup_stored' "${tmp_dir}/${name}/stdout"; then
    echo "${name}: a failed run must not report a stored copy" >&2
    exit 1
  fi
  if ! grep -q "$message" "${tmp_dir}/${name}/stderr"; then
    echo "${name}: expected the message: ${message}" >&2
    cat "${tmp_dir}/${name}/stderr" >&2
    exit 1
  fi
}

database_url="postgres://backup-user:backup-password@db.test/shop"

run_case stored DATABASE_URL="$database_url" BACKUP_BUCKET="shop-backups"
if [[ "$case_status" -ne 0 ]]; then
  echo "stored: the script failed with ${case_status}" >&2
  cat "${tmp_dir}/stored/stderr" >&2
  exit 1
fi
jq -e '.event == "postgres_backup_stored"
    and .bucket == "shop-backups"
    and (.object | test("^ecommerce/ecommerce-[0-9]{8}T[0-9]{6}Z\\.dump$"))
    and .bytes == 20' "${tmp_dir}/stored/stdout" >/dev/null
grep -Eq '^https://storage\.googleapis\.com/upload/storage/v1/b/shop-backups/o\?uploadType=media&name=ecommerce%2Fecommerce-[0-9]{8}T[0-9]{6}Z\.dump$' \
  "${tmp_dir}/stored/upload-url"
if [[ "$(cat "${tmp_dir}/stored/upload-header")" != "Authorization: Bearer test-token-value" ]]; then
  echo "stored: the upload must carry the token of the metadata server" >&2
  exit 1
fi
if grep -q 'test-token-value' "${tmp_dir}/stored/arguments"; then
  echo "stored: the token must not be in a command line" >&2
  exit 1
fi
if grep -q 'test-token-value\|backup-password' "${tmp_dir}/stored/stdout" "${tmp_dir}/stored/stderr"; then
  echo "stored: the output must not hold the token or the database password" >&2
  exit 1
fi

run_case refused DATABASE_URL="$database_url" BACKUP_BUCKET="shop-backups" FAKE_UPLOAD_FAILS=1
expect_failure refused 'returned error: 403'

run_case truncated DATABASE_URL="$database_url" BACKUP_BUCKET="shop-backups" FAKE_UPLOAD_TRUNCATES=1
expect_failure truncated 'the bucket holds 1 bytes, the copy has 20 bytes'

run_case no-token DATABASE_URL="$database_url" BACKUP_BUCKET="shop-backups" FAKE_TOKEN_FAILS=1
expect_failure no-token 'token request refused'
if [[ -e "${tmp_dir}/no-token/upload-url" ]]; then
  echo "no-token: nothing may be uploaded without a token" >&2
  exit 1
fi

run_case no-bucket DATABASE_URL="$database_url"
expect_failure no-bucket 'BACKUP_BUCKET is required'

run_case bucket-with-scheme DATABASE_URL="$database_url" BACKUP_BUCKET="gs://shop-backups"
expect_failure bucket-with-scheme 'BACKUP_BUCKET must be a bucket name'

run_case no-database BACKUP_BUCKET="shop-backups"
expect_failure no-database 'DATABASE_URL is required'

printf '{"event":"backup_to_bucket_tests_passed"}\n'
