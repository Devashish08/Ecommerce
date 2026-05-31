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
  local status

  status="$(curl -fsS -o "$response_file" -w '%{http_code}' --max-time "${UPTIME_TIMEOUT_SECONDS:-10}" "${url}")"
  if [[ "${status}" != "200" ]]; then
    printf '{"event":"backend_alert","alert_kind":"uptime_failure","severity":"page","service":"%s","url":"%s","status":%s}\n' "${service}" "${url}" "${status}" >&2
    rm -f "$response_file"
    return 1
  fi

  if ! jq -e "$jq_filter" "$response_file" >/dev/null; then
    printf '{"event":"backend_alert","alert_kind":"uptime_failure","severity":"page","service":"%s","url":"%s","status":%s,"reason":"invalid_health_payload"}\n' "${service}" "${url}" "${status}" >&2
    rm -f "$response_file"
    return 1
  fi

  rm -f "$response_file"
  printf '{"event":"uptime_check","service":"%s","url":"%s","status":%s}\n' "${service}" "${url}" "${status}"
}

check_url frontend "${FRONTEND_HEALTH_URL}" '.status == "ok" and .service == "frontend"'
check_url backend "${BACKEND_HEALTH_URL}" '.success == true and .data.status == "ok"'
