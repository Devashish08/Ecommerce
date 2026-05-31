#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${FRONTEND_HEALTH_URL:-}" || -z "${BACKEND_HEALTH_URL:-}" ]]; then
  echo "FRONTEND_HEALTH_URL and BACKEND_HEALTH_URL are required" >&2
  exit 1
fi

check_url() {
  local service="$1"
  local url="$2"
  local status

  status="$(curl -fsS -o /dev/null -w '%{http_code}' --max-time "${UPTIME_TIMEOUT_SECONDS:-10}" "${url}")"
  if [[ "${status}" != "200" ]]; then
    printf '{"event":"backend_alert","alert_kind":"uptime_failure","severity":"page","service":"%s","url":"%s","status":%s}\n' "${service}" "${url}" "${status}" >&2
    return 1
  fi

  printf '{"event":"uptime_check","service":"%s","url":"%s","status":%s}\n' "${service}" "${url}" "${status}"
}

check_url frontend "${FRONTEND_HEALTH_URL}"
check_url backend "${BACKEND_HEALTH_URL}"
