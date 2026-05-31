#!/usr/bin/env bash
set -euo pipefail

API_BASE_URL="${API_BASE_URL:-http://localhost:8080/api}"
SHOP_SLUG="${SHOP_SLUG:-green-grocery}"
CUSTOMER_TOKEN="${CUSTOMER_TOKEN:-dev:dev-customer?email=customer%40example.test&name=Dev+Customer&phone=%2B919876543210}"
ADMIN_TOKEN="${ADMIN_TOKEN:-dev:dev-shop-admin-grocery?email=grocery-admin%40example.test&name=Green+Grocery+Admin}"

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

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
request POST '/auth/verify-token' "$ADMIN_TOKEN" '{}' >/dev/null
echo "customer and admin dev login verified"

products_json="$(request GET "/shops/${SHOP_SLUG}/products?limit=1")"
product_id="$(jq -r '.data.products[0].id // empty' <<<"$products_json")"
if [[ "$product_id" == "" ]]; then
  echo "No seeded product found for ${SHOP_SLUG}" >&2
  exit 1
fi

categories_json="$(request GET '/admin/categories' "$ADMIN_TOKEN")"
category_id="$(jq -r '.data.categories[0].id // empty' <<<"$categories_json")"
if [[ "$category_id" == "" ]]; then
  echo "No admin category found for ${SHOP_SLUG}" >&2
  exit 1
fi

settings_json="$(request GET '/admin/settings' "$ADMIN_TOKEN")"
restore_settings_body="$(jq -c '{
  whatsapp_number: .data.whatsapp_number,
  city: .data.city,
  address: .data.address,
  pincode: .data.pincode,
  is_active: .data.is_active,
  settings: .data.settings
}' <<<"$settings_json")"
restore_settings() {
  request PUT '/admin/settings' "$ADMIN_TOKEN" "$restore_settings_body" >/dev/null || true
}
trap 'restore_settings; rm -rf "$tmpdir"' EXIT

updated_settings_body='{
  "whatsapp_number": "919999999901",
  "city": "Pune",
  "address": "Shop 12, Market Road",
  "pincode": "411001",
  "is_active": true,
  "settings": {
    "pickup_enabled": true,
    "delivery_enabled": true,
    "delivery_charge": 1234,
    "free_delivery_above": 99999999,
    "serviceable_pincodes": ["411001"],
    "pickup_hours": "10:00 AM - 8:00 PM",
    "store_address": "Shop 12, Market Road, Pune"
  }
}'
request PUT '/admin/settings' "$ADMIN_TOKEN" "$updated_settings_body" >/dev/null

request POST "/shops/${SHOP_SLUG}/cart" "$CUSTOMER_TOKEN" \
  "{\"product_id\":\"${product_id}\",\"quantity\":1}" >/dev/null

order_body='{
  "delivery_method": "delivery",
  "payment_method": "cod",
  "shipping_address": {
    "name": "Dev Customer",
    "phone": "+919876543210",
    "address_line1": "Test House",
    "city": "Pune",
    "state": "MH",
    "pincode": "411001"
  },
  "notes": "local smoke test"
}'
order_json="$(request POST "/shops/${SHOP_SLUG}/orders" "$CUSTOMER_TOKEN" "$order_body")"
order_id="$(jq -r '.data.id' <<<"$order_json")"
subtotal="$(jq -r '.data.subtotal' <<<"$order_json")"
delivery_charge="$(jq -r '.data.delivery_charge' <<<"$order_json")"
total="$(jq -r '.data.total' <<<"$order_json")"
expected_total=$((subtotal + 1234))

if [[ "$delivery_charge" != "1234" || "$total" != "$expected_total" ]]; then
  echo "Settings-driven checkout total mismatch: subtotal=${subtotal} delivery=${delivery_charge} total=${total}" >&2
  exit 1
fi
echo "logged-in checkout and settings-driven totals verified for order ${order_id}"

request PUT "/admin/orders/${order_id}/status" "$ADMIN_TOKEN" '{"status":"confirmed"}' >/dev/null
customer_order_json="$(request GET "/orders/${order_id}" "$CUSTOMER_TOKEN")"
customer_status="$(jq -r '.data.status' <<<"$customer_order_json")"
if [[ "$customer_status" != "confirmed" ]]; then
  echo "Customer order status mismatch after admin update: ${customer_status}" >&2
  exit 1
fi
echo "admin order update and customer status visibility verified"

product_slug="smoke-product-$(date -u +%Y%m%d%H%M%S)"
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
  sku: "SMOKE-001",
  is_active: true,
  hide_when_out_of_stock: false,
  attributes: {smoke: true}
}')"
created_product_json="$(request POST '/admin/products' "$ADMIN_TOKEN" "$create_product_body")"
created_product_id="$(jq -r '.data.id' <<<"$created_product_json")"

update_product_body="$(jq -nc --arg category_id "$category_id" --arg slug "$product_slug" '{
  category_id: $category_id,
  name: "Smoke Test Product Updated",
  slug: $slug,
  description: "Updated by local smoke test",
  price: 13000,
  compare_price: 15000,
  images: ["https://res.cloudinary.com/demo/image/upload/smoke-updated.png"],
  stock: 4,
  low_stock_threshold: 1,
  sku: "SMOKE-002",
  is_active: true,
  hide_when_out_of_stock: false,
  attributes: {smoke: "updated"}
}')"
request PUT "/admin/products/${created_product_id}" "$ADMIN_TOKEN" "$update_product_body" >/dev/null
updated_product_json="$(request GET "/admin/products/${created_product_id}" "$ADMIN_TOKEN")"
updated_name="$(jq -r '.data.name' <<<"$updated_product_json")"
if [[ "$updated_name" != "Smoke Test Product Updated" ]]; then
  echo "Admin product update did not persist" >&2
  exit 1
fi
request DELETE "/admin/products/${created_product_id}" "$ADMIN_TOKEN" >/dev/null
deleted_product_json="$(request GET "/admin/products/${created_product_id}" "$ADMIN_TOKEN")"
deleted_active="$(jq -r '.data.is_active' <<<"$deleted_product_json")"
if [[ "$deleted_active" != "false" ]]; then
  echo "Admin product delete did not deactivate product" >&2
  exit 1
fi
echo "admin product CRUD verified"

printf '{"event":"mvp_api_smoke_verified","shop":"%s","order_id":"%s"}\n' "$SHOP_SLUG" "$order_id"
