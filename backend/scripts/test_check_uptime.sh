#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_UNDER_TEST="${SCRIPT_DIR}/check_uptime.sh"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "$fake_bin"

cat >"${fake_bin}/curl" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

output_file=""
url=""

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    -o)
      output_file="$2"
      shift 2
      ;;
    -w|--max-time)
      shift 2
      ;;
    -sS)
      shift
      ;;
    *)
      url="$1"
      shift
      ;;
  esac
done

case "$url" in
  https://frontend.ok/health)
    printf '{"status":"ok","service":"frontend"}' >"$output_file"
    printf '200'
    ;;
  https://backend.ok/api/health)
    printf '{"success":true,"data":{"status":"ok"}}' >"$output_file"
    printf '200'
    ;;
  https://frontend.bad-status/health)
    printf '{"status":"down"}' >"$output_file"
    printf '503'
    ;;
  https://frontend.bad-json/health)
    printf '{"status":"broken","service":"frontend"}' >"$output_file"
    printf '200'
    ;;
  https://frontend.curl-fail/health)
    printf 'could not resolve host' >&2
    printf '000'
    exit 6
    ;;
  *)
    printf 'unexpected URL: %s\n' "$url" >&2
    printf '000'
    exit 2
    ;;
esac
SH
chmod +x "${fake_bin}/curl"

run_check() {
  local frontend_url="$1"
  local stdout_file="${tmp_dir}/stdout"
  local stderr_file="${tmp_dir}/stderr"
  rm -f "$stdout_file" "$stderr_file"

  set +e
  PATH="${fake_bin}:${PATH}" \
    FRONTEND_HEALTH_URL="$frontend_url" \
    BACKEND_HEALTH_URL="https://backend.ok/api/health" \
    UPTIME_TIMEOUT_SECONDS=1 \
    "$SCRIPT_UNDER_TEST" >"$stdout_file" 2>"$stderr_file"
  local status=$?
  set -e

  printf '%s\n' "$status"
}

assert_success() {
  local status
  status="$(run_check "https://frontend.ok/health")"
  if [[ "$status" -ne 0 ]]; then
    echo "expected success, got exit ${status}" >&2
    cat "${tmp_dir}/stderr" >&2
    exit 1
  fi

  jq -e 'select(.event == "uptime_check" and .service == "frontend" and .status == 200)' "${tmp_dir}/stdout" >/dev/null
  jq -e 'select(.event == "uptime_check" and .service == "backend" and .status == 200)' "${tmp_dir}/stdout" >/dev/null
}

assert_failure_reason() {
  local frontend_url="$1"
  local expected_reason="$2"
  local expected_status="$3"
  local status
  status="$(run_check "$frontend_url")"
  if [[ "$status" -eq 0 ]]; then
    echo "expected failure for ${frontend_url}" >&2
    cat "${tmp_dir}/stdout" >&2
    exit 1
  fi

  jq -e \
    --arg reason "$expected_reason" \
    --argjson status "$expected_status" \
    '.event == "backend_alert"
      and .alert_kind == "uptime_failure"
      and .severity == "page"
      and .service == "frontend"
      and .reason == $reason
      and .status == $status' \
    "${tmp_dir}/stderr" >/dev/null
}

assert_success
assert_failure_reason "https://frontend.bad-status/health" "http_status" 503
assert_failure_reason "https://frontend.bad-json/health" "invalid_health_payload" 200
assert_failure_reason "https://frontend.curl-fail/health" "curl_failed" 0

printf '{"event":"check_uptime_tests_passed"}\n'
