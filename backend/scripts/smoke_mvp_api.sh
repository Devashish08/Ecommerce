#!/usr/bin/env bash
set -euo pipefail

API_BASE_URL="${API_BASE_URL:-http://localhost:8080/api}"
CUSTOMER_TOKEN="${CUSTOMER_TOKEN:-dev:dev-customer?email=customer%40example.test&name=Dev+Customer&phone=%2B919876543210}"
GREEN_GROCERY_ADMIN_TOKEN="${GREEN_GROCERY_ADMIN_TOKEN:-dev:dev-shop-admin-grocery?email=grocery-admin%40example.test&name=Green+Grocery+Admin}"
PAPER_TRAIL_ADMIN_TOKEN="${PAPER_TRAIL_ADMIN_TOKEN:-dev:dev-shop-admin-stationery?email=stationery-admin%40example.test&name=Stationery+Admin}"

tmpdir="$(mktemp -d)"
declare -a RESTORE_SETTINGS_TOKENS=()
declare -a RESTORE_SETTINGS_BODIES=()

restore_settings_all() {
  local i
  for i in "${!RESTORE_SETTINGS_TOKENS[@]}"; do
    request PUT '/admin/settings' "${RESTORE_SETTINGS_TOKENS[$i]}" "${RESTORE_SETTINGS_BODIES[$i]}" >/dev/null || true
  done
}

cleanup() {
  restore_settings_all
  rm -rf "$tmpdir"
}
trap cleanup EXIT

request() {
  local method="$1"
  local path="$2"
  local token="${3:-}"
  local body="${4:-}"
  local response_file="$tmpdir/response.json"
  local status

  if [[ "$body" == "" ]]; then
    status="$(curl -sS -o "$response_file" -w '%{http_code}' \
      -X "$method" \
      ${token:+-H "Authorization: Bearer ${token}"} \
      "${API_BASE_URL}${path}")"
  else
    status="$(curl -sS -o "$response_file" -w '%{http_code}' \
      -X "$method" \
      -H 'Content-Type: application/json' \
      ${token:+-H "Authorization: Bearer ${token}"} \
      --data "$body" \
      "${API_BASE_URL}${path}")"
  fi

  if [[ "$status" != "200" ]]; then
    echo "Request failed: ${method} ${path} -> HTTP ${status}" >&2
    cat "$response_file" >&2
    exit 1
  fi

  if ! jq -e '.success == true' "$response_file" >/dev/null; then
    echo "Request returned unsuccessful response: ${method} ${path}" >&2
    cat "$response_file" >&2
    exit 1
  fi

  cat "$response_file"
}

health_status="$(curl -fsS -o /dev/null -w '%{http_code}' "${API_BASE_URL}/health")"
if [[ "$health_status" != "200" ]]; then
  echo "Backend health check failed: HTTP ${health_status}" >&2
  exit 1
fi

request POST '/auth/verify-token' "$CUSTOMER_TOKEN" '{}' >/dev/null
echo "customer dev login verified"

verify_customer_order_status() {
  local order_id="$1"
  local expected_status="$2"
  local customer_order_json customer_status

  customer_order_json="$(request GET "/orders/${order_id}" "$CUSTOMER_TOKEN")"
  customer_status="$(jq -r '.data.status' <<<"$customer_order_json")"
  if [[ "$customer_status" != "$expected_status" ]]; then
    echo "Customer order status mismatch for ${order_id}: got ${customer_status}, want ${expected_status}" >&2
    exit 1
  fi
}

run_shop_smoke() {
  local shop_slug="$1"
  local admin_token="$2"
  local delivery_charge="$3"
  local serviceable_pincode="$4"
  local whatsapp_number="$5"
  local city="$6"
  local address="$7"
  local pickup_hours="$8"

  request POST '/auth/verify-token' "$admin_token" '{}' >/dev/null
  echo "admin dev login verified for ${shop_slug}"

  local products_json product_id
  products_json="$(request GET "/shops/${shop_slug}/products?limit=1")"
  product_id="$(jq -r '.data.products[0].id // empty' <<<"$products_json")"
  if [[ "$product_id" == "" ]]; then
    echo "No seeded product found for ${shop_slug}" >&2
    exit 1
  fi

  local categories_json category_id
  categories_json="$(request GET '/admin/categories' "$admin_token")"
  category_id="$(jq -r '.data.categories[0].id // empty' <<<"$categories_json")"
  if [[ "$category_id" == "" ]]; then
    echo "No admin category found for ${shop_slug}" >&2
    exit 1
  fi

  local settings_json restore_settings_body updated_settings_body
  settings_json="$(request GET '/admin/settings' "$admin_token")"
  restore_settings_body="$(jq -c '{
    whatsapp_number: .data.whatsapp_number,
    city: .data.city,
    address: .data.address,
    pincode: .data.pincode,
    is_active: .data.is_active,
    settings: .data.settings
  }' <<<"$settings_json")"
  RESTORE_SETTINGS_TOKENS+=("$admin_token")
  RESTORE_SETTINGS_BODIES+=("$restore_settings_body")

  updated_settings_body="$(jq -nc \
    --arg whatsapp_number "$whatsapp_number" \
    --arg city "$city" \
    --arg address "$address" \
    --arg pincode "$serviceable_pincode" \
    --arg pickup_hours "$pickup_hours" \
    --argjson delivery_charge "$delivery_charge" \
    '{
      whatsapp_number: $whatsapp_number,
      city: $city,
      address: $address,
      pincode: $pincode,
      is_active: true,
      settings: {
        pickup_enabled: true,
        delivery_enabled: true,
        delivery_charge: $delivery_charge,
        free_delivery_above: 99999999,
        serviceable_pincodes: [$pincode],
        pickup_hours: $pickup_hours,
        store_address: $address
      }
    }')"
  request PUT '/admin/settings' "$admin_token" "$updated_settings_body" >/dev/null

  request DELETE "/shops/${shop_slug}/cart" "$CUSTOMER_TOKEN" >/dev/null
  request POST "/shops/${shop_slug}/cart" "$CUSTOMER_TOKEN" \
    "{\"product_id\":\"${product_id}\",\"quantity\":1}" >/dev/null

  local order_body order_json order_id subtotal actual_delivery_charge total expected_total
  order_body="$(jq -nc --arg pincode "$serviceable_pincode" '{
    delivery_method: "delivery",
    payment_method: "cod",
    shipping_address: {
      name: "Dev Customer",
      phone: "+919876543210",
      address_line1: "Test House",
      city: "Pune",
      state: "MH",
      pincode: $pincode
    },
    notes: "local smoke test"
  }')"
  order_json="$(request POST "/shops/${shop_slug}/orders" "$CUSTOMER_TOKEN" "$order_body")"
  order_id="$(jq -r '.data.id' <<<"$order_json")"
  subtotal="$(jq -r '.data.subtotal' <<<"$order_json")"
  actual_delivery_charge="$(jq -r '.data.delivery_charge' <<<"$order_json")"
  total="$(jq -r '.data.total' <<<"$order_json")"
  expected_total=$((subtotal + delivery_charge))

  if [[ "$actual_delivery_charge" != "$delivery_charge" || "$total" != "$expected_total" ]]; then
    echo "Settings-driven checkout total mismatch for ${shop_slug}: subtotal=${subtotal} delivery=${actual_delivery_charge} total=${total}" >&2
    exit 1
  fi
  echo "logged-in checkout and settings-driven totals verified for ${shop_slug} order ${order_id}"

  request PUT "/admin/orders/${order_id}/status" "$admin_token" '{"status":"confirmed"}' >/dev/null
  verify_customer_order_status "$order_id" "confirmed"

  local payment_json payment_id admin_order_json admin_payment_status
  payment_json="$(request PUT "/admin/orders/${order_id}/payment" "$admin_token" '{}')"
  payment_id="$(jq -r '.data.payment_id // empty' <<<"$payment_json")"
  if [[ "$payment_id" == "" ]]; then
    echo "Admin mark-paid did not return a payment ledger id for ${order_id}" >&2
    exit 1
  fi
  admin_order_json="$(request GET "/admin/orders/${order_id}" "$admin_token")"
  admin_payment_status="$(jq -r '.data.payment_status // empty' <<<"$admin_order_json")"
  if [[ "$admin_payment_status" != "paid" ]]; then
    echo "Admin mark-paid did not persist paid status for ${order_id}" >&2
    exit 1
  fi
  echo "admin manual payment collection verified for ${shop_slug} order ${order_id}"

  local next_status
  for next_status in processing shipped out_for_delivery delivered; do
    request PUT "/admin/orders/${order_id}/status" "$admin_token" "{\"status\":\"${next_status}\"}" >/dev/null
    verify_customer_order_status "$order_id" "$next_status"
  done
  echo "admin delivery workflow and customer status visibility verified for ${shop_slug}"

  local product_slug create_product_body created_product_json created_product_id
  product_slug="smoke-${shop_slug}-$(date -u +%Y%m%d%H%M%S)"
  create_product_body="$(jq -nc --arg category_id "$category_id" --arg slug "$product_slug" '{
    category_id: $category_id,
    name: "Smoke Test Product",
    slug: $slug,
    description: "Created by local smoke test",
    price: 12345,
    compare_price: 15000,
    images: ["https://res.cloudinary.com/demo/image/upload/smoke.png"],
    stock: 3,
    low_stock_threshold: 1,
    sku: "",
    is_active: true,
    hide_when_out_of_stock: false,
    attributes: {smoke: true}
  }')"
  created_product_json="$(request POST '/admin/products' "$admin_token" "$create_product_body")"
  created_product_id="$(jq -r '.data.id' <<<"$created_product_json")"

  local public_product_json
  public_product_json="$(request GET "/shops/${shop_slug}/products/${product_slug}" '')"
  jq -e --arg category_id "$category_id" '.success == true and .data.sku == "" and .data.category_id == $category_id' <<<"$public_product_json" >/dev/null

  local update_product_body updated_product_json updated_name deleted_product_json deleted_active
  update_product_body="$(jq -nc --arg category_id "$category_id" --arg slug "$product_slug" '{
    category_id: $category_id,
    name: "Smoke Test Product Updated",
    slug: $slug,
    description: "Updated by local smoke test",
    price: 13000,
    compare_price: 15000,
    images: ["https://res.cloudinary.com/demo/image/upload/smoke-updated.png"],
    stock: 4,
    expected_stock: 3,
    low_stock_threshold: 1,
    sku: "SMOKE-002",
    is_active: true,
    hide_when_out_of_stock: false,
    attributes: {smoke: "updated"}
  }')"
  request PUT "/admin/products/${created_product_id}" "$admin_token" "$update_product_body" >/dev/null
  updated_product_json="$(request GET "/admin/products/${created_product_id}" "$admin_token")"
  updated_name="$(jq -r '.data.name' <<<"$updated_product_json")"
  if [[ "$updated_name" != "Smoke Test Product Updated" ]]; then
    echo "Admin product update did not persist for ${shop_slug}" >&2
    exit 1
  fi
  request DELETE "/admin/products/${created_product_id}" "$admin_token" >/dev/null
  deleted_product_json="$(request GET "/admin/products/${created_product_id}" "$admin_token")"
  deleted_active="$(jq -r '.data.is_active' <<<"$deleted_product_json")"
  if [[ "$deleted_active" != "false" ]]; then
    echo "Admin product delete did not deactivate product for ${shop_slug}" >&2
    exit 1
  fi
  echo "admin product CRUD verified for ${shop_slug}"

  printf '{"event":"mvp_api_shop_smoke_verified","shop":"%s","order_id":"%s"}\n' "$shop_slug" "$order_id"
}

run_shop_smoke \
  'green-grocery' \
  "$GREEN_GROCERY_ADMIN_TOKEN" \
  1234 \
  '411001' \
  '919999999901' \
  'Pune' \
  'Shop 12, Market Road, Pune' \
  '10:00 AM - 8:00 PM'

run_shop_smoke \
  'paper-trail' \
  "$PAPER_TRAIL_ADMIN_TOKEN" \
  2345 \
  '411004' \
  '919999999902' \
  'Pune' \
  'Lane 4, College Road, Pune' \
  '9:30 AM - 7:30 PM'

printf '{"event":"mvp_api_smoke_verified","shops":["green-grocery","paper-trail"]}\n'
