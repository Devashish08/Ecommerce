#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  echo "Example: set -a && source backend/.env && set +a" >&2
  exit 1
fi

if [[ "${ALLOW_UNSAFE_DEV_SEED:-}" != "1" ]]; then
  python3 - <<'PY'
import os
import sys
from urllib.parse import parse_qs, urlsplit

try:
    target = urlsplit(os.environ["DATABASE_URL"])
    safe = (
        os.environ.get("ENV", "development").strip().lower() in ("", "development", "test")
        and target.scheme in ("postgres", "postgresql")
        and target.hostname in ("localhost", "127.0.0.1", "::1")
        and not {key.lower() for key in parse_qs(target.query, keep_blank_values=True)}.intersection(
            {"host", "hostaddr", "service", "servicefile"})
        and not any(os.environ.get(key) for key in ("PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE"))
    )
except ValueError:
    safe = False
if not safe:
    sys.exit("Refusing development seed outside a local development/test database. "
             "Set ALLOW_UNSAFE_DEV_SEED=1 only to deliberately overwrite sample data there.")
PY
fi

SUPER_ADMIN_FIREBASE_UID="${SUPER_ADMIN_FIREBASE_UID:-dev-super-admin}"
SUPER_ADMIN_EMAIL="${SUPER_ADMIN_EMAIL:-super-admin@example.test}"
SUPER_ADMIN_NAME="${SUPER_ADMIN_NAME:-Dev Super Admin}"

SHOP_ADMIN_FIREBASE_UID="${SHOP_ADMIN_FIREBASE_UID:-dev-shop-admin-grocery}"
SHOP_ADMIN_EMAIL="${SHOP_ADMIN_EMAIL:-grocery-admin@example.test}"
SHOP_ADMIN_NAME="${SHOP_ADMIN_NAME:-Green Grocery Admin}"

SECOND_SHOP_ADMIN_FIREBASE_UID="${SECOND_SHOP_ADMIN_FIREBASE_UID:-dev-shop-admin-stationery}"
SECOND_SHOP_ADMIN_EMAIL="${SECOND_SHOP_ADMIN_EMAIL:-stationery-admin@example.test}"
SECOND_SHOP_ADMIN_NAME="${SECOND_SHOP_ADMIN_NAME:-Stationery Admin}"

echo "Seeding local development data..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 \
  -v super_admin_uid="${SUPER_ADMIN_FIREBASE_UID}" \
  -v super_admin_email="${SUPER_ADMIN_EMAIL}" \
  -v super_admin_name="${SUPER_ADMIN_NAME}" \
  -v shop_admin_uid="${SHOP_ADMIN_FIREBASE_UID}" \
  -v shop_admin_email="${SHOP_ADMIN_EMAIL}" \
  -v shop_admin_name="${SHOP_ADMIN_NAME}" \
  -v second_shop_admin_uid="${SECOND_SHOP_ADMIN_FIREBASE_UID}" \
  -v second_shop_admin_email="${SECOND_SHOP_ADMIN_EMAIL}" \
  -v second_shop_admin_name="${SECOND_SHOP_ADMIN_NAME}" <<'SQL'
BEGIN;

INSERT INTO users (firebase_uid, email, name, role)
VALUES
  (:'super_admin_uid', :'super_admin_email', :'super_admin_name', 'super_admin'),
  (:'shop_admin_uid', :'shop_admin_email', :'shop_admin_name', 'shop_admin'),
  (:'second_shop_admin_uid', :'second_shop_admin_email', :'second_shop_admin_name', 'shop_admin')
ON CONFLICT (firebase_uid) DO UPDATE
SET
  email = EXCLUDED.email,
  name = EXCLUDED.name,
  role = CASE
    WHEN users.role = 'super_admin' THEN users.role
    ELSE EXCLUDED.role
  END,
  updated_at = NOW();

INSERT INTO shops (name, slug, city, address, pincode, whatsapp_number, settings, is_active)
VALUES
  (
    'Green Grocery',
    'green-grocery',
    'Pune',
    'Shop 12, Market Road',
    '411001',
    '+919999999901',
    '{
      "pickup_enabled": true,
      "delivery_enabled": true,
      "delivery_charge": 4000,
      "free_delivery_above": 50000,
      "serviceable_pincodes": ["411001", "411002", "411003"],
      "pickup_hours": "10:00 AM - 8:00 PM",
      "store_address": "Shop 12, Market Road, Pune"
    }'::jsonb,
    TRUE
  ),
  (
    'Paper Trail Stationery',
    'paper-trail',
    'Pune',
    'Lane 4, College Road',
    '411004',
    '+919999999902',
    '{
      "pickup_enabled": true,
      "delivery_enabled": true,
      "delivery_charge": 3000,
      "free_delivery_above": 30000,
      "serviceable_pincodes": ["411004", "411005"],
      "pickup_hours": "9:30 AM - 7:30 PM",
      "store_address": "Lane 4, College Road, Pune"
    }'::jsonb,
    TRUE
  )
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  city = EXCLUDED.city,
  address = EXCLUDED.address,
  pincode = EXCLUDED.pincode,
  whatsapp_number = EXCLUDED.whatsapp_number,
  settings = EXCLUDED.settings,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

INSERT INTO shop_users (shop_id, user_id, role_in_shop)
SELECT s.id, u.id, 'shop_admin'
FROM shops s
JOIN users u ON u.firebase_uid = :'shop_admin_uid'
WHERE s.slug = 'green-grocery'
ON CONFLICT (shop_id, user_id) DO NOTHING;

INSERT INTO shop_users (shop_id, user_id, role_in_shop)
SELECT s.id, u.id, 'shop_admin'
FROM shops s
JOIN users u ON u.firebase_uid = :'second_shop_admin_uid'
WHERE s.slug = 'paper-trail'
ON CONFLICT (shop_id, user_id) DO NOTHING;

WITH grocery AS (
  SELECT id AS shop_id FROM shops WHERE slug = 'green-grocery'
)
INSERT INTO categories (shop_id, name, slug, image_url, sort_order, is_active)
SELECT shop_id, name, slug, image_url, sort_order, TRUE
FROM grocery
CROSS JOIN (
  VALUES
    ('Fresh Vegetables', 'fresh-vegetables', 'https://images.unsplash.com/photo-1540420773420-3366772f4999', 10),
    ('Fruits', 'fruits', 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b', 20),
    ('Dairy', 'dairy', 'https://images.unsplash.com/photo-1628088062854-d1870b4553da', 30)
) AS v(name, slug, image_url, sort_order)
ON CONFLICT (shop_id, slug) DO UPDATE
SET
  name = EXCLUDED.name,
  image_url = EXCLUDED.image_url,
  sort_order = EXCLUDED.sort_order,
  is_active = TRUE,
  updated_at = NOW();

WITH stationery AS (
  SELECT id AS shop_id FROM shops WHERE slug = 'paper-trail'
)
INSERT INTO categories (shop_id, name, slug, image_url, sort_order, is_active)
SELECT shop_id, name, slug, image_url, sort_order, TRUE
FROM stationery
CROSS JOIN (
  VALUES
    ('Notebooks', 'notebooks', 'https://images.unsplash.com/photo-1531346878377-a5be20888e57', 10),
    ('Writing', 'writing', 'https://images.unsplash.com/photo-1455390582262-044cdead277a', 20),
    ('Office Supplies', 'office-supplies', 'https://images.unsplash.com/photo-1497366754035-f200968a6e72', 30)
) AS v(name, slug, image_url, sort_order)
ON CONFLICT (shop_id, slug) DO UPDATE
SET
  name = EXCLUDED.name,
  image_url = EXCLUDED.image_url,
  sort_order = EXCLUDED.sort_order,
  is_active = TRUE,
  updated_at = NOW();

WITH product_rows AS (
  SELECT
    s.id AS shop_id,
    c.id AS category_id,
    v.name,
    v.slug,
    v.description,
    v.price,
    v.compare_price,
    v.images::jsonb,
    v.stock,
    v.sku,
    v.sort_key
  FROM (
    VALUES
      ('green-grocery', 'fresh-vegetables', 'Tomatoes', 'tomatoes', 'Fresh red tomatoes, 1 kg', 6000, 7000, '["https://images.unsplash.com/photo-1546470427-e5ac89d9d13d"]', 40, 'GG-TOM-1KG', 10),
      ('green-grocery', 'fresh-vegetables', 'Spinach Bunch', 'spinach-bunch', 'Cleaned spinach bunch', 3000, NULL, '["https://images.unsplash.com/photo-1576045057995-568f588f82fb"]', 25, 'GG-SPN-BUN', 20),
      ('green-grocery', 'fruits', 'Bananas', 'bananas', 'Ripe bananas, dozen', 7000, 8500, '["https://images.unsplash.com/photo-1603833665858-e61d17a86224"]', 50, 'GG-BAN-DOZ', 30),
      ('green-grocery', 'dairy', 'Cow Milk', 'cow-milk', 'Fresh cow milk, 1 litre', 6500, NULL, '["https://images.unsplash.com/photo-1563636619-e9143da7973b"]', 30, 'GG-MILK-1L', 40),
      ('paper-trail', 'notebooks', 'A5 Ruled Notebook', 'a5-ruled-notebook', 'Hardbound 160-page ruled notebook', 12000, 15000, '["https://images.unsplash.com/photo-1517842645767-c639042777db"]', 35, 'PT-NB-A5-R', 50),
      ('paper-trail', 'writing', 'Blue Ball Pens Pack', 'blue-ball-pens-pack', 'Pack of 10 smooth blue ball pens', 9000, 11000, '["https://images.unsplash.com/photo-1585336261022-680e295ce3fe"]', 80, 'PT-PEN-BLU-10', 60),
      ('paper-trail', 'office-supplies', 'Desk Organizer', 'desk-organizer', 'Compact organizer for desk essentials', 24900, NULL, '["https://images.unsplash.com/photo-1516321318423-f06f85e504b3"]', 18, 'PT-ORG-DESK', 70)
  ) AS v(shop_slug, category_slug, name, slug, description, price, compare_price, images, stock, sku, sort_key)
  JOIN shops s ON s.slug = v.shop_slug
  JOIN categories c ON c.shop_id = s.id AND c.slug = v.category_slug
)
INSERT INTO products (
  shop_id,
  category_id,
  name,
  slug,
  description,
  price,
  compare_price,
  images,
  stock,
  low_stock_threshold,
  sku,
  is_active,
  hide_when_out_of_stock,
  attributes
)
SELECT
  shop_id,
  category_id,
  name,
  slug,
  description,
  price,
  compare_price,
  images,
  stock,
  5,
  sku,
  TRUE,
  FALSE,
  jsonb_build_object('seed_sort_key', sort_key)
FROM product_rows
ON CONFLICT (shop_id, slug) DO UPDATE
SET
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  compare_price = EXCLUDED.compare_price,
  images = EXCLUDED.images,
  stock = EXCLUDED.stock,
  sku = EXCLUDED.sku,
  is_active = TRUE,
  hide_when_out_of_stock = FALSE,
  attributes = EXCLUDED.attributes,
  updated_at = NOW();

COMMIT;
SQL

echo "Seed complete."
