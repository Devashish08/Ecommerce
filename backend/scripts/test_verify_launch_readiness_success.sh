#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_UNDER_TEST="${SCRIPT_DIR}/verify_launch_readiness.sh"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "$fake_bin"

cat >"${fake_bin}/sha256sum" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

for file in "$@"; do
  printf 'checksum-%s  %s\n' "$(basename "$file")" "$file"
done
SH
chmod +x "${fake_bin}/sha256sum"

cat >"${fake_bin}/psql" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

sql=""
version=""

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    -Atc)
      sql="$2"
      shift 2
      ;;
    -v)
      if [[ "${2:-}" == version=* ]]; then
        version="${2#version=}"
      fi
      shift 2
      ;;
    -*)
      shift
      ;;
    *)
      shift
      ;;
  esac
done

if [[ "$sql" == "" ]]; then
  sql="$(cat)"
fi

case "$sql" in
  *"SELECT checksum FROM schema_migrations"*)
    if [[ "$version" == "" ]]; then
      echo "migration version argument missing" >&2
      exit 1
    fi
    printf 'checksum-%s\n' "$version"
    ;;
  *"WHERE version NOT IN"*)
    ;;
  *"SELECT 'super_admins='"*)
    printf 'super_admins=1\n'
    printf 'assigned_shop_admins=2\n'
    printf 'active_shops=2\n'
    printf 'configured_shops=2\n'
    printf 'active_products=2\n'
    printf 'production_quality_products=2\n'
    printf 'paid_orders_without_payment=0\n'
    ;;
  *"SELECT slug FROM shops WHERE is_active = TRUE ORDER BY slug"*)
    printf 'green-grocery\n'
    printf 'paper-trail\n'
    ;;
  *"SELECT slug || E'\\t' || name FROM shops WHERE is_active = TRUE ORDER BY slug"*)
    printf 'green-grocery\tGreen Grocery\n'
    printf 'paper-trail\tPaper Trail\n'
    ;;
  *"jsonb_array_elements_text(p.images)"*)
    printf 'apples\thttps://cdn.shop.test/green-grocery/apples.jpg\n'
    printf 'notebooks\thttps://cdn.shop.test/paper-trail/notebooks.jpg\n'
    ;;
  *)
    echo "unexpected psql query:" >&2
    printf '%s\n' "$sql" >&2
    exit 1
    ;;
esac
SH
chmod +x "${fake_bin}/psql"

cat >"${fake_bin}/curl" <<'SH'
#!/usr/bin/env bash
set -euo pipefail

output_file=""
headers_file=""
write_format=""
method="GET"
origin=""
authorization=""
url=""

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    -o)
      output_file="$2"
      shift 2
      ;;
    -D)
      headers_file="$2"
      shift 2
      ;;
    -w)
      write_format="$2"
      shift 2
      ;;
    -X)
      method="$2"
      shift 2
      ;;
    -H)
      case "$2" in
        Origin:*) origin="${2#Origin: }" ;;
        Authorization:*) authorization="${2#Authorization: Bearer }" ;;
      esac
      shift 2
      ;;
    --data|--max-time|--proto|--proto-redir|--range)
      shift 2
      ;;
    -sS|-L)
      shift
      ;;
    *)
      url="$1"
      shift
      ;;
  esac
done

write_body() {
  local body="$1"
  if [[ "$output_file" != "" && "$output_file" != "/dev/null" ]]; then
    printf '%s' "$body" >"$output_file"
  else
    printf '%s' "$body"
  fi
}

write_headers() {
  local headers="$1"
  if [[ "$headers_file" != "" ]]; then
    printf '%b' "$headers" >"$headers_file"
  fi
}

finish() {
  local status="$1"
  if [[ "$write_format" != "" ]]; then
    printf '%s' "$status"
  fi
}

api_base="${FAKE_API_BASE:?}"
frontend_health_body='{"status":"ok","service":"frontend","public_config":{"api_url":"'"${FAKE_SITE_API_URL:?}"'","firebase_auth_domain":"shop-prod.firebaseapp.com","firebase_project_id":"shop-prod"}}'
frontend_headers='HTTP/2 200\r\nStrict-Transport-Security: max-age=31536000; includeSubDomains\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\n\r\n'

case "$url" in
  "${api_base}/api/health")
    if [[ "$method" == "OPTIONS" ]]; then
      write_headers "HTTP/2 204\r\nAccess-Control-Allow-Origin: ${origin}\r\n\r\n"
      finish 204
    else
      write_body '{"success":true,"data":{"status":"ok"}}'
      finish 200
    fi
    ;;
  https://shop.test/health|https://preview.shop.test/health)
    write_headers "$frontend_headers"
    write_body "$frontend_health_body"
    finish 200
    ;;
  "${api_base}/api/auth/verify-token")
    case "$authorization" in
      super-token)
        write_body '{"success":true,"data":{"user":{"role":"super_admin"},"admin_shops":[]}}'
        ;;
      green-token)
        write_body '{"success":true,"data":{"user":{"role":"shop_admin"},"admin_shops":[{"slug":"green-grocery"}]}}'
        ;;
      paper-token)
        write_body '{"success":true,"data":{"user":{"role":"shop_admin"},"admin_shops":[{"slug":"paper-trail"}]}}'
        ;;
      *)
        echo "unexpected auth token: ${authorization}" >&2
        exit 1
        ;;
    esac
    finish 200
    ;;
  "${api_base}/api/super-admin/shops")
    write_body '{"success":true,"data":{"shops":[{"slug":"green-grocery","name":"Green Grocery","is_active":true},{"slug":"paper-trail","name":"Paper Trail","is_active":true}]}}'
    finish 200
    ;;
  "${api_base}/api/admin/settings")
    write_body '{"success":true,"data":{"shop":{"slug":"green-grocery"}}}'
    finish 200
    ;;
  "${api_base}/api/shops/green-grocery")
    write_body '{"success":true,"data":{"slug":"green-grocery","name":"Green Grocery"}}'
    ;;
  "${api_base}/api/shops/paper-trail")
    write_body '{"success":true,"data":{"slug":"paper-trail","name":"Paper Trail"}}'
    ;;
  "${api_base}/api/shops/green-grocery/products?limit=1")
    write_body '{"success":true,"data":{"products":[{"slug":"apples"}]}}'
    ;;
  "${api_base}/api/shops/paper-trail/products?limit=1")
    write_body '{"success":true,"data":{"products":[{"slug":"notebooks"}]}}'
    ;;
  https://shop.test/green-grocery)
    write_body '<html><body>Green Grocery</body></html>'
    finish 200
    ;;
  https://shop.test/paper-trail)
    write_body '<html><body>Paper Trail</body></html>'
    finish 200
    ;;
  https://cdn.shop.test/green-grocery/apples.jpg|https://cdn.shop.test/paper-trail/notebooks.jpg)
    finish 200
    ;;
  *)
    echo "unexpected curl URL: ${url}" >&2
    exit 1
    ;;
esac
SH
chmod +x "${fake_bin}/curl"

stdout_file="${tmp_dir}/stdout"
stderr_file="${tmp_dir}/stderr"

# Runs the script with the settings every deployment shares, plus the
# addresses given as arguments.
run_readiness() {
  set +e
  env -i \
    PATH="${fake_bin}:${PATH}" \
    DATABASE_URL=postgres://user:pass@db.shop.test:5432/ecommerce?sslmode=require \
    NEXT_PUBLIC_FIREBASE_API_KEY=firebase-real-key \
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=shop-prod.firebaseapp.com \
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=shop-prod \
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=shop-prod.appspot.com \
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1234567890 \
    NEXT_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:abcdef \
    SUPER_ADMIN_ID_TOKEN=super-token \
    SHOP_ADMIN_ID_TOKENS=green-token,paper-token \
    HOST_SERVICE_CONFIGURED=true \
    SUPABASE_DATABASE_CONFIGURED=true \
    FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true \
    UPTIME_MONITOR_CONFIGURED=true \
    BACKUPS_ENABLED_CONFIRMED=true \
    BACKUP_RESTORE_DRILL_CONFIRMED=true \
    "$@" \
    "$SCRIPT_UNDER_TEST" >"$stdout_file" 2>"$stderr_file"
  local status=$?
  set -e

  if [[ "$status" -ne 0 ]]; then
    echo "launch readiness success fixture failed with ${status}" >&2
    cat "$stderr_file" >&2
    exit 1
  fi
}

# The site and the API at two addresses, with a second deployment of the site.
run_readiness \
  FAKE_API_BASE=https://api.shop.test \
  FAKE_SITE_API_URL=https://api.shop.test/api \
  FRONTEND_BASE_URL=https://shop.test \
  BACKEND_BASE_URL=https://api.shop.test \
  NEXT_PUBLIC_API_URL=https://api.shop.test/api \
  PREVIEW_BASE_URL=https://preview.shop.test

jq -e '
  .event == "launch_readiness_verified"
  and .frontend == "https://shop.test"
  and .backend == "https://api.shop.test"
  and .preview == "https://preview.shop.test"
  and .active_shops == 2
  and .active_products == 2
  and .checked_product_images == 2
' "$stdout_file" >/dev/null

# One service holds the site and the API: one address, no second deployment.
run_readiness \
  FAKE_API_BASE=https://shop.test \
  FAKE_SITE_API_URL=/api \
  FRONTEND_BASE_URL=https://shop.test \
  BACKEND_BASE_URL=https://shop.test \
  NEXT_PUBLIC_API_URL=/api

jq -e '
  .event == "launch_readiness_verified"
  and .frontend == "https://shop.test"
  and .backend == "https://shop.test"
  and .preview == ""
  and .active_shops == 2
  and .active_products == 2
  and .checked_product_images == 2
' "$stdout_file" >/dev/null

printf '{"event":"verify_launch_readiness_success_test_passed"}\n'
