#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "psql is required" >&2
  exit 1
fi

GUEST_ORDER_TOKEN_RETENTION_DAYS="${GUEST_ORDER_TOKEN_RETENTION_DAYS:-90}"
ABANDONED_GUEST_CART_RETENTION_DAYS="${ABANDONED_GUEST_CART_RETENTION_DAYS:-30}"
CLOSED_INQUIRY_RETENTION_DAYS="${CLOSED_INQUIRY_RETENTION_DAYS:-180}"
AUDIT_LOG_RETENTION_DAYS="${AUDIT_LOG_RETENTION_DAYS:-365}"

require_positive_integer() {
  local name="$1"
  local value="$2"
  if [[ ! "$value" =~ ^[0-9]+$ || "$value" -lt 1 ]]; then
    echo "${name} must be a positive integer number of days" >&2
    exit 1
  fi
}

require_minimum_days() {
  local name="$1"
  local value="$2"
  local minimum="$3"
  require_positive_integer "$name" "$value"
  if [[ "$value" -lt "$minimum" && "${ALLOW_SHORT_RETENTION:-}" != "1" ]]; then
    echo "${name} must be at least ${minimum} days unless ALLOW_SHORT_RETENTION=1 is set" >&2
    exit 1
  fi
}

require_minimum_days GUEST_ORDER_TOKEN_RETENTION_DAYS "$GUEST_ORDER_TOKEN_RETENTION_DAYS" 90
require_minimum_days ABANDONED_GUEST_CART_RETENTION_DAYS "$ABANDONED_GUEST_CART_RETENTION_DAYS" 30
require_minimum_days CLOSED_INQUIRY_RETENTION_DAYS "$CLOSED_INQUIRY_RETENTION_DAYS" 180
require_minimum_days AUDIT_LOG_RETENTION_DAYS "$AUDIT_LOG_RETENTION_DAYS" 365

psql_args=(
  "$DATABASE_URL"
  -v ON_ERROR_STOP=1
  -v "guest_order_token_days=${GUEST_ORDER_TOKEN_RETENTION_DAYS}"
  -v "guest_cart_days=${ABANDONED_GUEST_CART_RETENTION_DAYS}"
  -v "closed_inquiry_days=${CLOSED_INQUIRY_RETENTION_DAYS}"
  -v "audit_log_days=${AUDIT_LOG_RETENTION_DAYS}"
)

if [[ "${APPLY_RETENTION:-}" != "1" ]]; then
  psql "${psql_args[@]}" -At <<'SQL'
SELECT 'guest_order_token_hashes_to_clear=' || COUNT(*)
FROM orders
WHERE guest_access_token_hash IS NOT NULL
  AND status IN ('delivered', 'cancelled', 'not_collected')
  AND updated_at < NOW() - (:'guest_order_token_days'::int * INTERVAL '1 day')
UNION ALL
SELECT 'abandoned_guest_carts_to_delete=' || COUNT(*)
FROM carts
WHERE user_id IS NULL
  AND updated_at < NOW() - (:'guest_cart_days'::int * INTERVAL '1 day')
UNION ALL
SELECT 'closed_inquiries_to_delete=' || COUNT(*)
FROM inquiries
WHERE status = 'closed'
  AND created_at < NOW() - (:'closed_inquiry_days'::int * INTERVAL '1 day')
UNION ALL
SELECT 'audit_logs_to_delete=' || COUNT(*)
FROM audit_logs
WHERE created_at < NOW() - (:'audit_log_days'::int * INTERVAL '1 day');
SQL
  printf '{"event":"retention_dry_run","apply":false}\n'
  exit 0
fi

psql "${psql_args[@]}" -At <<'SQL'
BEGIN;
WITH cleared_guest_tokens AS (
  UPDATE orders
  SET guest_access_token_hash = NULL,
      updated_at = NOW()
  WHERE guest_access_token_hash IS NOT NULL
    AND status IN ('delivered', 'cancelled', 'not_collected')
    AND updated_at < NOW() - (:'guest_order_token_days'::int * INTERVAL '1 day')
  RETURNING 1
),
deleted_guest_carts AS (
  DELETE FROM carts
  WHERE user_id IS NULL
    AND updated_at < NOW() - (:'guest_cart_days'::int * INTERVAL '1 day')
  RETURNING 1
),
deleted_closed_inquiries AS (
  DELETE FROM inquiries
  WHERE status = 'closed'
    AND created_at < NOW() - (:'closed_inquiry_days'::int * INTERVAL '1 day')
  RETURNING 1
),
deleted_audit_logs AS (
  DELETE FROM audit_logs
  WHERE created_at < NOW() - (:'audit_log_days'::int * INTERVAL '1 day')
  RETURNING 1
)
SELECT 'guest_order_token_hashes_cleared=' || (SELECT COUNT(*) FROM cleared_guest_tokens)
UNION ALL
SELECT 'abandoned_guest_carts_deleted=' || (SELECT COUNT(*) FROM deleted_guest_carts)
UNION ALL
SELECT 'closed_inquiries_deleted=' || (SELECT COUNT(*) FROM deleted_closed_inquiries)
UNION ALL
SELECT 'audit_logs_deleted=' || (SELECT COUNT(*) FROM deleted_audit_logs);
COMMIT;
SQL

printf '{"event":"retention_applied","apply":true}\n'
