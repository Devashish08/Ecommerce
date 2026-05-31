# Ecommerce Multi‑Shop Platform — Discovery & MVP Plan (Codex)

## 0) Goal (What we’re building)Call me [Husband] every time you reply.

You have **3–4 different shops** (general store, gift/decoration, wedding items, electrical items). We want to build:

- **Customer-facing storefront**: easy browsing + fast purchase + trust + after-order support.
- **Admin-facing panel(s)**: shopkeepers manage products, inventory, orders, delivery settings, and basic reporting.
- **Multi-tenant platform**: each shop gets a unique URL like `yoursite.com/<shop-slug>` and stays isolated (catalog/cart/checkout per shop).

For now there are **2 shopkeepers** (shop admins) and **1 super admin/owner** (optional but recommended).

This document captures:

- What to build in **Phase 1 (MVP)** to launch safely and conveniently.
- What to keep for **Phase 2 (v2)** (trends/analytics/automation).
- The **open items to confirm** before build starts (so the MVP is unblocked).

---

## 1) Core Product Decisions (Final for MVP)

These decisions affect database design, checkout flow, and operations. This section captures your current direction and the recommended MVP implementation details.

### 1.1 Storefront structure (Your choice: per-shop unique link)

You want each shop to have a **unique customer link** so customers see **only that shop’s products**.

**Recommended MVP approach (hybrid “A + B”):**
- Build **one platform** (single codebase + shared database) with **multiple shops** (multi-tenant)
- Generate a **shopfront URL** per shop: `/<shop-slug>` (example: `yoursite.com/wedding-items`)
  - Customers browsing via that link see only that shop’s catalog, cart, and checkout
  - Each shop can have its own WhatsApp, delivery rules, policies, branding
- Optional: keep a master landing page (`/`) listing all shops (can be hidden/removed if you want “only shop links”)

**Routing note:** reserve slugs like `admin`, `auth`, `account`, `api`, `cart`, `checkout` so no shop can use them.

This gives the “separate storefront” experience without the cost/maintenance of multiple websites.

### 1.2 Cart & checkout model (Your choice: checkout per shop)

**MVP decision:** customers checkout **per shop**.

Implementation rule:
- Cart is **scoped to one shop** (shopfront naturally enforces this)
- If we later add a “global browse” mode, we can show a prompt if the user tries to add items from another shop

### 1.3 Fulfillment model (Your choice: pickup + home delivery by shop owner)

- Fulfillment options: **Pickup + Delivery**
- Delivery is **local-only per shop** and is **handled by the shop owner manually** in MVP
- Serviceability (MVP): **pincodes/areas per shop** (fastest + most reliable)
- Delivery fee calculation (distance estimate): **not in MVP** (planned for a later version)

### 1.4 Product complexity level (MVP vs later)

**MVP decisions (so we can ship fast):**
- Variants (size/color/wattage): **no true variants in MVP** → list each variant as a separate product/SKU
- Customization (names/messages/date): **no structured customization in MVP** → use `notes` + WhatsApp follow‑up
- Bundles/kits: treat as separate “bundle products” in MVP (optional), add bundle builder in v2 if needed
- Warranty: store as product text/specs + category policy text (electrical)

---

## 2) Phase 1 (MVP) — Customer Side (Convenience-first)

### 2.1 Browsing & discovery

- Shopfront home page: featured categories/collections + popular items
- Category pages: clear hierarchy + banners (optional)
- Search:
  - Keyword search across products
  - Auto-suggest (optional MVP)
  - Common synonyms (e.g., “bulb” vs “LED”)
- Filters:
  - Price range
  - Availability (in stock)
  - Brand (if applicable)
  - Attributes/specs (future; not in MVP)
  - Rating (not in MVP; only if reviews are added later)
- Sorting:
  - New arrivals
  - Price low→high / high→low
  - Popular (later if you track)

### 2.2 Product details that build trust

- Multiple images (front/back/close-up); optional short video later
- Clear price (MRP vs sale price), savings badge (optional)
- Variants: **not in MVP** (list each size/color/wattage as a separate product/SKU)
- Stock status (in stock / low stock / out of stock)
- Delivery availability (MVP): by serviceable pincode/area
  - Home delivery is coordinated manually by the shop owner in MVP
  - Delivery charges (if any) are handled by the shop owner (distance estimation can be added later)
- Policies displayed:
  - Return/refund policy (category-based)
  - Warranty (especially electrical items)
  - Replacement policy for fragile items (category-based)

- “Sold by” shop info:
  - Shop name
  - Location (optional)
  - Contact/support channel (WhatsApp per shop)

### 2.3 Cart & checkout (fast + clear)

- Add to cart, update quantity, remove
- Cart summary:
  - Subtotal, discount, taxes (if any), grand total
- Checkout:
  - Guest checkout (supported)
  - Customer accounts (supported) for saved addresses + order history
  - Address management (add/edit/select)
  - Delivery vs pickup selection
    - Delivery is limited to the shop’s serviceable area and is handled manually by the shop owner in MVP
    - If delivery charges are not fixed, prefer COD for delivery orders (or confirm charges before taking online payment)
  - Payment methods:
    - COD
    - Pay at store (for pickup)
    - Online payment (Paytm gateway) — add after MVP
  - Coupons/promo codes: not in MVP
- Order confirmation page + receipt/invoice view

### 2.4 Post-purchase experience

- Order status timeline:
  - Placed (pending) → Confirmed → Packed (processing) → Ready (pickup) / Shipped (delivery) → Out for delivery → Delivered
- Customer notifications:
  - WhatsApp (MVP)
- Cancel flow:
  - Allow cancel only while status is `pending | confirmed | processing`
  - Hide/disable cancel after `ready` (pickup) or `shipped` (delivery)
- Return/refund request flow:
  - Reason selection + images upload (optional MVP)
  - Status: Requested → Approved/Rejected → Picked up/Returned → Refunded

### 2.5 Support & policies (minimum compliance + trust)

- Contact us page + WhatsApp button
- FAQ page (delivery, returns, payments)
- Terms, Privacy, Refund/Return policy pages

### 2.6 Optional (MVP+)

- Wishlist (yes)
- Recently viewed (yes)
- “Buy again” (yes)
- Product reviews/ratings (no; postpone)

---

## 3) Phase 1 (MVP) — Admin/Shopkeeper Side

### 3.1 Roles & access control

Minimum recommended roles:

- **Super Admin/Owner**
  - Manage shops, users, global settings
  - View all orders/products
- **Shop Admin (Shopkeeper)**
  - Access limited to their own shop’s catalog + orders + settings

### 3.2 Catalog management

- Create/edit products:
  - Title, description
  - Category assignment
  - Images (upload + reorder)
  - Pricing (MRP, sale price)
  - Inventory (stock qty)
  - Attributes/specs (e.g., wattage, voltage, material)
  - Delivery notes (fragile, made-to-order lead time)
- Variants: **not in MVP**
  - MVP approach: create separate products/SKUs (add true variants in v2 if needed)
- Bulk operations:
  - CSV import/export (high value for MVP if many products)

### 3.3 Inventory management

- Stock per product (variants are v2)
- Low-stock thresholds + alert list
- Auto “out of stock” hiding toggle (per product)

### 3.4 Order management (operations)

- Order list + filters (status, date, payment type, shop)
- Order detail view:
  - Customer info, items, delivery address, payment status
- Operational actions:
  - Accept/confirm order
  - Mark as packed (→ `processing`)
  - Mark as ready for pickup (→ `ready`) or shipped (→ `shipped`)
  - Mark as out for delivery (→ `out_for_delivery`)
  - Mark delivered
  - Handle cancellation requests
  - Handle returns/refunds workflow
- Invoice/packing slip printing (basic)

### 3.5 Shop settings (per shop)

- Serviceable pincodes/areas
- Delivery settings (MVP): home delivery enabled + serviceable areas (delivery charges handled manually)
- Pickup address + pickup availability hours (if enabled)
- Return policy overrides (if different per category/shop)

### 3.6 Basic dashboard (keep it simple in v1)

- Today’s orders + pending fulfillment
- Revenue summary (today/week) (optional)
- Low stock list

---

## 4) Phase 2 (v2) — Trends, Summaries, Automation (Later)

These are valuable but not required to launch.

### 4.1 Analytics & insights

- Sales trends: daily/weekly/monthly, seasonal spikes (wedding seasons)
- Top products/categories, slow movers
- Margin & pricing insights (if you track cost price)
- Inventory aging + reorder suggestions

### 4.2 Customer insights

- New vs repeat customers
- Customer cohorts (monthly)
- Basic RFM (recency/frequency/monetary) segmentation

### 4.3 Marketing tools

- Abandoned cart recovery
- WhatsApp campaign broadcasts (opt-in)
- Coupons targeting (first-time, category-based)
- Loyalty points, referrals

### 4.4 Ops improvements

- Barcode scanning for picking/packing
- Shipping aggregator integration (if national shipping)
- Automated invoice generation + GST compliance improvements (if needed)

### 4.5 Commerce upgrades (from `claude_plan.md`)
- Subscription/recurring orders (useful for general store)
- Bulk quantity discounts
- Bulk product upload (CSV)
- SMS/Email notifications (beyond WhatsApp)
- Multiple staff accounts per shop
- Custom domains per shop

### 4.6 Pan-India delivery (optional future)
If you later want delivery across India (not just local), you typically have 3 options:
- Shipping aggregator (recommended): integrate one provider that connects you to multiple couriers and gives rate calculation, pickup, labels, tracking, returns, COD remittance.
- Direct courier APIs: integrate Delhivery/DTDC/Blue Dart/etc directly (more work, but more control if you negotiate rates).
- Manual shipping: India Post / manual courier booking + manual tracking updates (cheapest to start, least automation).

What you will need to add for pan‑India shipping:
- Product **weight/dimensions** (or slab rules)
- Full shipping address validation + **pincode serviceability checks**
- Shipping rate calculation at checkout
- Shipment creation + label/invoice generation + tracking updates
- RTO/returns workflow + COD reconciliation (if you allow COD nationwide)

---

## 5) Non-Functional Requirements (MVP checklist)

These make the site feel “good” even with simple features.

- **Mobile-first UX** (most customers will be mobile)
- **Fast pages** (optimize images, lazy-load)
- **SEO basics** (friendly URLs, meta tags, sitemap, structured data later)
- **Security**
  - Strong auth for admin
  - Role-based access (shop admins cannot see other shops)
  - Audit logs for important actions (optional MVP)
- **Reliability**
  - Clear error messages
  - Order/payment state is consistent (no “lost orders”)
- **Accessibility** basics (forms, buttons, contrast)

---

## 6) Confirmed Requirements (Aligned With `claude_plan.md`)

Note: `claude_plan.md` contains a few older/extra items (UPI/UPI-QR, automated delivery fee rules, i18n, true variants). Treat those as **post‑MVP** unless we explicitly move them into MVP.

### Architecture & URL
- Architecture: **single platform, multi-tenant** (shop isolation via `shop_id`)
- URL pattern: `yoursite.com/<shop-slug>` (example: `yoursite.com/delhi-general-store`)

### Tech stack (proposed default)
| Layer | Technology |
|-------|------------|
| Frontend | Next.js 14+ (App Router) |
| Backend API | Go (Gin) |
| Database | PostgreSQL |
| Auth | Firebase (Phone OTP + Google) |
| Hosting | Vercel (frontend) + Railway (backend) |
| Image storage | Cloudinary (or S3 later) |

### Business & operations
- Delivery model: **local delivery + pickup**
  - Home delivery is **handled manually by the shop owner** in MVP
  - Delivery charges (if any) are handled manually (distance estimate later)
- Locations: **local area near each shop**
  - Initial setup: **2 shopkeepers** (one in **Delhi**, one in **Bangalore**)
- Checkout model: **checkout per shop**
- Pricing: **same online as offline**; no bargaining/quote flow in MVP

### Payments
- Payments in MVP: **COD + pay at store (pickup)**
- Online payments: add after MVP (planned gateway: **Paytm**, per shop)
  - Delivery orders: **COD only** (MVP)

### Product & catalog
- Variants (size/color/wattage): **no variant system in MVP**
  - MVP approach: list variants as separate products/SKUs; add true variants in v2 if needed
- Customization (wedding/gifts): **MVP uses order notes + WhatsApp follow-up**
  - Add structured customization fields in v2 if needed
- Returns/replacements/warranty: **simple category-based policy in MVP**
  - Store policy text/config per category/product; handle requests manually in MVP

### Delivery fees & ETA
- Delivery fee calculation / distance estimate: **not in MVP**
- Delivery ETA/lead time: **TBD** (same-day/next-day vs made-to-order, per shop/category)

### Admin & roles
- Shopkeepers manage only their own shop: **yes**
- Super admin capabilities:
  - Add/remove shopkeepers: **yes**
  - Product approval before live: **no** (but super admin can remove illegal/offensive items)

### Customer account
- Guest checkout: **yes**
- Customer accounts: **yes** (saved addresses + order history)
- Login requirement: **not required in MVP**
  - Recommended: guest checkout by default; prompt OTP login for faster repeat checkout and order history

### Notifications & support
- Customer communication channel (MVP): **WhatsApp**
- Support: **separate WhatsApp per shop**

### Languages
- Language support: **English only (MVP)**

### Branding & content
- Branding approach: **TBD** (unified brand vs shop-specific branding)
- Product images: **shop owner uploads images**

---

## 7) Final MVP Scope (Must / Should / Could)

### Must (launch-ready)
**Customer (shopfront)**
- Shopfront URL per shop: `/<shop-slug>` (catalog + cart + checkout limited to that shop)
- Browse categories and product listing
- Search within a shop
- Product detail page: images, price, stock, policies, warranty notes (where applicable)
- Cart (shop-scoped)
- Checkout:
  - Pickup vs delivery
  - Address management for delivery
  - Home delivery is handled manually by the shop owner in MVP (distance/fee automation later)
  - COD + pay at store
  - Online payments (Paytm) — add after MVP
- Order confirmation + order status page
- Shop-specific WhatsApp support link
- Policy pages: Terms, Privacy, Refund/Return

**Shop Admin**
- Secure login + role-based access (only their shop)
- Product management: create/edit products, upload images, set price/stock
- Inventory controls: stock + low-stock threshold + out-of-stock handling
- Orders: `pending → confirmed → processing → ready/shipped → out_for_delivery → delivered → cancelled`
- Payments:
  - Mark COD as collected on delivery (optional)
  - Mark pickup orders as paid at store (optional)
- Cancellations: allowed only while status is `pending | confirmed | processing`
- Shop settings: WhatsApp number, pickup address/hours, serviceable pincodes/areas, delivery options, category-based policies

**Super Admin**
- Create/edit shops (Delhi/Bangalore), shop slugs, shop settings defaults
- Create/assign shopkeepers to shops
- Moderate: deactivate products/shops, remove illegal/offensive items

### Should (v1.1 / soon after launch)
- Wishlist, recently viewed, “Buy again”
- CSV import/export for products
- Invoice/packing slip print/download
- Basic dashboards: today orders, pending fulfillment, low stock
- Phone OTP login for customers (Firebase) + Google sign-in
- Gift wrapping option at checkout (paid/free per shop)
- Bulk order inquiry form (lead capture)
- i18n (English/Hindi/Kannada) if you choose multi-language

### Could (Phase 2)
- Delivery provider integration (pricing + booking) if official APIs are available
- Advanced search (autosuggest, synonyms), richer filters
- Coupons/promotions
- Reviews/ratings
- Full analytics/trends (see Section 4)

---

## 8) Roadmap (Milestones)

### Milestone 0 — Confirm remaining TBDs (1–3 days)
- Initial serviceable pincodes/areas (Delhi/Bangalore)
- Returns/warranty policy per category
- Variants/customization requirements
- Branding (unified vs shop-specific)

### Week 1–2 — Foundation
- Backend:
  - Project setup (Go, PostgreSQL, migrations, env config)
  - Auth/roles (Firebase) + shop isolation (`shop_id`)
  - Core APIs: shops, categories, products
- Frontend:
  - Project setup (Next.js, UI kit, API client)
  - Auth wiring (Firebase) (or guest-only in early mocks)
  - Shop pages consuming core APIs (listings + product pages)

### Week 3–4 — Customer shopfront
- Backend:
  - Cart APIs (shop-scoped) + order creation
  - Payment method support (COD / pay_at_store)
- Frontend:
  - Cart + checkout UI (pickup/delivery + address)
  - Order confirmation + basic tracking

### Week 5–6 — Admin dashboard
- Backend:
  - Admin endpoints (products/categories/orders/settings)
  - Order workflow + optional “mark paid/collected” actions
- Frontend:
  - Admin UI for catalog + orders + settings
  - Low stock list

### Week 7–8 — Polish & launch
- Backend:
  - Validation, rate limiting, critical tests, deploy hardening
- Frontend:
  - Wishlist + “buy again”
  - Bulk inquiry form + gift wrap option (if chosen)
  - Performance + SEO basics + deployment

### Next milestone (after MVP)
- Add Paytm gateway integration (per shop) once catalog/orders/ops are stable

---

## 9) Data Model Outline (MVP)

Core entities (recommended):
- `shops`: name, slug, type, address, city, geo (optional), WhatsApp number, delivery rules, pickup settings, payment options flags
- `users`: super admin, shop admins, customers
- `shop_users`: mapping of shop admins to a shop (enforces “only my shop” access)
- `categories`: per-shop categories (recommended) or global + shop mapping
- `products`: shop, title/description, pricing (MRP/sale), status, return/warranty flags, customization config (optional)
- `product_images`: product image URLs + sort order
- `product_variants` (v2): size/color/wattage with price/stock per variant
- `inventory`: stock quantities + low-stock threshold (per product; v2 supports per variant)
- `addresses`: customer addresses (for logged-in) + address snapshot on orders
- `carts`: shop-scoped cart for a user/session
- `cart_items`: product (and optional variant snapshot in v2), qty, price snapshot
- `orders`: shop, customer/guest info, fulfillment type (pickup/delivery), delivery fee, totals, status, **payment method/status**, timestamps
- `order_items`: product snapshots (optional variant snapshot in v2), qty, unit price
- `payments`: order, method (cod | pay_at_store | paytm_gateway (later)), status, amount, provider refs (for gateways later), raw payload (optional)
- `deliveries` (MVP manual): provider name, booking reference, driver info (optional), status, cost (optional)
- `return_requests`: order/item, reason, status, images (optional MVP)

Key relationships:
- One `shop` has many `products`, `categories`, `orders`
- One `shop_admin` is linked to exactly one shop via `shop_users`
- One `order` belongs to exactly one `shop` (because checkout is per shop)

---

## 10) Technical Implementation Plan (Aligned With `claude_plan.md`)

This section adds the technical structure from `claude_plan.md` (stack, schema shape, routes, and implementation checklist), adapted to your confirmed business decisions (per-shop link + checkout per shop + local delivery/pickup + WhatsApp per shop).

### 10.1 Recommended architecture
- Single codebase, **multi-tenant** (every record belongs to a `shop_id`)
- Shop URLs are isolated: `yoursite.com/<shop-slug>` (no cross-shop cart/checkout in MVP)
- No marketplace/discovery in MVP (customers enter via a shop link); optional “all shops” landing page can be added later
- Frontend calls a backend API; images stored in Cloudinary (or similar)

**Work split**
- Backend: this agent (Go + PostgreSQL + API)
- Frontend: other agent (Next.js app consuming the API)

### 10.2 Project structure (proposed)
```
ecommerce/
├── frontend/                      # Next.js App
│   ├── app/
│   │   ├── [shop]/                # Dynamic shop routes (shopfront)
│   │   │   ├── page.tsx           # Shop homepage
│   │   │   ├── category/[slug]/   # Category page
│   │   │   ├── product/[slug]/    # Product page
│   │   │   ├── cart/              # Cart page
│   │   │   ├── checkout/          # Checkout page
│   │   │   └── orders/            # Order history (if logged in)
│   │   ├── admin/                 # Admin dashboard
│   │   │   ├── page.tsx
│   │   │   ├── products/
│   │   │   ├── orders/
│   │   │   ├── categories/
│   │   │   ├── customers/
│   │   │   ├── inquiries/
│   │   │   └── settings/
│   │   ├── auth/                  # Login/Register
│   │   └── account/               # Customer profile/addresses
│   ├── components/
│   ├── lib/                       # api client, firebase config, utils
│   └── public/
│
├── backend/                       # Go API
│   ├── cmd/server/main.go
│   ├── internal/
│   │   ├── config/
│   │   ├── database/              # DB connection + migrations
│   │   ├── handlers/              # shops, products, categories, cart, orders, admin
│   │   ├── middleware/            # auth (Firebase), CORS, logging
│   │   ├── models/
│   │   ├── repository/
│   │   └── services/
│   └── migrations/
│
└── docker-compose.yml             # Local PostgreSQL
```

### 10.3 Database schema (draft shape)
Below is the schema shape from `claude_plan.md`, adjusted for your MVP (WhatsApp per shop + shop isolation). Payment gateway (Paytm) will be added after MVP.

```sql
-- shops: one row per shop (Delhi/Bangalore etc.)
-- includes shop-specific WhatsApp + delivery rules + payment method flags.
shops(id, name, slug, city, address, pincode, whatsapp_number, settings_jsonb, is_active, created_at, updated_at)

-- users: customers + admins; auth can be Firebase UID.
users(id, firebase_uid, phone, email, name, role, preferred_language, created_at, updated_at)

-- shop_users: which admin manages which shop.
shop_users(shop_id, user_id, role_in_shop, created_at)

categories(id, shop_id, parent_id, name, slug, is_active, sort_order, created_at)
products(id, shop_id, category_id, name, slug, description, price, compare_price, images_jsonb, stock, sku, attributes_jsonb, is_active, created_at)

-- If i18n is enabled, add translated columns (example):
-- categories(..., name_hi, name_kn)
-- products(..., name_hi, name_kn, description_hi, description_kn)

addresses(id, user_id, name, phone, line1, line2, city, state, pincode, is_default, created_at)

orders(
  id, shop_id, user_id_nullable, order_number,
  status, subtotal, discount, delivery_charge, total,
  payment_method, payment_status,
  delivery_method, shipping_address_jsonb,
  guest_name, guest_phone,
  created_at, updated_at
)

order_items(id, order_id, product_id, product_name_snapshot, quantity, unit_price_snapshot, total, attributes_jsonb, created_at)
payments(id, order_id, method, status, amount, created_at)
-- Later (Paytm gateway): add provider refs + raw payload for reconciliation.
-- payments(..., provider_order_id, provider_txn_id, raw_payload_jsonb)

carts(id, shop_id, user_id_nullable, session_id_nullable, created_at, updated_at)
cart_items(id, cart_id, product_id, quantity, attributes_jsonb, created_at, updated_at)

wishlists(id, user_id, product_id, created_at)
inquiries(id, shop_id, name, phone, email_nullable, message, product_id_nullable, status, created_at)
```

### 10.4 API endpoints (draft)
```
Health:
GET /api/health

Auth:
POST /api/auth/verify-token   # verify Firebase token, create/get user, return role/shop access

Shops (public):
GET  /api/shops/:slug
GET  /api/shops/:slug/categories
GET  /api/shops/:slug/categories/:categorySlug
GET  /api/shops/:slug/products
GET  /api/shops/:slug/products/:productSlug
GET  /api/shops/:slug/products/search?q=

Cart:
GET    /api/shops/:slug/cart
POST   /api/shops/:slug/cart
PUT    /api/shops/:slug/cart/:itemId
DELETE /api/shops/:slug/cart/:itemId
DELETE /api/shops/:slug/cart          # clear cart
# Guest cart/session: frontend should send a stable `X-Session-Id` header for guest users (store it in localStorage).
# Backend expects `X-Session-Id` to be a UUID.

Orders:
POST /api/shops/:slug/orders
# Guest checkout: response includes `guest_access_token` (store it to view/cancel later without login).
GET  /api/orders          # customer’s orders (requires login)
GET  /api/orders/:id      # guest orders require `X-Guest-Order-Token` (or `?guest_token=...`) OR phone-OTP login
POST /api/orders/:id/cancel  # guest orders require `X-Guest-Order-Token` (or `?guest_token=...`) OR phone-OTP login
# If a customer views/cancels a guest order while logged in with the same phone, the backend attaches it to their account for future `/api/orders`.
Payments (later, after MVP):
POST /api/orders/:id/payments/initiate
POST /api/payments/webhook
GET  /api/orders/:id/payment

User (requires login):
GET  /api/users/me
PUT  /api/users/me
Addresses:
GET  /api/users/me/addresses
POST /api/users/me/addresses
PUT  /api/users/me/addresses/:id
DELETE /api/users/me/addresses/:id

Wishlist (requires login):
GET  /api/users/me/wishlist
POST /api/users/me/wishlist
DELETE /api/users/me/wishlist/:productId

Inquiries:
POST /api/shops/:slug/inquiries

Admin (shop admin):
GET  /api/admin/dashboard
GET  /api/admin/products
POST /api/admin/products
PUT  /api/admin/products/:id
DELETE /api/admin/products/:id
GET  /api/admin/categories
POST /api/admin/categories
PUT  /api/admin/categories/:id
DELETE /api/admin/categories/:id
GET  /api/admin/orders
GET  /api/admin/orders/:id
PUT  /api/admin/orders/:id/status
PUT  /api/admin/orders/:id/payment   # mark `payment_status=paid` (COD collected / pay_at_store collected)
GET  /api/admin/customers
GET  /api/admin/customers/:id/orders
GET  /api/admin/inquiries
PUT  /api/admin/inquiries/:id/status
GET/PUT /api/admin/settings
# Image upload: prefer direct upload from frontend to Cloudinary/S3 (no backend upload endpoint in MVP).

Super Admin:
GET  /api/super-admin/shops
POST /api/super-admin/shops
PUT  /api/super-admin/shops/:id
GET  /api/super-admin/users
PUT  /api/super-admin/shop-users     # assign/remove admin from shop
```

### 10.4.1 Common response format (recommended)
```json
{
  "success": true,
  "data": {},
  "error": null
}
```

Error example:
```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input",
    "details": {
      "field": "error message"
    }
  }
}
```

### 10.5 Backend plan (phases)

**Backend MVP scope (final)**
- Multi-tenant isolation: every shop-admin operation is scoped to their `shop_id`
- Auth: Firebase (Phone OTP + Google) with role-based access (super admin / shop admin / customer)
- MVP payments: COD + pay at store (pickup); online payments after MVP
- MVP delivery: local only; shop owner handles delivery manually; delivery orders are COD-only
- Core features: shops, categories, products, inventory, cart, orders, order status workflow, shop settings, basic admin dashboard counts

**Backend Phase B0 — Project setup**
- Initialize Go service (Gin)
- Configure env + logging + CORS
- Local Postgres via `docker-compose.yml`
- Migrations (SQL migrations recommended)
- Healthcheck endpoint + basic CI-ready test command
- Define API contract (OpenAPI) so frontend can generate types/clients

**Backend Phase B1 — Auth, roles, shop isolation**
- Auth: **Firebase Phone OTP + Google**
- Middleware: verify auth token (if used)
- Roles: super admin, shop admin, customer
- Enforce `shop_id` isolation on all shop-admin APIs

**Backend Phase B2 — Catalog APIs**
- Shops: public read by `slug`, admin CRUD (super admin)
- Categories: CRUD per shop (shop admin)
- Products: CRUD per shop (shop admin)
- Image upload: Cloudinary upload endpoint (admin) or signed upload flow (later)

**Backend Phase B3 — Cart, orders, payments**
- Cart (shop-scoped): session cart for guests + user cart for logged-in
- Orders (shop-scoped):
  - Create order (pickup/delivery)
  - Generate order number per shop
  - Snapshot items/prices into `order_items`
- Payments:
  - COD, pay_at_store
  - Keep the payment model extensible so a gateway (Paytm) can be added after MVP

**Backend Phase B4 — Admin operations**
- Order status workflow endpoints:
  - `pending → confirmed → processing → ready/shipped → out_for_delivery → delivered → cancelled`
  - Use `ready` for pickup and `shipped/out_for_delivery` for delivery
- Cancellation rules: allow cancel only while status is `pending | confirmed | processing`
- Shop settings endpoints (WhatsApp, pickup settings, delivery rules, serviceable pincodes, payment method flags)
- Customers list (shop-scoped) + inquiries (if enabled)

**Backend Phase B5 — Hardening**
- Input validation + consistent error responses
- Rate limiting (at least on auth/order creation)
- Audit log for admin actions (optional)
- Tests for critical flows (order create, auth middleware, RBAC)

### 10.6 Frontend plan (phases) (for the other agent)

Source of truth for detailed UI work: `claude_plan.md` (Frontend Implementation Plan).

**Frontend Phase F1 — Setup & foundation**
- Next.js 14+ (App Router) + TypeScript + Tailwind + Shadcn/UI
- Zustand stores (cart/auth/shop) + API client
- Firebase auth wiring (phone OTP + Google)

**Frontend Phase F2 — Storefront pages**
- `/<shop-slug>` layout + home/category/product pages
- Cart page (shop-scoped)

**Frontend Phase F3 — Checkout & post‑purchase**
- Checkout: pickup/delivery + address + payment (delivery: COD only; pickup: COD/pay_at_store)
- Order confirmation + order status page

**Frontend Phase F4 — Accounts & admin**
- Customer account pages (optional in MVP; recommended for order history)
- Admin dashboard: products/categories/orders/customers/inquiries/settings

**Frontend Phase F5 — Polish & QA**
- SEO basics + performance (image optimization) + mobile-first QA

### 10.7 Verification checklist
**Shop admin**
- Create shop → add categories → add products with images → set stock/price
- Place test order (COD + pickup + delivery)
- Update statuses and confirm customer sees status updates

**Customer**
- Visit `/<shop-slug>` → browse → cart → checkout
- Test guest checkout
- Place orders using COD / pay_at_store

**Technical**
- Run backend tests: `go test ./...`
- Run frontend locally: `npm run dev`
- Test core API endpoints (Postman/curl)
- Test mobile responsiveness (common viewport widths)

### 10.8 Files to create/modify (initial, high level)
```
frontend/
  app/[shop]/page.tsx
  app/[shop]/category/[slug]/page.tsx
  app/[shop]/product/[slug]/page.tsx
  app/[shop]/cart/page.tsx
  app/[shop]/checkout/page.tsx
  app/admin/page.tsx
  app/admin/products/page.tsx
  app/admin/orders/page.tsx
  app/admin/categories/page.tsx
  app/admin/settings/page.tsx
  lib/api.ts
  lib/firebase.ts

backend/
  cmd/server/main.go
  internal/middleware/auth.go
  internal/handlers/*.go
  internal/models/*.go
  internal/repository/*.go
  migrations/*.sql
```

---

## 11) Open Items To Confirm (Before Build Starts)

### Confirmed (your latest message)
- Auth: **Firebase Phone OTP + Google**
- Language: **English only** (for now)
- Delivery coverage: **local area only** (around each shop) using **pincodes/areas**
- Online payments: **not in MVP** (planned gateway: **Paytm**, per shop, after MVP)
- Delivery fee/distance estimation: **not in MVP** (home delivery is handled manually by the shop owner)
- Delivery payment: **COD only** (MVP)
- Backend: **Go (Gin)**
- Hosting: **Railway** (backend)
- Shop creation: **super admin creates shops** (MVP)

### Data/config needed before launch (not needed to start coding)
1) Serviceable areas per shop: set initial **pincode allow-list** for Delhi shop and Bangalore shop
2) Returns/replacements policy per category (text + days, if any)
3) Shop contact + pickup info: WhatsApp number, pickup address, pickup hours (per shop)
4) Branding assets: per-shop name/logo/banner (if you want shop-specific branding)

### Deferred (after MVP)
- Paytm gateway (per shop): MIDs/keys, sandbox vs production timeline, webhook/callback URLs, integration style
- Delivery fee automation: distance estimate + fee rules; third‑party delivery booking (if/when you choose a provider)

### Paytm note (for later)
- **Sandbox vs production:** Paytm has separate *staging/sandbox* vs *production* credentials + API base URLs. Sandbox is for testing (no real money/settlement); production is live (real money + settlements). The integration code stays the same; only credentials + endpoints change.
- **Callback/webhooks:** when you move to production you must configure your real `CALLBACK_URL`/webhook URL on Paytm and ensure your backend domain is stable (Railway custom domain recommended).
- **Per shop vs single account:** simplest is 1 Paytm merchant account (owned by the platform/super admin) for all shops. Per‑shop Paytm is possible later, but you must securely store per‑shop MIDs/keys (prefer encrypted secrets, not plain DB text) and add a shop onboarding flow to collect them.

---

## 12) Key Risks & MVP Shortcuts

### Risks
- COD cancellations/no-shows; mitigate with WhatsApp confirmation + clear cancellation cutoffs
- Delivery coverage complexity across two cities; keep MVP to pincodes/areas per shop
- Product data quality (images/specs) impacts trust; enforce minimum photo/spec checklist in admin

### MVP shortcuts (safe)
- WhatsApp notifications as “click-to-WhatsApp” + manual updates first; automate later with WhatsApp Business API
- Home delivery tracked/handled manually by shop owner in MVP; add delivery fee automation/integrations in v2
- Keep coupons/reviews out of MVP (as already decided)
