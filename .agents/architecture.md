# Multi-Shop Ecommerce Production Architecture

Last audited: 2026-05-31
Status: source of truth

This document is the production architecture specification for this repository.
It replaces the older planning files as the primary decision record.

Archived references:

- `.agents/claude_plan.md`
- `.agents/codex_plan.md`

If this document conflicts with archived plans, current code comments, or TODOs,
this document wins. If implementation details conflict with this document,
update the implementation to match this document unless the user explicitly
approves an architecture change.

## 1. Product Definition

The product is a multi-shop ecommerce platform for local shops. It is not a
marketplace-first product in MVP. Customers usually enter through a shop-specific
URL and see only that shop's catalog, cart, checkout, policies, and support
details.

Primary launch users:

- Platform owner, called super admin in the system.
- Shopkeeper, called shop admin in the system.
- Customer, either guest or authenticated.

Primary launch outcome:

- A customer can browse a shop, add products to a shop-scoped cart, checkout
  using COD or pay-at-store, and view/cancel eligible orders.
- A shop admin can manage their own shop catalog, inventory, settings,
  inquiries, and orders.
- A platform owner can bootstrap shops and assign shop admins safely.

## 2. Scope Decisions

### 2.1 MVP Scope

MVP includes:

- Path-based shop storefronts: `/<shop-slug>`.
- Single shared backend and database.
- Strict tenant isolation by `shop_id`.
- Firebase Phone OTP and Google sign-in.
- Guest checkout.
- Customer account with profile, addresses, wishlist, and order history.
- Product catalog with categories, images, pricing, stock, low-stock threshold,
  SKU, visibility, and product attributes.
- Shop-scoped cart.
- Checkout per shop.
- Pickup and local delivery.
- Serviceable pincode allow-list per shop.
- Manual fulfillment by shop owner.
- COD and pay-at-store only.
- Shop settings for WhatsApp, address, pickup, delivery, pincode list, and
  simple delivery fee rules.
- Admin order workflow.
- Customer inquiries.
- Super-admin shop and shop-admin assignment capability.
- Production-safe configuration, migrations, seeds/bootstrap, tests, and
  deployment instructions.

### 2.2 Explicitly Deferred

Do not build these in MVP unless the user explicitly changes scope:

- Paytm online payment gateway.
- UPI QR payment.
- True product variants.
- Coupons and promotions.
- Ratings and reviews.
- Multi-language UI.
- Automated WhatsApp/SMS/email notifications.
- Pan-India shipping integrations.
- Distance-based delivery pricing.
- Subscription/recurring orders.
- Loyalty/referral system.
- Custom domains.
- Advanced analytics and trend summaries.
- Staff roles beyond the initial shop-admin role.

### 2.3 Decision Authority

When there is a conflict:

1. Direct user instruction in the current turn.
2. `.agents/architecture.md`.
3. `.agents/implementation.md`.
4. Current code behavior.
5. Archived plans.

## 3. System Context

Logical components:

```text
Customer Browser
  -> Next.js Frontend on Vercel
  -> Go API on Railway or equivalent
  -> PostgreSQL
  -> Firebase Auth
  -> Cloudinary or equivalent image storage

Shop Admin Browser
  -> Next.js Frontend
  -> Go API
  -> PostgreSQL
  -> Firebase Auth
  -> Image Storage

Super Admin Browser
  -> Next.js Frontend or documented bootstrap scripts
  -> Go API
  -> PostgreSQL
  -> Firebase Auth
```

Runtime responsibilities:

- Frontend renders customer, account, admin, and super-admin UI.
- Frontend owns client state, forms, route transitions, and optimistic cart UI.
- Backend owns all authorization, tenant scoping, price/stock/order/payment
  state, validation, and persistence.
- PostgreSQL is the system of record.
- Firebase is identity provider only, not source of authorization truth.
- Image provider stores image binaries and returns URLs/metadata.

## 4. Technology Stack

Frontend:

- Next.js App Router.
- React with TypeScript.
- Tailwind CSS.
- shadcn/ui and Radix primitives.
- Zustand for client state.
- Firebase browser SDK.
- Vercel deployment target.

Backend:

- Go.
- Gin HTTP framework.
- `database/sql` with pgx driver.
- PostgreSQL SQL migrations.
- Firebase Admin SDK for ID token verification.
- Common response envelope.
- Server-side RBAC and tenant scoping.
- Railway or equivalent deployment target.

Database:

- PostgreSQL 16 locally and production-compatible PostgreSQL in deployment.
- SQL migrations are authoritative.
- No ORM is required for MVP unless introduced consistently later.

Images:

- Cloudinary signed/direct upload is preferred.
- Backend proxy upload is acceptable only if authenticated, size-limited,
  type-limited, and streamed to provider.
- The application repo must not store uploaded user product images.

## 5. Tenant Model

Tenant unit:

- `shops.id` is the tenant ID.
- Every tenant-owned row must be scoped by `shop_id` or reachable through a row
  that is scoped by `shop_id`.

Tenant-owned data:

- Categories.
- Products.
- Carts.
- Orders.
- Inquiries.
- Shop settings.
- Order counters.
- Product image references.
- Audit logs for shop-admin operations.

Shared data:

- Users.
- Super-admin audit logs.
- Platform-level configuration.

Tenant isolation rules:

- Public storefront reads require active shop by slug.
- Public product/category reads only return active categories/products for the
  requested active shop.
- Cart and checkout operations always resolve shop from URL slug.
- Shop-admin operations never accept trusted `shop_id` from request body.
- Shop-admin `shop_id` is resolved server-side from authenticated user and
  `shop_users`.
- Super-admin operations can cross tenants but must be explicitly guarded by
  super-admin role.
- Product/category/order IDs must be checked against resolved `shop_id`.

## 6. Identity and Authorization

### 6.1 Identity

Firebase authenticates users. Backend accepts only Firebase ID tokens from:

```text
Authorization: Bearer <firebase_id_token>
```

Backend verifies the token and upserts/loads the local `users` row. Local user
row is then used for role and shop access.

Firebase claims may provide:

- `uid`
- phone number
- email
- display name

Claims must not provide trusted role or shop access.

### 6.2 Roles

Supported roles:

- `customer`
- `shop_admin`
- `super_admin`

Role source:

- `users.role` in PostgreSQL.

Shop-admin access source:

- `shop_users`.

Rules:

- New users default to `customer`.
- First `super_admin` requires a bootstrap path.
- `shop_admin` must have exactly one assigned shop in MVP unless explicitly
  expanded later.
- `super_admin` must not be accidentally downgraded by shop assignment changes.

### 6.3 Permission Matrix

| Area | Public | Guest | Customer | Shop Admin | Super Admin |
| --- | --- | --- | --- | --- | --- |
| View active shop | Yes | Yes | Yes | Yes | Yes |
| View active categories/products | Yes | Yes | Yes | Yes | Yes |
| Create inquiry | Yes | Yes | Yes | Yes | Yes |
| Guest cart | No | Yes with session | No | No | No |
| User cart | No | No | Yes | Yes if acting as customer | Yes if acting as customer |
| Checkout guest | No | Yes | No | No | No |
| Checkout logged in | No | No | Yes | Yes if acting as customer | Yes if acting as customer |
| View own order | No | Token only | Own order only | No via customer API | No via customer API |
| Cancel own order | No | Token only | Own eligible order | No via customer API | No via customer API |
| Account profile | No | No | Own only | Own only | Own only |
| Addresses | No | No | Own only | Own only | Own only |
| Wishlist | No | No | Own only | Own only | Own only |
| Admin products/categories | No | No | No | Assigned shop only | No unless using super UI |
| Admin orders/settings/inquiries | No | No | No | Assigned shop only | No unless using super UI |
| Super shop/user management | No | No | No | No | Yes |

## 7. Data Model

### 7.1 Existing Core Tables

`shops`

- Tenant root.
- Fields: name, slug, city, address, pincode, WhatsApp number, settings JSON,
  active flag, timestamps.
- Slug is globally unique and public.
- Settings JSON stores low-risk shop configuration only.

`users`

- Local user record linked to Firebase UID.
- Stores phone, email, name, role, preferred language, timestamps.
- Authorization role lives here.

`shop_users`

- Maps shop admins to shops.
- MVP expects one shop assignment per shop admin.
- Enforces shop-admin scope.

`categories`

- Shop-scoped category tree.
- Slug unique per shop.
- Parent must belong to same shop.
- Public reads only active rows.

`products`

- Shop-scoped product/SKU.
- Slug unique per shop.
- Price fields are integer money units.
- Images stored as JSON array of provider URLs or image objects.
- Attributes stored as JSON for flexible specs.
- Stock is integer quantity.
- Public reads only active and visible products.

`carts`

- Shop-scoped cart.
- Belongs to either user ID or guest session ID.
- Must never span shops.

`cart_items`

- Belongs to cart.
- Product must belong to same shop as cart.
- Quantity must be positive and within available stock.

`orders`

- Shop-scoped order.
- May belong to a user or guest.
- Contains order number, status, totals, payment method/status, delivery method,
  shipping address snapshot, guest fields, notes, timestamps.
- Guest access token hash belongs here.

`order_items`

- Belongs to order.
- Stores product snapshot: product ID, product name, unit price, quantity,
  total, attributes if needed.

`addresses`

- User-owned address book.
- Orders store address snapshots separately.

`wishlists`

- User/product association.
- Product implies shop through `products.shop_id`.

`inquiries`

- Shop-scoped lead/support inquiry.
- Optional product ID.
- Status: `new`, `contacted`, `closed`.

`order_counters`

- Shop-scoped order sequence.
- Used to generate order numbers unique per shop.

### 7.2 Required Production Additions

Add or explicitly defer with reason:

`payments`

- Required for production-grade payment history even with manual methods.
- Tracks method, status, amount, collection reference, collected by, collected
  at, notes.
- Future Paytm fields should fit without rewriting order history.

`audit_logs`

- Required for admin/super-admin mutations before production.
- Tracks actor user, role, shop ID if applicable, action, entity type, entity
  ID, before/after or metadata, request ID, timestamp.

`image_assets`

- Recommended if images need provider metadata and cleanup.
- Tracks provider public ID, secure URL, resource type, owner shop, uploaded by,
  size, content type, timestamps.

`policy_pages` or policy settings

- Required if policies are editable in-app.
- Otherwise static policy pages are acceptable for MVP.

`return_requests`

- Deferred unless return workflow becomes MVP.

### 7.3 Money Model

Production rule:

- Use integer minor units everywhere.
- For INR, store paise in backend/database.
- Frontend forms may accept rupee decimal strings, but API payloads should be
  paise integers.
- Formatting must convert paise to INR display.

Migration note:

- Current code appears to treat values like whole INR in multiple places.
- Before launch, choose and enforce the convention. Recommended production
  convention is paise.
- If keeping whole rupees for MVP, document it explicitly and keep all code
  consistent. Do not mix units.

Backend owns:

- Product price validation.
- Compare price validation.
- Cart subtotal calculation.
- Delivery fee calculation.
- Discount calculation.
- Order total calculation.
- Payment amount validation.

Frontend never owns authoritative total.

### 7.4 Shop Settings JSON

Allowed public settings:

- `pickup_enabled`
- `delivery_enabled`
- `serviceable_pincodes`
- `delivery_charge`
- `free_delivery_above`
- `store_address`
- `pickup_hours`

Private or sensitive settings must not be returned from public shop APIs.

Settings validation:

- Booleans must be booleans.
- Pincodes must be six digits.
- Delivery charge must be non-negative integer money unit.
- Free delivery threshold must be non-negative integer money unit.
- WhatsApp number must be normalized or validated.

## 8. Backend API Architecture

### 8.1 API Envelope

All JSON responses use:

```json
{
  "success": true,
  "data": {},
  "error": null
}
```

Errors use:

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input",
    "details": {}
  }
}
```

Production behavior:

- `error.details` may be returned in development.
- `error.details` must be hidden in production for internal/database errors.
- Error `code` must be stable enough for frontend handling.

### 8.2 Response Shape Contract

Do not let frontend pages guess inconsistent shapes. The frontend API client is
responsible for normalizing backend responses.

Canonical frontend shapes:

```ts
type ApiResponse<T> = {
  success: boolean;
  data: T | null;
  error: ApiError | null;
};

type PaginatedResponse<T> = {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
};
```

Backend may return `{ products, pagination }` or `{ categories }` internally,
but `frontend/src/lib/api.ts` must normalize to frontend types.

Required normalization:

- `GET /shops/:slug/categories` -> `Category[]`.
- `GET /shops/:slug/products` -> `PaginatedResponse<Product>`.
- `GET /shops/:slug/products/search` -> `PaginatedResponse<Product>` or
  `Product[]`, but use one consistent frontend contract.
- Admin list endpoints should normalize consistently even if backend returns
  `{ products }`, `{ categories }`, `{ orders }`, `{ inquiries }`, or
  paginated data.

### 8.3 Endpoint Groups and Access

Public:

- `GET /api/health`
- `GET /api/shops/:slug`
- `GET /api/shops/:slug/categories`
- `GET /api/shops/:slug/categories/:categorySlug`
- `GET /api/shops/:slug/products`
- `GET /api/shops/:slug/products/search`
- `GET /api/shops/:slug/products/:productSlug`
- `POST /api/shops/:slug/inquiries`

Cart:

- `GET /api/shops/:slug/cart`
- `POST /api/shops/:slug/cart`
- `PUT /api/shops/:slug/cart/:itemId`
- `DELETE /api/shops/:slug/cart/:itemId`
- `DELETE /api/shops/:slug/cart`

Cart auth model:

- Optional Firebase auth.
- If authenticated, cart identity is user ID.
- If unauthenticated, require `X-Session-Id` UUID.

Orders:

- `POST /api/shops/:slug/orders`
- `GET /api/orders`
- `GET /api/orders/:id`
- `POST /api/orders/:id/cancel`

Order auth model:

- Create order supports optional auth plus guest session.
- User order list requires auth.
- Order detail/cancel requires owner auth, matching phone login for guest order,
  or valid guest order token.

Account:

- `POST /api/auth/verify-token`
- `GET /api/users/me`
- `PUT /api/users/me`
- `GET /api/users/me/addresses`
- `POST /api/users/me/addresses`
- `PUT /api/users/me/addresses/:id`
- `DELETE /api/users/me/addresses/:id`
- `GET /api/users/me/wishlist`
- `POST /api/users/me/wishlist`
- `DELETE /api/users/me/wishlist/:productId`

Shop admin:

- `GET /api/admin/dashboard`
- `GET /api/admin/products`
- `GET /api/admin/products/:id`
- `POST /api/admin/products`
- `PUT /api/admin/products/:id`
- `DELETE /api/admin/products/:id`
- `GET /api/admin/categories`
- `POST /api/admin/categories`
- `PUT /api/admin/categories/:id`
- `DELETE /api/admin/categories/:id`
- `GET /api/admin/orders`
- `GET /api/admin/orders/:id`
- `PUT /api/admin/orders/:id/status`
- `PUT /api/admin/orders/:id/payment`
- `GET /api/admin/customers`
- `GET /api/admin/customers/:id/orders`
- `GET /api/admin/inquiries`
- `PUT /api/admin/inquiries/:id/status`
- `GET /api/admin/settings`
- `PUT /api/admin/settings`
- `POST /api/admin/uploads/signature` or equivalent image upload contract.

Super admin:

- `GET /api/super-admin/shops`
- `POST /api/super-admin/shops`
- `PUT /api/super-admin/shops/:id`
- `GET /api/super-admin/users`
- `PUT /api/super-admin/shop-users`

### 8.4 Pagination, Filtering, Sorting

Public product list:

- Query: `page`, `limit`, `category`, `search` or `q`, `in_stock`,
  `min_price`, `max_price`, `sort`.
- `limit` must be clamped server-side.
- Supported sort: `newest`, `price_asc`, `price_desc`.
- Public list excludes inactive products.
- Public list respects `hide_when_out_of_stock`.

Admin product list:

- Query: `page`, `limit`, `search`, `category_id`, `status`, `low_stock`.
- Must be shop-scoped.
- Pagination should be implemented before production if catalog can exceed a
  few hundred products.

Admin order list:

- Query: `page`, `limit`, `status`, `start_date`, `end_date`.
- Must be shop-scoped.
- Include enough customer summary for list view.

### 8.5 Validation Rules

Validate server-side:

- UUID params.
- Shop slug format.
- Reserved shop slugs.
- Category/product slug format and uniqueness per shop.
- Category ownership.
- Product ownership.
- Non-negative money values.
- `compare_price >= price` when compare price exists.
- Stock and thresholds are non-negative integers.
- Quantity is positive and within stock.
- Indian phone normalization for customer-facing phone inputs.
- Six-digit pincode normalization.
- Allowed status transitions.
- Allowed payment methods by delivery method.
- Upload type/size/count.

## 9. Frontend Architecture

### 9.1 Route Groups

Public:

- `/`
- `/auth/login`
- `/auth/register`
- `/<shop>`
- `/<shop>/category/<slug>`
- `/<shop>/product/<slug>`
- `/<shop>/cart`
- `/<shop>/checkout`
- `/<shop>/orders`
- `/<shop>/orders/<orderId>`

Account:

- `/account`
- `/account/profile`
- `/account/addresses`
- `/account/orders`
- `/account/orders/<orderId>` or redirect to shop-specific detail using
  `order.shop.slug`.
- `/account/wishlist`

Shop admin:

- `/admin`
- `/admin/products`
- `/admin/products/new`
- `/admin/products/<id>/edit`
- `/admin/categories`
- `/admin/orders`
- `/admin/orders/<id>`
- `/admin/customers`
- `/admin/inquiries`
- `/admin/settings`

Super admin:

- `/super-admin` route group if an app UI is built.
- If no super-admin UI is built for MVP, provide scripts/runbook to bootstrap
  and operate shop creation safely.

### 9.2 Client State

Auth store:

- Owns Firebase user, local backend user, admin shops, loading state, and auth
  errors.
- Must be initialized once globally.
- Must not stay loading forever for unauthenticated users.

Shop store:

- Owns current public shop and categories.
- Must clear state on shop slug change or failed load.
- Must handle normalized API responses.

Cart store:

- Owns local display items, current shop slug, loading/sync states, and errors.
- Must store backend cart item ID separately from product ID.
- Must prevent cross-shop cart mixing.
- Must sync from backend after add/update/remove/clear.

### 9.3 API Client Rules

All API calls go through `frontend/src/lib/api.ts` or a direct helper imported
from it.

Rules:

- API client attaches Firebase token when auth is required or optional auth is
  requested.
- API client attaches `X-Session-Id` for guest cart/order operations.
- API client attaches `X-Guest-Order-Token` for guest order detail/cancel.
- API client unwraps backend envelope.
- API client normalizes endpoint-specific data shapes.
- Pages and components should not parse backend envelope details directly.

### 9.4 UI Rules

- Customer-facing pages are mobile-first.
- Shop identity must be visible on shop pages.
- Product cards must show name, price, stock/availability, and image fallback.
- Checkout must show final total and payment constraints clearly.
- Admin pages should be dense, practical, and operational.
- Admin forms must show backend validation errors.
- Loading, empty, and error states are required for all data pages.

## 10. Checkout and Order Architecture

### 10.1 Cart Flow

Guest cart:

1. Frontend creates/stores a UUID session ID in localStorage.
2. Frontend sends `X-Session-Id`.
3. Backend finds or creates a cart for shop plus session ID.
4. Cart items are validated against product stock and shop ownership.

Logged-in cart:

1. Frontend sends Firebase ID token.
2. Backend resolves user.
3. Backend finds or creates a cart for shop plus user ID.
4. Cart items are validated against product stock and shop ownership.

Cross-shop behavior:

- Cart is scoped to one shop.
- Switching shops clears or prompts; never silently combines carts.

### 10.2 Checkout Flow

1. Customer opens `/<shop>/checkout`.
2. Frontend loads current cart and shop settings.
3. Customer chooses delivery or pickup.
4. Delivery requires shipping address and serviceable pincode.
5. Payment methods:
   - delivery: COD only in MVP.
   - pickup: COD or pay-at-store.
6. Frontend submits order request.
7. Backend recalculates subtotal, delivery charge, discount, and total.
8. Backend locks cart/order-relevant rows in a transaction.
9. Backend validates stock.
10. Backend creates order and order items.
11. Backend deducts stock.
12. Backend clears cart.
13. Backend returns order ID and guest token if guest.
14. Frontend stores guest token locally if present.
15. Frontend redirects to order detail.

### 10.3 Order Status Workflow

Statuses:

- `pending`
- `confirmed`
- `processing`
- `ready`
- `shipped`
- `out_for_delivery`
- `delivered`
- `cancelled`

Pickup flow:

```text
pending -> confirmed -> processing -> ready -> delivered
```

Delivery flow:

```text
pending -> confirmed -> processing -> shipped -> out_for_delivery -> delivered
```

Cancellation:

- Allowed from `pending`, `confirmed`, and `processing`.
- Blocked after `ready`, `shipped`, `out_for_delivery`, `delivered`, or
  `cancelled`.
- Blocked for paid orders unless refund workflow exists.
- Restores stock once.

Terminal statuses:

- `delivered`
- `cancelled`

### 10.4 Payment State

MVP methods:

- `cod`
- `pay_at_store`

Payment statuses:

- `pending`
- `paid`

Production-grade manual payment tracking:

- Orders may keep summary payment fields.
- `payments` table should track collection events before production.
- Admin marking paid must require shop-admin scope and audit log.

Future Paytm:

- Add gateway provider IDs, transaction IDs, webhook logs, idempotency keys, and
  reconciliation without changing historical manual orders.

## 11. Image Upload Architecture

Preferred production-safe MVP: signed direct upload.

Flow:

1. Shop admin chooses image.
2. Frontend asks backend for upload signature.
3. Backend verifies shop-admin role and shop assignment.
4. Backend returns short-lived provider signature/preset data.
5. Frontend uploads directly to Cloudinary.
6. Cloudinary returns secure URL and public ID.
7. Frontend stores URL/public ID in product/category payload.
8. Backend validates URL/public ID format when saving.

Minimum rules:

- Auth required.
- Shop-admin only.
- File type allow-list: JPEG, PNG, WebP.
- File size limit.
- Count limit per product.
- Provider folder should include shop ID or slug.
- Store metadata if cleanup/audit is required.

Do not:

- Accept unauthenticated upload.
- Store files in repo.
- Trust arbitrary external URLs for product images without validation.

## 12. Security Architecture

### 12.1 Backend Security

Required:

- Firebase token verification for protected endpoints.
- Server-side role checks.
- Server-side shop scope.
- Request body validation.
- UUID validation.
- Slug validation.
- Production error details disabled.
- Explicit production CORS allow-list.
- Rate limiting on auth, cart, order, inquiry, and upload endpoints.
- No secrets in git.
- No Firebase service account in frontend.
- No logging of Firebase tokens, guest order tokens, phone numbers, addresses,
  or full request bodies containing PII.
- SQL queries must use parameters.

Recommended before production:

- Audit logs for admin and super-admin mutations.
- Request ID in logs and API responses/headers.
- Persistent or distributed rate limiting if deployed with multiple instances.
- Security headers at frontend/edge.
- Dependency vulnerability checks.

### 12.2 Frontend Security

Required:

- Never expose service credentials.
- Treat Firebase web config as public only.
- Do not trust localStorage for permissions.
- Do not render unsanitized HTML from product descriptions.
- Avoid leaking guest order tokens in URLs in production.
- Store guest order token only as needed for customer order access.

### 12.3 Data Protection

PII:

- Names.
- Phones.
- Emails.
- Addresses.
- Order notes may contain sensitive customer instructions.

PII rules:

- Minimize logs.
- Restrict admin access by shop.
- Avoid exposing customer PII in public APIs.
- Keep privacy policy aligned with actual data use.
- Decide retention/deletion process before production.

## 13. Configuration Architecture

Backend environment:

- `ENV`
- `PORT`
- `LOG_LEVEL`
- `DATABASE_URL`
- `CORS_ALLOW_ORIGINS`
- `FIREBASE_PROJECT_ID`
- Firebase Admin credentials through provider-supported secret mechanism.
- Image provider secrets if upload signing is implemented.

Frontend environment:

- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- Image provider public cloud name/upload config if direct upload requires it.

Local setup:

- Docker Compose Postgres port and backend `DATABASE_URL` must match.
- `.env.example` files must be accurate.
- Local secrets must not be committed.

Production setup:

- Explicit CORS origins.
- Production database.
- Secret manager/env vars.
- HTTPS domains.
- Health checks.
- Log retention.

## 14. Observability

Backend logs:

- Structured logs.
- Request ID.
- Method, path, status, latency.
- Error code.
- Actor user ID when authenticated.
- Shop ID for scoped admin actions.
- Do not log tokens or PII.

Frontend monitoring:

- Build errors.
- Runtime errors.
- Failed API requests.
- Checkout/order creation failures.

Operational alerts:

- Backend health check failure.
- Order creation error spike.
- Database connection errors.
- Migration failure.
- Upload failure spike.

Minimum dashboards:

- API availability.
- Error rate.
- Order creation success/failure.
- Checkout validation failures.
- Admin order update failures.

## 15. Testing Architecture

### 15.1 Backend Tests

Required areas:

- Config loading.
- Validation helpers.
- Auth middleware.
- Role middleware.
- Shop-admin isolation.
- Public shop/category/product APIs.
- Cart identity and cart CRUD.
- Order creation transaction.
- Stock deduction.
- Stock restoration on cancel.
- Guest order token hash/access.
- Order status transitions.
- Admin product/category/order/settings isolation.
- Super-admin role checks.

### 15.2 Frontend Tests

Required areas:

- API client response normalization.
- Auth provider/store initialization.
- Cart store item ID behavior.
- Checkout validation.
- Checkout payment constraints.
- Admin form validation.
- Order status UI.

### 15.3 End-to-End Tests

Required flows:

- Seed database.
- Visit shop.
- Browse category.
- View product.
- Add to cart.
- Update cart.
- Guest checkout.
- View guest order.
- Customer login.
- Logged-in checkout.
- Account order history.
- Shop admin login.
- Product CRUD.
- Category CRUD.
- Shop settings update.
- Admin order status update.
- Customer sees updated order.

### 15.4 Required Commands

Backend:

```bash
cd backend && go test ./...
docker build -f backend/Dockerfile -t ecommerce-api:local .
```

If local Go is unavailable:

```bash
docker run --rm -v "$PWD":/app -w /app/backend golang:1.25.10 go test ./...
```

Frontend:

```bash
cd frontend && npm run lint
cd frontend && npm test
cd frontend && npm run build
```

Repo:

```bash
git diff --check
./scripts/check_dependency_vulnerabilities.sh
```

## 16. Deployment Architecture

### 16.1 Frontend

Target:

- Vercel.

Requirements:

- Production `NEXT_PUBLIC_API_URL`.
- Firebase web config.
- Build command verified.
- Domain configured.
- Security headers configured.
- Preview deployments for validation.

### 16.2 Backend

Target:

- Railway or equivalent.

Requirements:

- Production `DATABASE_URL`.
- Firebase Admin credentials configured securely.
- Explicit CORS allow-list.
- Health check route.
- Migration process.
- Rollback process.
- Structured logs.

### 16.3 Database

Requirements:

- Managed PostgreSQL.
- Migration runbook.
- Backup policy.
- Restore test.
- Production connection pooling limits.
- No destructive migration without backup and rollback plan.

### 16.4 Images

Requirements:

- Image provider account.
- Upload signing secrets stored server-side.
- Folder/path convention.
- Transformation defaults.
- Cleanup policy for unused images if metadata is tracked.

## 17. Bootstrap and Seed Architecture

Fresh environment must have a safe path to:

1. Run migrations.
2. Create or promote first super-admin.
3. Create initial shops.
4. Assign shop admins.
5. Add categories.
6. Add products.
7. Configure pickup/delivery/WhatsApp.
8. Place a test order.

Bootstrap options:

- SQL script with clearly marked local/dev only seed data.
- Go command under `cmd/seed` or `cmd/admin`.
- Documented psql commands for production first-admin promotion.

Production bootstrap must not rely on changing source code.

## 18. Acceptance Criteria

The MVP is production-ready only when:

- Local setup works from a clean checkout.
- Migrations run on an empty database.
- First super-admin bootstrap is documented and verified.
- A shop admin can manage only their assigned shop.
- Public shop pages show real backend data.
- Cart add/update/remove/clear works.
- Guest checkout works.
- Logged-in checkout works.
- Order detail works for guest token and logged-in owner.
- Eligible customer cancellation works and restores stock.
- Admin status workflow works for pickup and delivery orders.
- Admin can mark manual payment collected.
- Product/category/settings/inquiries pages work.
- Image upload or a production-safe image URL strategy works.
- Policy/support pages exist.
- Security-critical backend tests exist.
- Frontend build and lint pass.
- Backend tests pass.
- Core browser smoke flow passes.
- Production deployment instructions are complete.
- Known P0/P1 blockers are fixed.
- Any deferred non-MVP feature is documented.

## 19. Architecture Change Control

Pause and ask before changing:

- Payment scope.
- Delivery model.
- Auth provider.
- Hosting provider.
- Database technology.
- Tenant model.
- Money unit convention.
- Variant support moving into MVP.
- Multi-language support moving into MVP.

Small implementation choices can proceed without asking when they preserve this
architecture and reduce risk.
