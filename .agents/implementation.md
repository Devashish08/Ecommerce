# Ecommerce Implementation TODO

Last audited: 2026-05-31

Use `.agents/architecture.md` as the source of truth. The archived
`.agents/claude_plan.md` and `.agents/codex_plan.md` are references only.

## Current Code Status

Completed or mostly present:

- Next.js frontend app exists with App Router routes for storefront, checkout,
  auth, account, admin, and super-admin.
- Go backend exists with Gin router, PostgreSQL migrations, Firebase auth
  service, middleware, public shop APIs, cart/order APIs, account APIs, admin
  APIs, and super-admin APIs.
- PostgreSQL schema exists for shops, users, categories, products, carts,
  orders, payments, addresses, wishlists, inquiries, image assets, and audit
  logs.
- Frontend build, lint, and Vitest suite pass locally.
- Backend compiles and backend unit tests pass locally.
- Local seed/bootstrap, smoke tests, deployment runbooks, launch verifier,
  backup/restore scripts, and production env templates exist.

Resolved early blockers:

- Global auth initialization is wired.
- Frontend/backend response shapes are normalized.
- Cart item update/remove calls use cart item IDs.
- Admin image upload contract is implemented.
- Super-admin UI and first-user bootstrap path exist.
- Account order detail route exists.
- Checkout totals are aligned with backend settings.
- Local Postgres port documentation and env examples are aligned.
- Backend tests, seed/bootstrap scripts, smoke tests, and launch documentation
  exist.

Remaining blockers:

- Live provider setup and evidence are still required before production launch:
  Railway or equivalent API hosting, production Postgres, Firebase Admin
  secret, Vercel or equivalent frontend hosting, production/preview domains,
  uptime monitors, real admin logins, production shop/product content, and
  managed backups with restore drill.

## Phase 0 - Documentation and Local Hygiene

- [x] Move legacy plans into `.agents/`.
- [x] Create one source-of-truth architecture file.
- [x] Create implementation TODO.
- [x] Create Codex goal file.
- [x] Update root `README.md` with local setup, commands, and document links.
- [x] Confirm `.gitignore` excludes `frontend/node_modules`, `.next`, local
  `.env` files, logs, and generated artifacts.
- [x] Decide whether `frontend/.next` should be removed from the worktree if it
  is currently generated locally.
- [x] Add a short `backend/README.md` correction for the Postgres port mismatch.
- [x] Add a short `frontend/README.md` correction for real app routes and envs.

Verification:

- [x] `git status --short` shows only intentional docs/config changes.
- [x] Documentation links are accurate.

## Phase 1 - Make the App Runnable End to End Locally

### Environment

- [x] Fix `backend/.env.example` to match `docker-compose.yml`, or change Docker
  Compose to expose Postgres on the documented port.
- [x] Add `frontend/.env.local.example` notes for Firebase and backend API URL.
- [x] Add a `.env` bootstrap section to README without committing secrets.
- [x] Verify `docker compose up -d` starts Postgres.
- [x] Verify migrations apply cleanly from an empty database.
- [x] Add seed/bootstrap SQL or script for:
  - [x] first super-admin user,
  - [x] two sample shops,
  - [x] shop-admin assignments,
  - [x] categories,
  - [x] products with stock/images,
  - [x] shop delivery/pickup settings.

### Backend Startup

- [x] Confirm local `go` availability or document Docker-based Go commands.
- [x] Confirm `go run ./cmd/server` starts after env and DB setup.
- [x] Confirm `GET /api/health` returns success.
- [x] Confirm production env rejects wildcard CORS.

### Frontend Startup

- [x] Confirm `npm install` from clean checkout.
- [x] Confirm `npm run dev` starts.
- [x] Confirm frontend points to backend API.
- [x] Confirm all primary routes load without blank screens.

Verification:

- [x] `docker compose up -d`
- [x] `./backend/scripts/migrate_psql.sh`
- [x] `go test ./...` or Docker equivalent
- [x] `npm run lint`
- [x] `npm run build`

## Phase 2 - Fix Critical Frontend/Backend Contract Mismatches

### Global Auth Initialization

- [x] Add a client auth provider at root layout level or dedicated provider
  component.
- [x] Call `useAuthStore().initAuth()` once for the whole app.
- [x] Ensure auth loading becomes false for unauthenticated customers.
- [x] Prevent duplicate Firebase listeners.
- [x] Verify login, register, account, checkout, and admin auth states after
  full page refresh.

Acceptance:

- [x] `/auth/login` renders instead of staying in loading state.
- [x] `/account` redirects unauthenticated users to login.
- [x] Logged-in user survives refresh.
- [x] Admin gate still works.

### Normalize API Response Shapes

- [x] Update frontend API client so public categories unwrap from
  `data.categories`.
- [x] Update public product list/search client so products unwrap from
  `data.products` and pagination from `data.pagination`.
- [x] Pick one frontend type shape: `PaginatedResponse<T>` should use either
  `items` or `products`, not both.
- [x] Update shop home/category/product related-product loading accordingly.
- [x] Update any admin endpoints that assume pagination when backend returns
  plain arrays.
- [x] Add defensive parsing only at API-client boundary, not in every page.

Acceptance:

- [x] `/<shop>` shows categories and products from backend.
- [x] `/<shop>/category/all` shows products.
- [x] Search returns visible results.

### Cart Item Identity Bug

- [x] Ensure local cart items store backend cart item `id`.
- [x] Change cart page update/remove calls to use `item.id`, not
  `item.product.id`.
- [x] Keep product ID only for product links and duplicate detection.
- [x] Verify optimistic updates rollback correctly.
- [x] Verify `clearCart` behavior does not erase shop context unexpectedly during
  checkout redirects.

Acceptance:

- [x] Add item to cart.
- [x] Increase/decrease quantity.
- [x] Remove item.
- [x] Clear cart.
- [x] Backend cart matches UI state after refresh.

### Checkout Totals and Delivery Fee

- [x] Decide money unit convention and document it.
- [x] Align frontend `formatPrice`, backend DB, and product/admin forms.
- [x] Backend order creation must calculate delivery charge from shop settings
  if flat delivery/free-above rules are in MVP.
- [x] Frontend checkout must display backend-consistent totals.
- [x] Serviceable pincode validation must match backend rules.
- [x] Delivery orders must remain COD-only in MVP.
- [x] Pickup orders can use COD or pay-at-store.

Acceptance:

- [x] Checkout displayed total equals order detail total.
- [x] Non-serviceable pincode is rejected.
- [x] Delivery plus pay-at-store is rejected.
- [x] Free-delivery threshold works if configured.

### Missing Routes and Links

- [x] Add `/account/orders/[orderId]` or change account order links to the
  correct shop-specific order detail route.
- [x] Ensure order list uses `order.shop.slug` when available.
- [x] Add not-found/error states for invalid order IDs.
- [x] Ensure guest order detail works using stored guest token.

Acceptance:

- [x] Account order detail link does not 404.
- [x] Guest order confirmation/detail works after checkout.
- [x] Logged-in order history links work.

## Phase 3 - Complete Product/Admin MVP

### Image Upload

- [x] Choose Cloudinary signed upload or backend upload proxy.
- [x] Add required environment variables.
- Not selected for MVP: signed direct upload. Backend proxy upload is the
  selected implementation path.
  - Deferred alternative: add backend endpoint to create signed upload params.
  - Deferred alternative: restrict signed params to authenticated shop admins.
  - Deferred alternative: upload directly from frontend to Cloudinary.
  - Deferred alternative: store returned secure URL in product/category image
    fields.
- [x] If backend proxy:
  - [x] Add multipart route.
  - [x] Validate MIME type and extension.
  - [x] Enforce max file size.
  - [x] Stream upload to provider.
  - [x] Return provider URL and public ID.
- [x] Remove frontend calls to missing endpoints.
- [x] Add user-visible error messages.
- [x] Persist uploaded image provider metadata for cleanup and auditability.

Acceptance:

- [x] Product image upload works.
- [x] Category image upload works.
- [x] Oversized/invalid files fail safely.
- [x] Uploaded images render in storefront and admin.

### Product Management

- [x] Add admin product detail fetch by ID or make edit page use a reliable
  endpoint instead of fetching a list and searching client-side.
- [x] Add backend filtering for admin products: search, category, low stock,
  active/inactive.
- [x] Add backend filtering for public products: category, search, stock,
  min/max price, and sort.
- [x] Add pagination for admin product list if needed.
- [x] Validate slugs, prices, compare prices, stock, threshold, and category
  ownership.
- [x] Decide whether deleting product hard-deletes or deactivates when it has
  order history.
- [x] Add product policy/warranty fields if required for launch.

Acceptance:

- [x] Create product.
- [x] Edit product.
- [x] Deactivate/delete product safely.
- [x] Product appears in correct shop only.
- [x] Product with no stock behaves as configured.

### Category Management

- [x] Validate category slug uniqueness per shop.
- [x] Validate parent category belongs to same shop.
- [x] Prevent unsafe category delete when products still reference it, or use
  clear documented behavior.
- [x] Add sorting/order controls if needed for shop homepage.

Acceptance:

- [x] Create/edit/delete category.
- [x] Storefront category pages reflect changes.

### Order Management

- [x] Review allowed status transitions against architecture.
- [x] Ensure admin cancellation restores stock once.
- [x] Add payment collection state for COD and pay-at-store.
  - Added a `payments` ledger table for production-grade manual payment
    collection history. Admin mark-paid now locks the order, updates the order
    payment summary, writes a paid payment collection record with method,
    amount, collector, timestamp, and metadata, and avoids duplicate collection
    records for already-paid orders.
- [x] Add printable order/packing slip view that includes shop/customer/order
  details.
- [x] Ensure customer order timeline matches pickup vs delivery flows.
- [x] Add backend tests for status transitions.

Acceptance:

- [x] Admin can move pickup order through ready/delivered.
- [x] Admin can move delivery order through shipped/out-for-delivery/delivered.
- [x] Invalid transitions are blocked.
- [x] Customer sees updated status.

### Shop Settings

- [x] Validate WhatsApp number.
- [x] Validate pincode list.
- [x] Validate delivery charge/free-delivery numeric inputs.
- [x] Ensure disabled delivery/pickup options are not selectable in checkout.
- [x] Add shop public branding fields if needed: logo, banner, short
  description.

Acceptance:

- [x] Settings save.
- [x] Storefront reflects pickup/delivery/contact changes.
- [x] Checkout respects changed settings.

### Super Admin

- [x] Add a bootstrap script or documented command to promote the first
  super-admin by Firebase UID/email/phone.
- [x] Build super-admin UI, or explicitly document that v1 uses DB/script for
  shop setup.
- Not selected for v1: super-admin UI. V1 shop setup uses documented scripts
  and super-admin APIs.
  - Deferred UI: shop list.
  - Deferred UI: create/edit shop.
  - Deferred UI: activate/deactivate shop.
  - Deferred UI: user list.
  - Deferred UI: assign/remove shop admin.
- [x] Ensure super-admin cannot accidentally lose the last super-admin account.

Acceptance:

- [x] A fresh environment can create the first shop and shop admin.
- [x] Shop admin can login and manage only assigned shop.

## Phase 4 - Customer MVP Completion

### Storefront

- [x] Replace generic landing copy with product-accurate copy or keep `/` as a
  simple hidden/directory page.
- [x] Ensure `/<shop>` is the primary customer entry point.
- [x] Add actual shop identity: name, contact, address, logo/banner if available.
- [x] Add SEO metadata for shop and product pages.
- [x] Add robust empty/error/loading states.
- [x] Verify responsive layout on common mobile widths.

### Product Detail

- [x] Display category, SKU, stock, policy/warranty text, and attributes.
- [x] Avoid using `window.location` directly during render.
- [x] Add share/copy success feedback.
- [x] Add wishlist state feedback.
- [x] Make WhatsApp inquiry link safe when shop number is absent.

### Checkout

- [x] For logged-in users, optionally load saved addresses.
- [x] Allow selecting saved address.
- [x] Keep guest checkout path fast.
- [x] Confirm order notes are saved.
- [x] Confirm product-level special instructions are either persisted or removed
  from UI if unsupported.
- [x] Add final confirmation/terms acknowledgement if required.

### Account

- [x] Fix order detail route.
- [x] Make wishlist add-to-cart use the product's own shop, not only current
  shop context.
- [x] Add address validation consistency with backend.
- [x] Add profile email validation.

### Policies and Support

- [x] Add Terms page.
- [x] Add Privacy page.
- [x] Add Refund/Return page.
- [x] Add Contact/Support page or shop-specific support section.
- [x] Ensure policy pages are linked from storefront footer.

Acceptance:

- [x] Guest customer can place and view an order.
- [x] Logged-in customer can place and view order history.
- [x] Customer can cancel eligible order.
- [x] Customer cannot cancel ineligible order.

## Phase 5 - Security and Production Hardening

### Backend Security

- [x] Add tests for auth middleware.
- [x] Add tests for shop-admin isolation.
- [x] Add tests for super-admin role checks.
- [x] Ensure no endpoint trusts client-supplied `shop_id`.
- [x] Ensure production mode hides DB/internal error details.
- [x] Ensure all ID params are validated as UUIDs where applicable.
- [x] Validate all request bodies using shared helpers.
- [x] Add request size limits.
- [x] Add stricter rate limits for auth, checkout, inquiry, and upload.
- [x] Consider persistent/distributed rate limiting before multi-instance
  production.
- [x] Add audit logs for admin product/category/order/settings/inquiry changes.
- [x] Add audit logs for super-admin shop/user assignment changes.
  - Audit log records now include actor role and request ID as required by the
    production architecture, in addition to actor user, shop, action, resource,
    metadata, and timestamp.
- [x] Enforce one shop assignment per shop admin through explicit API
  validation.
  - Super-admin shop-user assignment now validates target shop/user existence
    and returns a clear 404 when a remove request does not match an existing
    assignment, instead of relying on FK failures or silent deletes.
- [x] Avoid logging PII and tokens.
- [x] Add dependency vulnerability checks.
  - Added `scripts/check_dependency_vulnerabilities.sh` to run backend
    `govulncheck` and frontend production `npm audit` at high/critical
    severity from the lockfile. Frontend dependencies were updated to clear
    high/critical production advisories; a moderate Next/PostCSS advisory
    remains visible through lower-threshold audit runs.
- [x] Keep Docker build contexts free of local secrets and generated artifacts.
  - `.dockerignore` now excludes local env files, backup dumps, secret keys,
    browser automation artifacts, caches, generated frontend output, and local
    build output from the backend image context while keeping env examples
    available as templates.

### Frontend Security

- [x] Keep Firebase config public-only; no service account in frontend.
- [x] Add safe handling for user-provided image URLs.
- [x] Add security headers through Next/Vercel config.
- [x] Avoid injecting HTML from product descriptions unless sanitized.
- [x] Confirm no secrets are committed.
- [x] Confirm localStorage guest tokens are only used for intended order access.

### Data and Compliance

- [x] Decide data retention for guest order tokens and PII.
  - Added `backend/scripts/run_retention.sh` as a dry-run-first operational
    helper for clearing expired guest order token hashes, abandoned guest carts,
    closed inquiries, and audit logs after the documented retention windows.
- [x] Add backup policy for PostgreSQL.
- [x] Add restore procedure.
- [x] Add admin process for deleting/deactivating customer data if required.
- [x] Add privacy policy text that matches actual data collection.

Acceptance:

- [x] Unauthorized requests fail.
- [x] Shop admin cannot access another shop by changing IDs.
- [x] Production config fails closed on missing critical secrets.
- [x] Audit logs exist for important admin mutations.

## Phase 6 - Tests

Backend tests:

- [x] Config loading.
- [x] Validation helpers.
- [x] Firebase auth service with mocked verifier.
- [x] Auth middleware.
- [x] Shop-admin middleware.
- [x] Public shop/category/product handlers.
- [x] Cart create/add/update/remove/clear.
- [x] Guest cart identity.
- [x] Order creation transaction.
- [x] Stock deduction and restoration.
- [x] Guest order token access.
- [x] Order cancellation rules.
- [x] Admin status transitions.
- [x] Admin CRUD shop isolation.
- [x] Admin manual payment collection ledger.
- [x] Admin inquiry status audit logging.
- [x] Super-admin role checks.
- [x] Uptime helper success and structured failure paths.

Frontend tests:

- [x] API client normalization tests.
- [x] Auth provider/store behavior.
- [x] Cart store behavior.
- [x] Checkout validation.
- [x] Admin forms validation.
- [x] Basic route smoke tests.

End-to-end tests:

- [x] Seed local database.
- [x] Visit shop homepage.
- [x] Add product to cart.
- [x] Checkout as guest.
- [x] View guest order detail.
- [x] Login customer.
- [x] Checkout as logged-in customer.
- [x] Admin updates order status.
- [x] Admin marks manual payment collected.
- [x] Customer sees status update.
- [x] Admin product CRUD.
- [x] Admin settings affect checkout.
  - Verified locally with `backend/scripts/smoke_mvp_api.sh` against the
    migrated/seeded Postgres database and backend running with
    `DEV_AUTH_ENABLED=true`. The smoke now also exercises admin manual payment
    collection and requires a persisted payment ledger ID.

Minimum recurring verification:

- [x] `git diff --check`
- [x] backend `go test ./...`
- [x] backend Docker image build.
- [x] frontend `npm run lint`
- [x] frontend `npm run build`
- [x] CI workflow for backend, frontend, and dependency vulnerability checks.
  - CI now also runs `backend/scripts/test_check_uptime.sh` and
    `backend/scripts/test_run_retention.sh` so operational helper regressions
    fail before deployment.
- [x] browser smoke test for core flows

## Phase 7 - Deployment Readiness

### Backend Deployment

- [ ] Railway or equivalent service configured.
- [ ] Production Postgres configured.
- [x] Migrations run safely in production.
- [ ] Firebase Admin credentials configured as secret.
  - Prepared `backend/scripts/verify_launch_readiness.sh` to fail closed unless
    production provider confirmations, production database checks, secure
    PostgreSQL `sslmode`, and live health checks are supplied. Backend runtime
    config also rejects production `DATABASE_URL` values without
    `sslmode=require`, `sslmode=verify-ca`, or `sslmode=verify-full`, and
    production startup exits if the Firebase Admin verifier cannot initialize.
    Launch readiness also verifies production `schema_migrations` versions and
    checksums against `backend/migrations`.
    Use `docs/launch-evidence-template.md` to capture final provider evidence
    before checking live deployment items. Added
    `backend/.env.production.example` as the provider-secret checklist.
- [x] Explicit CORS origins configured.
- [x] Health check enabled.
- [x] Logs structured and searchable.
- [x] Backend HTTP server has explicit read-header, read, write, and idle
  timeouts with provider env overrides.
- [x] Rollback path documented.

### Frontend Deployment

- [ ] Vercel project configured.
- [ ] `NEXT_PUBLIC_API_URL` points to production backend.
- [ ] Firebase web config configured.
  - Hosted frontend builds now fail closed when preview/production API URL or
    Firebase public config is missing, placeholder, or insecure. Vercel uses
    `VERCEL_ENV`; equivalent hosts should set `REQUIRE_FRONTEND_HOSTED_ENV=true`.
    The build guard requires `NEXT_PUBLIC_API_URL` to use HTTPS, point at the
    backend `/api` base, and avoid local/private hosts.
- [x] Build command succeeds.
- [ ] Preview environment works.
- [ ] Production domain configured.
  - Prepared `backend/scripts/verify_launch_readiness.sh` to verify production
    and preview health URLs, `NEXT_PUBLIC_API_URL`, and Firebase web config
    environment values before launch. It also verifies required frontend
    security headers, sends live CORS preflights from the production and preview
    frontend origins to the backend health endpoint, and requires a distinct
    preview URL before checking each active shop page on the production
    storefront domain. Added
    `frontend/.env.production.example` as the frontend provider environment
    checklist. Frontend `/health` now exposes non-secret public API/Firebase
    config so launch readiness can verify production and preview wiring.

### Observability

- [x] Error tracking for frontend.
- [x] Error tracking or structured alerting for backend.
- [ ] Uptime monitor for frontend and backend health.
  - Prepared repo-side frontend `/health` route and
    `backend/scripts/check_uptime.sh`; production monitor remains unchecked
    until configured against live frontend/backend URLs. The uptime helper now
    validates expected frontend/backend health JSON payloads, emits structured
    JSON alert events for HTTP failures, invalid payloads, and curl/network
    failures, and is covered by a focused shell test. Launch readiness
    verification also requires
    `UPTIME_MONITOR_CONFIGURED=true`.
- [x] Basic dashboard for error rate and order creation failures.
- [x] Manual incident checklist.

### Launch Checklist

- [ ] First super-admin can login.
  - V1 does not require a separate production super-admin dashboard; the launch
    proof is a verified `super_admin` token plus access to the deployed
    `/api/super-admin/shops` API and documented bootstrap/assignment scripts.
- [ ] Shop admins can login.
  - Launch readiness verification now requires live `SUPER_ADMIN_ID_TOKEN` and
    comma-separated `SHOP_ADMIN_ID_TOKENS` values, verifies them through the
    deployed `/api/auth/verify-token`, confirms access to
    `/api/super-admin/shops` and `/api/admin/settings`, checks that the
    super-admin API returns the exact active production shop slugs, and requires
    at least one verified shop-admin token for every active production shop.
- [ ] Shops configured with real names, contacts, addresses, pickup hours, and
  delivery pincodes.
  - Launch readiness verification now checks each active production shop through
    `/api/shops/:slug`, `/api/shops/:slug/products`, and the deployed
    `/<shop-slug>` storefront page. It also validates launch shop contact
    numbers and each configured serviceable pincode directly from production
    data.
- [ ] Product images and descriptions are production quality.
  - Prepared `backend/scripts/verify_launch_readiness.sh` to query production
    Postgres for super-admins, assigned shop admins, configured active shops,
    validly priced non-placeholder active products, and reachable public HTTPS
    image URLs without non-HTTPS redirects for every image attached to each
    active product.
- [x] Test order placed for each shop.
- [x] Admin order workflow tested for each shop.
  - Verified for seeded `green-grocery` and `paper-trail` shops with
    `backend/scripts/smoke_mvp_api.sh`; each shop's own admin token moved a
    logged-in delivery order through `confirmed`, `processing`, `shipped`,
    `out_for_delivery`, and `delivered`, and the customer order detail reflected
    each status.
- [x] Privacy/terms/refund pages visible.
- [ ] Backups enabled.
  - Prepared `backend/scripts/backup_postgres.sh` and
    `backend/scripts/verify_restore.sh`; production managed backups remain
    unchecked until enabled and restore-drilled against production
    infrastructure. Launch readiness verification requires
    `BACKUPS_ENABLED_CONFIRMED=true` and `BACKUP_RESTORE_DRILL_CONFIRMED=true`.
    Backup helper output is written with owner-only permissions because dumps
    contain production customer and order data.
- [x] Secrets verified not committed.

## Phase 8 - Post-MVP Enhancements

Deferred outside the MVP unless the user explicitly changes scope. These are
tracked here so they are not accidentally built before the production MVP
launch gate is satisfied:

- Deferred: Paytm payment gateway.
- Deferred: UPI QR/manual UPI confirmation.
- Deferred: Coupons/promotions.
  - Removed disabled promo-code UI from cart summary so customers do not see a
    non-MVP feature during launch.
- Deferred: Product variants.
- Deferred: CSV product import/export.
- Deferred: Reviews/ratings.
- Deferred: Automated WhatsApp/SMS/email notifications.
- Deferred: Analytics and trend summaries.
- Deferred: Pan-India delivery integration.
- Deferred: Custom domains.
- Deferred: Hindi/Kannada i18n.
