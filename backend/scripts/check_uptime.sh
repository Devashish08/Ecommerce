#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${FRONTEND_HEALTH_URL:-}" || -z "${BACKEND_HEALTH_URL:-}" ]]; then
  echo "FRONTEND_HEALTH_URL and BACKEND_HEALTH_URL are required" >&2
  exit 1
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "jq is required" >&2
  exit 1
fi

check_url() {
  local service="$1"
  local url="$2"
  local jq_filter="$3"
  local response_file
  response_file="$(mktemp)"
  local curl_error_file
  curl_error_file="$(mktemp)"
  local status
  local curl_exit=0

  status="$(curl -sS -o "$response_file" -w '%{http_code}' --max-time "${UPTIME_TIMEOUT_SECONDS:-10}" "${url}" 2>"$curl_error_file")" || curl_exit=$?

  local status_code=0
  if [[ "$status" =~ ^[0-9]+$ ]]; then
    status_code=$((10#$status))
  fi

  if [[ "$curl_exit" -ne 0 || "${status_code}" -ne 200 ]]; then
    jq -nc \
      --arg service "$service" \
      --arg url "$url" \
      --arg reason "$([[ "$curl_exit" -ne 0 ]] && printf 'curl_failed' || printf 'http_status')" \
      --arg error "$(tr '\n' ' ' <"$curl_error_file")" \
      --argjson status "$status_code" \
      '{event:"backend_alert",alert_kind:"uptime_failure",severity:"page",service:$service,url:$url,status:$status,reason:$reason}
        + (if $error == "" then {} else {error:$error} end)' >&2
    rm -f "$response_file" "$curl_error_file"
    return 1
  fi

  if ! jq -e "$jq_filter" "$response_file" >/dev/null; then
    jq -nc \
      --arg service "$service" \
      --arg url "$url" \
      --argjson status "$status_code" \
      '{event:"backend_alert",alert_kind:"uptime_failure",severity:"page",service:$service,url:$url,status:$status,reason:"invalid_health_payload"}' >&2
    rm -f "$response_file" "$curl_error_file"
    return 1
  fi

  rm -f "$response_file" "$curl_error_file"
  jq -nc \
    --arg service "$service" \
    --arg url "$url" \
    --argjson status "$status_code" \
    '{event:"uptime_check",service:$service,url:$url,status:$status}'
}

check_url frontend "${FRONTEND_HEALTH_URL}" '.status == "ok" and .service == "frontend"'
check_url backend "${BACKEND_HEALTH_URL}" '.success == true and .data.status == "ok"'
