#!/usr/bin/env bash
set -euo pipefail

require_env() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "${name} is required" >&2
    exit 1
  fi
}

require_true() {
  local name="$1"
  require_env "$name"
  if [[ "${!name}" != "true" ]]; then
    echo "${name} must be true" >&2
    exit 1
  fi
}

require_https_url() {
  local name="$1"
  require_env "$name"
  if [[ ! "${!name}" =~ ^https:// ]]; then
    echo "${name} must start with https://" >&2
    exit 1
  fi
}

require_real_value() {
  local name="$1"
  require_env "$name"
  if [[ "${!name}" =~ \<|\>|your_|example|placeholder ]]; then
    echo "${name} still contains a placeholder value" >&2
    exit 1
  fi
}

for binary in curl jq psql sha256sum; do
  if ! command -v "$binary" >/dev/null 2>&1; then
    echo "${binary} is required" >&2
    exit 1
  fi
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
MIGRATIONS_DIR="${REPO_ROOT}/backend/migrations"
mapfile -t migration_files < <(find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name '*.sql' | sort)
if [[ "${#migration_files[@]}" -eq 0 ]]; then
  echo "No migration files found in ${MIGRATIONS_DIR}" >&2
  exit 1
fi

require_env DATABASE_URL
require_https_url FRONTEND_BASE_URL
require_https_url BACKEND_BASE_URL
require_env NEXT_PUBLIC_API_URL
# A second deployment of the site is checked only where the host offers one.
PREVIEW_BASE_URL="${PREVIEW_BASE_URL:-}"
if [[ -n "$PREVIEW_BASE_URL" ]]; then
  require_https_url PREVIEW_BASE_URL
fi
require_env NEXT_PUBLIC_FIREBASE_API_KEY
require_env NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
require_env NEXT_PUBLIC_FIREBASE_PROJECT_ID
require_env NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
require_env NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
require_env NEXT_PUBLIC_FIREBASE_APP_ID
require_env SUPER_ADMIN_ID_TOKEN
require_env SHOP_ADMIN_ID_TOKENS
SHOP_ADMIN_ID_TOKENS="${SHOP_ADMIN_ID_TOKENS}"

require_real_value DATABASE_URL
require_real_value FRONTEND_BASE_URL
require_real_value BACKEND_BASE_URL
require_real_value NEXT_PUBLIC_API_URL
if [[ -n "$PREVIEW_BASE_URL" ]]; then
  require_real_value PREVIEW_BASE_URL
fi
require_real_value NEXT_PUBLIC_FIREBASE_API_KEY
require_real_value NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
require_real_value NEXT_PUBLIC_FIREBASE_PROJECT_ID
require_real_value NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
require_real_value NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
require_real_value NEXT_PUBLIC_FIREBASE_APP_ID
require_real_value SUPER_ADMIN_ID_TOKEN
require_real_value SHOP_ADMIN_ID_TOKENS

require_true HOST_SERVICE_CONFIGURED
require_true SUPABASE_DATABASE_CONFIGURED
require_true FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED
require_true UPTIME_MONITOR_CONFIGURED
require_true BACKUPS_ENABLED_CONFIRMED
require_true BACKUP_RESTORE_DRILL_CONFIRMED

expected_api_url="${BACKEND_BASE_URL%/}/api"
if [[ "${NEXT_PUBLIC_API_URL%/}" == "/api" ]]; then
  # The browser calls the site's own address, so the site must be the way to the API.
  if [[ "${BACKEND_BASE_URL%/}" != "${FRONTEND_BASE_URL%/}" ]]; then
    echo "NEXT_PUBLIC_API_URL is /api, so BACKEND_BASE_URL must equal FRONTEND_BASE_URL" >&2
    exit 1
  fi
elif [[ "${NEXT_PUBLIC_API_URL%/}" != "$expected_api_url" ]]; then
  echo "NEXT_PUBLIC_API_URL must equal ${expected_api_url}" >&2
  exit 1
fi

if [[ -n "$PREVIEW_BASE_URL" && "${PREVIEW_BASE_URL%/}" == "${FRONTEND_BASE_URL%/}" ]]; then
  echo "PREVIEW_BASE_URL must be distinct from FRONTEND_BASE_URL" >&2
  exit 1
fi

if [[ "$DATABASE_URL" =~ localhost|127\.0\.0\.1|0\.0\.0\.0 ]]; then
  echo "DATABASE_URL appears to be local; refusing launch readiness pass" >&2
  exit 1
fi

if [[ ! "$DATABASE_URL" =~ (\?|&)sslmode=(require|verify-ca|verify-full)($|&) ]]; then
  echo "DATABASE_URL must explicitly use sslmode=require, verify-ca, or verify-full for production" >&2
  exit 1
fi

frontend_health_url="${FRONTEND_BASE_URL%/}/health"
backend_health_url="${BACKEND_BASE_URL%/}/api/health"
preview_health_url="${PREVIEW_BASE_URL%/}/health"

check_json_success() {
  local label="$1"
  local url="$2"
  local response_file
  response_file="$(mktemp)"
  local status

  status="$(curl -sS -o "$response_file" -w '%{http_code}' --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" "$url")"
  if [[ "$status" != "200" ]]; then
    echo "${label} health failed: ${url} -> HTTP ${status}" >&2
    cat "$response_file" >&2
    rm -f "$response_file"
    exit 1
  fi

  if ! jq -e '.success == true or .status == "ok"' "$response_file" >/dev/null; then
    echo "${label} health returned unexpected response: ${url}" >&2
    cat "$response_file" >&2
    rm -f "$response_file"
    exit 1
  fi
  rm -f "$response_file"
}

check_json_success "backend" "$backend_health_url"

require_response_header() {
  local headers_file="$1"
  local label="$2"
  local header_name="$3"
  local expected_value="$4"

  if ! awk -v header_name="$header_name" -v expected_value="$expected_value" '
    BEGIN { found = 0 }
    tolower($0) ~ "^" tolower(header_name) ":" {
      value = $0
      sub(/^[^:]+:[[:space:]]*/, "", value)
      sub(/\r$/, "", value)
      if (tolower(value) == tolower(expected_value)) found = 1
    }
    END { exit found ? 0 : 1 }
  ' "$headers_file"; then
    echo "${label} did not return required ${header_name}: ${expected_value}" >&2
    cat "$headers_file" >&2
    return 1
  fi
}

check_frontend_health_config() {
  local label="$1"
  local url="$2"
  local response_file
  response_file="$(mktemp)"
  local headers_file
  headers_file="$(mktemp)"
  local status

  status="$(curl -sS -D "$headers_file" -o "$response_file" -w '%{http_code}' --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" "$url")"
  if [[ "$status" != "200" ]]; then
    echo "${label} health failed: ${url} -> HTTP ${status}" >&2
    cat "$response_file" >&2
    rm -f "$response_file" "$headers_file"
    exit 1
  fi

  require_response_header "$headers_file" "$label" "Strict-Transport-Security" "max-age=31536000; includeSubDomains" || {
    rm -f "$response_file" "$headers_file"
    exit 1
  }
  require_response_header "$headers_file" "$label" "X-Content-Type-Options" "nosniff" || {
    rm -f "$response_file" "$headers_file"
    exit 1
  }
  require_response_header "$headers_file" "$label" "X-Frame-Options" "DENY" || {
    rm -f "$response_file" "$headers_file"
    exit 1
  }

  if ! jq -e \
    --arg api_url "${NEXT_PUBLIC_API_URL%/}" \
    --arg firebase_auth_domain "$NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN" \
    --arg firebase_project_id "$NEXT_PUBLIC_FIREBASE_PROJECT_ID" \
    '.status == "ok"
      and .service == "frontend"
      and ((.public_config.api_url // "") | rtrimstr("/")) == $api_url
      and (.public_config.firebase_auth_domain // "") == $firebase_auth_domain
      and (.public_config.firebase_project_id // "") == $firebase_project_id' \
    "$response_file" >/dev/null; then
    echo "${label} health public config does not match expected API/Firebase settings: ${url}" >&2
    cat "$response_file" >&2
    rm -f "$response_file" "$headers_file"
    exit 1
  fi

  rm -f "$response_file" "$headers_file"
}

check_frontend_health_config "frontend" "$frontend_health_url"
if [[ -n "$PREVIEW_BASE_URL" ]]; then
  check_frontend_health_config "preview" "$preview_health_url"
fi

check_cors_origin() {
  local origin="$1"
  local response_headers
  response_headers="$(mktemp)"
  local status

  status="$(curl -sS -o /dev/null -D "$response_headers" -w '%{http_code}' --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" \
    -X OPTIONS \
    -H "Origin: ${origin}" \
    -H 'Access-Control-Request-Method: GET' \
    -H 'Access-Control-Request-Headers: Authorization, Content-Type' \
    "${BACKEND_BASE_URL%/}/api/health")"

  if [[ "$status" != "204" && "$status" != "200" ]]; then
    echo "CORS preflight failed for origin ${origin}: HTTP ${status}" >&2
    cat "$response_headers" >&2
    rm -f "$response_headers"
    exit 1
  fi

  if ! awk -v origin="$origin" '
    BEGIN { found = 0 }
    tolower($0) ~ /^access-control-allow-origin:/ {
      value = $0
      sub(/^[^:]+:[[:space:]]*/, "", value)
      sub(/\r$/, "", value)
      if (value == origin) found = 1
    }
    END { exit found ? 0 : 1 }
  ' "$response_headers"; then
    echo "CORS preflight did not allow origin ${origin}" >&2
    cat "$response_headers" >&2
    rm -f "$response_headers"
    exit 1
  fi

  rm -f "$response_headers"
}

check_cors_origin "${FRONTEND_BASE_URL%/}"
if [[ -n "$PREVIEW_BASE_URL" ]]; then
  check_cors_origin "${PREVIEW_BASE_URL%/}"
fi

check_html_success() {
  local label="$1"
  local url="$2"
  local expected_text="$3"
  local response_file
  response_file="$(mktemp)"
  local status

  status="$(curl -L -sS -o "$response_file" -w '%{http_code}' --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" "$url")"
  if [[ ! "$status" =~ ^(2|3)[0-9][0-9]$ ]]; then
    echo "${label} page failed: ${url} -> HTTP ${status}" >&2
    rm -f "$response_file"
    exit 1
  fi

  if ! grep -Fqi "$expected_text" "$response_file"; then
    echo "${label} page did not contain expected text ${expected_text}: ${url}" >&2
    rm -f "$response_file"
    exit 1
  fi

  rm -f "$response_file"
}

reject_private_url() {
  local label="$1"
  local url="$2"
  local host
  host="$(printf '%s' "$url" | awk -F/ '{print tolower($3)}' | sed 's/:.*$//')"

  if [[ "$host" == "localhost" || "$host" == "127."* || "$host" == "0.0.0.0" || "$host" == "10."* || "$host" == "192.168."* || "$host" =~ ^172\.(1[6-9]|2[0-9]|3[0-1])\. ]]; then
    echo "${label} points to a local or private host: ${url}" >&2
    return 1
  fi
  return 0
}

api_request() {
  local method="$1"
  local path="$2"
  local token="$3"
  local body="${4:-}"
  local response_file
  response_file="$(mktemp)"
  local status

  if [[ "$body" == "" ]]; then
    status="$(curl -sS -o "$response_file" -w '%{http_code}' --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" \
      -X "$method" \
      -H "Authorization: Bearer ${token}" \
      "${BACKEND_BASE_URL%/}/api${path}")"
  else
    status="$(curl -sS -o "$response_file" -w '%{http_code}' --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" \
      -X "$method" \
      -H "Authorization: Bearer ${token}" \
      -H 'Content-Type: application/json' \
      --data "$body" \
      "${BACKEND_BASE_URL%/}/api${path}")"
  fi

  if [[ "$status" != "200" ]]; then
    echo "Authenticated API check failed: ${method} ${path} -> HTTP ${status}" >&2
    cat "$response_file" >&2
    rm -f "$response_file"
    exit 1
  fi

  if ! jq -e '.success == true' "$response_file" >/dev/null; then
    echo "Authenticated API check returned unsuccessful response: ${method} ${path}" >&2
    cat "$response_file" >&2
    rm -f "$response_file"
    exit 1
  fi

  cat "$response_file"
  rm -f "$response_file"
}

super_auth_response="$(api_request POST '/auth/verify-token' "$SUPER_ADMIN_ID_TOKEN" '{}')"
if [[ "$(jq -r '.data.user.role // empty' <<<"$super_auth_response")" != "super_admin" ]]; then
  echo "SUPER_ADMIN_ID_TOKEN did not verify as a super_admin user" >&2
  exit 1
fi
super_shops_response="$(api_request GET '/super-admin/shops' "$SUPER_ADMIN_ID_TOKEN")"

verify_migrations() {
  local expected_versions_file
  expected_versions_file="$(mktemp)"
  for file in "${migration_files[@]}"; do
    local version
    local checksum
    local applied_checksum
    version="$(basename "$file")"
    checksum="$(sha256sum "$file" | awk '{print $1}')"
    printf '%s\n' "$version" >>"$expected_versions_file"

    applied_checksum="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At -v version="$version" <<'SQL'
SELECT checksum FROM schema_migrations WHERE version = :'version';
SQL
)"
    if [[ "$applied_checksum" == "" ]]; then
      echo "Migration ${version} is missing from production schema_migrations" >&2
      rm -f "$expected_versions_file"
      exit 1
    fi
    if [[ "$applied_checksum" != "$checksum" ]]; then
      echo "Migration checksum mismatch for ${version}" >&2
      echo "Expected: ${checksum}" >&2
      echo "Applied:  ${applied_checksum}" >&2
      rm -f "$expected_versions_file"
      exit 1
    fi
  done

  extra_migrations="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At <<SQL
SELECT version
FROM schema_migrations
WHERE version NOT IN ($(awk '{printf "%s'\''%s'\''", sep, $0; sep=", "}' "$expected_versions_file"))
ORDER BY version;
SQL
)"
  rm -f "$expected_versions_file"

  if [[ "$extra_migrations" != "" ]]; then
    echo "Production schema_migrations contains versions not present in this repo:" >&2
    echo "$extra_migrations" >&2
    exit 1
  fi
}

verify_migrations

launch_counts_file="$(mktemp)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At <<'SQL' >"$launch_counts_file"
SELECT 'super_admins=' || COUNT(*) FROM users WHERE role = 'super_admin'
UNION ALL
SELECT 'assigned_shop_admins=' || COUNT(DISTINCT su.user_id)
FROM shop_users su
JOIN users u ON u.id = su.user_id
JOIN shops s ON s.id = su.shop_id
WHERE u.role = 'shop_admin' AND s.is_active = TRUE
UNION ALL
SELECT 'active_shops=' || COUNT(*) FROM shops WHERE is_active = TRUE
UNION ALL
SELECT 'configured_shops=' || COUNT(*)
FROM shops
WHERE is_active = TRUE
  AND NULLIF(TRIM(name), '') IS NOT NULL
  AND NULLIF(TRIM(city), '') IS NOT NULL
  AND NULLIF(TRIM(address), '') IS NOT NULL
  AND pincode ~ '^[0-9]{6}$'
  AND NULLIF(TRIM(whatsapp_number), '') IS NOT NULL
  AND regexp_replace(whatsapp_number, '[^0-9]', '', 'g') ~ '^[0-9]{10,15}$'
  AND COALESCE(jsonb_array_length(settings->'serviceable_pincodes'), 0) > 0
  AND NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(settings->'serviceable_pincodes') AS serviceable_pincode(value)
    WHERE TRIM(serviceable_pincode.value) !~ '^[0-9]{6}$'
  )
  AND NULLIF(TRIM(settings->>'pickup_hours'), '') IS NOT NULL
  AND NULLIF(TRIM(settings->>'store_address'), '') IS NOT NULL
  AND (
    COALESCE((settings->>'pickup_enabled')::boolean, false)
    OR COALESCE((settings->>'delivery_enabled')::boolean, false)
  )
UNION ALL
SELECT 'active_products=' || COUNT(*) FROM products WHERE is_active = TRUE
UNION ALL
SELECT 'production_quality_products=' || COUNT(*)
FROM products
WHERE is_active = TRUE
  AND NULLIF(TRIM(name), '') IS NOT NULL
  AND LENGTH(TRIM(COALESCE(description, ''))) >= 12
  AND price > 0
  AND (compare_price IS NULL OR compare_price >= price)
  AND stock >= 0
  AND jsonb_array_length(images) > 0
  AND images::text NOT ILIKE '%placehold.co%'
  AND images::text NOT ILIKE '%placeholder%'
UNION ALL
SELECT 'paid_orders_without_payment=' || COUNT(*)
FROM orders o
WHERE o.payment_status = 'paid'
  AND NOT EXISTS (
    SELECT 1
    FROM payments p
    WHERE p.order_id = o.id
      AND p.shop_id = o.shop_id
      AND p.status = 'paid'
      AND p.amount = o.total
  );
SQL

count_value() {
  local key="$1"
  awk -F= -v key="$key" '$1 == key {print $2}' "$launch_counts_file"
}

super_admins="$(count_value super_admins)"
assigned_shop_admins="$(count_value assigned_shop_admins)"
active_shops="$(count_value active_shops)"
configured_shops="$(count_value configured_shops)"
active_products="$(count_value active_products)"
production_quality_products="$(count_value production_quality_products)"
paid_orders_without_payment="$(count_value paid_orders_without_payment)"
rm -f "$launch_counts_file"

if ! jq -e --argjson active_shop_count "$active_shops" '
  (($active_shop_count > 0)
    and (((.data.shops // []) | map(select(.is_active == true)) | length) == $active_shop_count))
' <<<"$super_shops_response" >/dev/null; then
  echo "Super-admin API did not return the expected active production shops" >&2
  exit 1
fi

active_shop_slugs_file="$(mktemp)"
active_shop_rows_file="$(mktemp)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "SELECT slug FROM shops WHERE is_active = TRUE ORDER BY slug" >"$active_shop_slugs_file"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "SELECT slug || E'\t' || name FROM shops WHERE is_active = TRUE ORDER BY slug" >"$active_shop_rows_file"

super_admin_shop_slugs_file="$(mktemp)"
jq -r '.data.shops[] | select(.is_active == true) | .slug' <<<"$super_shops_response" | sort -u >"$super_admin_shop_slugs_file"
if ! cmp -s "$active_shop_slugs_file" "$super_admin_shop_slugs_file"; then
  echo "Super-admin API active shop slugs do not match production database active shops" >&2
  rm -f "$active_shop_slugs_file" "$active_shop_rows_file" "$super_admin_shop_slugs_file"
  exit 1
fi

verified_shop_slugs_file="$(mktemp)"
IFS=',' read -r -a shop_admin_tokens <<<"$SHOP_ADMIN_ID_TOKENS"
for raw_token in "${shop_admin_tokens[@]}"; do
  token="$(printf '%s' "$raw_token" | xargs)"
  if [[ "$token" == "" ]]; then
    continue
  fi

  shop_admin_auth_response="$(api_request POST '/auth/verify-token' "$token" '{}')"
  if [[ "$(jq -r '.data.user.role // empty' <<<"$shop_admin_auth_response")" != "shop_admin" ]]; then
    echo "A provided shop-admin token did not verify as a shop_admin user" >&2
    rm -f "$active_shop_slugs_file" "$active_shop_rows_file" "$super_admin_shop_slugs_file" "$verified_shop_slugs_file"
    exit 1
  fi
  if ! jq -e '(.data.admin_shops // []) | length > 0' <<<"$shop_admin_auth_response" >/dev/null; then
    echo "A provided shop-admin token has no assigned admin shops" >&2
    rm -f "$active_shop_slugs_file" "$active_shop_rows_file" "$super_admin_shop_slugs_file" "$verified_shop_slugs_file"
    exit 1
  fi
  jq -r '.data.admin_shops[].slug' <<<"$shop_admin_auth_response" >>"$verified_shop_slugs_file"
  api_request GET '/admin/settings' "$token" >/dev/null
done
sort -u -o "$verified_shop_slugs_file" "$verified_shop_slugs_file"

missing_admin_shop_slugs=()
while IFS= read -r active_slug; do
  if ! grep -Fxq "$active_slug" "$verified_shop_slugs_file"; then
    missing_admin_shop_slugs+=("$active_slug")
  fi
done <"$active_shop_slugs_file"

if (( ${#missing_admin_shop_slugs[@]} > 0 )); then
  echo "No verified shop-admin token was provided for active shops: ${missing_admin_shop_slugs[*]}" >&2
  rm -f "$active_shop_slugs_file" "$active_shop_rows_file" "$super_admin_shop_slugs_file" "$verified_shop_slugs_file"
  exit 1
fi

while IFS=$'\t' read -r shop_slug shop_name; do
  if [[ "$shop_slug" == "" || "$shop_name" == "" ]]; then
    continue
  fi

  shop_api_response="$(curl -sS --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" "${BACKEND_BASE_URL%/}/api/shops/${shop_slug}")"
  if ! jq -e --arg slug "$shop_slug" --arg name "$shop_name" '.success == true and .data.slug == $slug and .data.name == $name' <<<"$shop_api_response" >/dev/null; then
    echo "Public shop API did not return expected shop data for ${shop_slug}" >&2
    rm -f "$active_shop_slugs_file" "$active_shop_rows_file" "$super_admin_shop_slugs_file" "$verified_shop_slugs_file"
    exit 1
  fi

  products_api_response="$(curl -sS --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" "${BACKEND_BASE_URL%/}/api/shops/${shop_slug}/products?limit=1")"
  if ! jq -e '.success == true and ((.data.products // []) | length > 0)' <<<"$products_api_response" >/dev/null; then
    echo "Public product API returned no launch products for ${shop_slug}" >&2
    rm -f "$active_shop_slugs_file" "$active_shop_rows_file" "$super_admin_shop_slugs_file" "$verified_shop_slugs_file"
    exit 1
  fi

  check_html_success "storefront ${shop_slug}" "${FRONTEND_BASE_URL%/}/${shop_slug}" "$shop_name"
done <"$active_shop_rows_file"

rm -f "$active_shop_slugs_file" "$active_shop_rows_file" "$super_admin_shop_slugs_file" "$verified_shop_slugs_file"

if (( super_admins < 1 )); then
  echo "No super_admin user found in production database" >&2
  exit 1
fi
if (( assigned_shop_admins < 1 )); then
  echo "No active shop_admin assignment found in production database" >&2
  exit 1
fi
if (( active_shops < 1 )); then
  echo "No active shops found in production database" >&2
  exit 1
fi
if (( configured_shops != active_shops )); then
  echo "Not all active shops have launch-ready contacts, addresses, pickup hours, and serviceable pincodes" >&2
  exit 1
fi
if (( active_products < 1 )); then
  echo "No active products found in production database" >&2
  exit 1
fi
if (( production_quality_products != active_products )); then
  echo "Not all active products have launch-ready descriptions and non-placeholder images" >&2
  exit 1
fi
if (( paid_orders_without_payment != 0 )); then
  echo "At least one paid order is missing a matching paid payment collection record" >&2
  exit 1
fi

product_images_file="$(mktemp)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At <<SQL >"$product_images_file"
SELECT product_slug || E'\t' || image_url
FROM (
  SELECT p.slug AS product_slug, img.image_url
  FROM products p
  CROSS JOIN LATERAL jsonb_array_elements_text(p.images) WITH ORDINALITY AS img(image_url, sort_order)
  WHERE p.is_active = TRUE
  ORDER BY p.slug, img.sort_order
) checked_images;
SQL

checked_images=0
while IFS=$'\t' read -r product_slug image_url; do
  if [[ "$product_slug" == "" || "$image_url" == "" ]]; then
    continue
  fi
  if [[ ! "$image_url" =~ ^https:// ]]; then
    echo "Product ${product_slug} has non-HTTPS image URL: ${image_url}" >&2
    rm -f "$product_images_file"
    exit 1
  fi
  if ! reject_private_url "Product ${product_slug} image URL" "$image_url"; then
    rm -f "$product_images_file"
    exit 1
  fi

  status="$(curl -L -sS -o /dev/null -w '%{http_code}' --max-time "${LAUNCH_CHECK_TIMEOUT_SECONDS:-15}" --proto '=https' --proto-redir '=https' --range 0-0 "$image_url")"
  if [[ ! "$status" =~ ^(2|3)[0-9][0-9]$ ]]; then
    echo "Product ${product_slug} image URL is not reachable: ${image_url} -> HTTP ${status}" >&2
    rm -f "$product_images_file"
    exit 1
  fi
  checked_images=$((checked_images + 1))
done <"$product_images_file"
rm -f "$product_images_file"

if (( checked_images < active_products )); then
  echo "Checked ${checked_images} product image URLs for ${active_products} active products; each active product must have at least one reachable image" >&2
  exit 1
fi

printf '{"event":"launch_readiness_verified","frontend":"%s","backend":"%s","preview":"%s","active_shops":%s,"active_products":%s,"checked_product_images":%s}\n' \
  "$FRONTEND_BASE_URL" \
  "$BACKEND_BASE_URL" \
  "$PREVIEW_BASE_URL" \
  "$active_shops" \
  "$active_products" \
  "$checked_images"
