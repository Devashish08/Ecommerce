# Ecommerce Implementation TODO

Last audited: 2026-05-31

Use `.agents/architecture.md` as the source of truth. The archived
`.agents/claude_plan.md` and `.agents/codex_plan.md` are references only.

## Current Code Status

Completed or mostly present:

- Next.js frontend app exists with App Router routes for storefront, checkout,
  auth, account, and admin.
- Go backend exists with Gin router, PostgreSQL migrations, Firebase auth
  service, middleware, public shop APIs, cart/order APIs, account APIs, admin
  APIs, and super-admin APIs.
- PostgreSQL schema exists for shops, users, categories, products, carts,
  orders, addresses, wishlists, and inquiries.
- Frontend build passes.
- Frontend lint currently reports warnings only.
- Backend compiles with `go test ./...` when run through Docker Go image.

Known blockers:

- Auth store is not initialized globally; only admin layout calls `initAuth`.
- Public backend response shapes do not match frontend API assumptions.
- Cart page passes product IDs into cart item update/remove calls.
- Frontend calls `/admin/upload-image`, but backend does not expose that route.
- Super-admin APIs exist, but there is no super-admin UI or first-user
  bootstrap path.
- Account order links point to `/account/orders/:id`, but that route is absent.
- Frontend delivery-fee total and backend saved order total can disagree.
- Docker Compose uses Postgres port `5433`, but backend example env uses `5432`.
- No backend tests exist.
- No seed data or bootstrap script exists.
- No production deployment/configuration checklist exists.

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
- [ ] Verify login, register, account, checkout, and admin auth states after
  full page refresh.

Acceptance:

- [x] `/auth/login` renders instead of staying in loading state.
- [x] `/account` redirects unauthenticated users to login.
- [ ] Logged-in user survives refresh.
- [ ] Admin gate still works.

### Normalize API Response Shapes

- [x] Update frontend API client so public categories unwrap from
  `data.categories`.
- [x] Update public product list/search client so products unwrap from
  `data.products` and pagination from `data.pagination`.
- [x] Pick one frontend type shape: `PaginatedResponse<T>` should use either
  `items` or `products`, not both.
- [x] Update shop home/category/product related-product loading accordingly.
- [ ] Update any admin endpoints that assume pagination when backend returns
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
- [ ] Verify optimistic updates rollback correctly.
- [x] Verify `clearCart` behavior does not erase shop context unexpectedly during
  checkout redirects.

Acceptance:

- [x] Add item to cart.
- [x] Increase/decrease quantity.
- [x] Remove item.
- [ ] Clear cart.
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

- [ ] Account order detail link does not 404.
- [x] Guest order confirmation/detail works after checkout.
- [ ] Logged-in order history links work.

## Phase 3 - Complete Product/Admin MVP

### Image Upload

- [x] Choose Cloudinary signed upload or backend upload proxy.
- [x] Add required environment variables.
- [ ] If signed upload:
  - [ ] Add backend endpoint to create signed upload params.
  - [ ] Restrict to authenticated shop admins.
  - [ ] Upload directly from frontend to Cloudinary.
  - [ ] Store returned secure URL in product/category image fields.
- [ ] If backend proxy:
  - [x] Add multipart route.
  - [x] Validate MIME type and extension.
  - [x] Enforce max file size.
  - [x] Stream upload to provider.
  - [x] Return provider URL and public ID.
- [x] Remove frontend calls to missing endpoints.
- [x] Add user-visible error messages.

Acceptance:

- [ ] Product image upload works.
- [ ] Category image upload works.
- [ ] Oversized/invalid files fail safely.
- [ ] Uploaded images render in storefront and admin.

### Product Management

- [x] Add admin product detail fetch by ID or make edit page use a reliable
  endpoint instead of fetching a list and searching client-side.
- [x] Add backend filtering for admin products: search, category, low stock,
  active/inactive.
- [x] Add pagination for admin product list if needed.
- [x] Validate slugs, prices, compare prices, stock, threshold, and category
  ownership.
- [x] Decide whether deleting product hard-deletes or deactivates when it has
  order history.
- [ ] Add product policy/warranty fields if required for launch.

Acceptance:

- [ ] Create product.
- [ ] Edit product.
- [ ] Deactivate/delete product safely.
- [ ] Product appears in correct shop only.
- [ ] Product with no stock behaves as configured.

### Category Management

- [x] Validate category slug uniqueness per shop.
- [x] Validate parent category belongs to same shop.
- [x] Prevent unsafe category delete when products still reference it, or use
  clear documented behavior.
- [x] Add sorting/order controls if needed for shop homepage.

Acceptance:

- [ ] Create/edit/delete category.
- [ ] Storefront category pages reflect changes.

### Order Management

- [x] Review allowed status transitions against architecture.
- [x] Ensure admin cancellation restores stock once.
- [ ] Add payment collection state for COD and pay-at-store.
- [ ] Add printable order/packing slip view that includes shop/customer/order
  details.
- [ ] Ensure customer order timeline matches pickup vs delivery flows.
- [x] Add backend tests for status transitions.

Acceptance:

- [ ] Admin can move pickup order through ready/delivered.
- [ ] Admin can move delivery order through shipped/out-for-delivery/delivered.
- [ ] Invalid transitions are blocked.
- [ ] Customer sees updated status.

### Shop Settings

- [x] Validate WhatsApp number.
- [x] Validate pincode list.
- [x] Validate delivery charge/free-delivery numeric inputs.
- [x] Ensure disabled delivery/pickup options are not selectable in checkout.
- [ ] Add shop public branding fields if needed: logo, banner, short
  description.

Acceptance:

- [ ] Settings save.
- [ ] Storefront reflects pickup/delivery/contact changes.
- [ ] Checkout respects changed settings.

### Super Admin

- [x] Add a bootstrap script or documented command to promote the first
  super-admin by Firebase UID/email/phone.
- [x] Build super-admin UI, or explicitly document that v1 uses DB/script for
  shop setup.
- [ ] If UI is built:
  - [ ] shop list,
  - [ ] create/edit shop,
  - [ ] activate/deactivate shop,
  - [ ] user list,
  - [ ] assign/remove shop admin.
- [ ] Ensure super-admin cannot accidentally lose the last super-admin account.

Acceptance:

- [ ] A fresh environment can create the first shop and shop admin.
- [ ] Shop admin can login and manage only assigned shop.

## Phase 4 - Customer MVP Completion

### Storefront

- [ ] Replace generic landing copy with product-accurate copy or keep `/` as a
  simple hidden/directory page.
- [ ] Ensure `/<shop>` is the primary customer entry point.
- [ ] Add actual shop identity: name, contact, address, logo/banner if available.
- [ ] Add SEO metadata for shop and product pages.
- [ ] Add robust empty/error/loading states.
- [ ] Verify responsive layout on common mobile widths.

### Product Detail

- [ ] Display category, SKU, stock, policy/warranty text, and attributes.
- [ ] Avoid using `window.location` directly during render.
- [ ] Add share/copy success feedback.
- [ ] Add wishlist state feedback.
- [ ] Make WhatsApp inquiry link safe when shop number is absent.

### Checkout

- [ ] For logged-in users, optionally load saved addresses.
- [ ] Allow selecting saved address.
- [ ] Keep guest checkout path fast.
- [ ] Confirm order notes are saved.
- [ ] Confirm product-level special instructions are either persisted or removed
  from UI if unsupported.
- [ ] Add final confirmation/terms acknowledgement if required.

### Account

- [ ] Fix order detail route.
- [ ] Make wishlist add-to-cart use the product's own shop, not only current
  shop context.
- [ ] Add address validation consistency with backend.
- [ ] Add profile email validation.

### Policies and Support

- [ ] Add Terms page.
- [ ] Add Privacy page.
- [ ] Add Refund/Return page.
- [ ] Add Contact/Support page or shop-specific support section.
- [ ] Ensure policy pages are linked from storefront footer.

Acceptance:

- [ ] Guest customer can place and view an order.
- [ ] Logged-in customer can place and view order history.
- [ ] Customer can cancel eligible order.
- [ ] Customer cannot cancel ineligible order.

## Phase 5 - Security and Production Hardening

### Backend Security

- [ ] Add tests for auth middleware.
- [ ] Add tests for shop-admin isolation.
- [ ] Add tests for super-admin role checks.
- [ ] Ensure no endpoint trusts client-supplied `shop_id`.
- [ ] Ensure production mode hides DB/internal error details.
- [ ] Ensure all ID params are validated as UUIDs where applicable.
- [ ] Validate all request bodies using shared helpers.
- [ ] Add request size limits.
- [ ] Add stricter rate limits for auth, checkout, inquiry, and upload.
- [ ] Consider persistent/distributed rate limiting before multi-instance
  production.
- [ ] Add audit logs for admin product/category/order/settings changes.
- [ ] Add audit logs for super-admin shop/user assignment changes.
- [ ] Avoid logging PII and tokens.

### Frontend Security

- [ ] Keep Firebase config public-only; no service account in frontend.
- [ ] Add safe handling for user-provided image URLs.
- [ ] Add security headers through Next/Vercel config.
- [ ] Avoid injecting HTML from product descriptions unless sanitized.
- [ ] Confirm no secrets are committed.
- [ ] Confirm localStorage guest tokens are only used for intended order access.

### Data and Compliance

- [ ] Decide data retention for guest order tokens and PII.
- [ ] Add backup policy for PostgreSQL.
- [ ] Add restore procedure.
- [ ] Add admin process for deleting/deactivating customer data if required.
- [ ] Add privacy policy text that matches actual data collection.

Acceptance:

- [ ] Unauthorized requests fail.
- [ ] Shop admin cannot access another shop by changing IDs.
- [ ] Production config fails closed on missing critical secrets.
- [ ] Audit logs exist for important admin mutations.

## Phase 6 - Tests

Backend tests:

- [ ] Config loading.
- [ ] Validation helpers.
- [ ] Firebase auth service with mocked verifier.
- [ ] Auth middleware.
- [ ] Shop-admin middleware.
- [ ] Public shop/category/product handlers.
- [ ] Cart create/add/update/remove/clear.
- [ ] Guest cart identity.
- [ ] Order creation transaction.
- [ ] Stock deduction and restoration.
- [ ] Guest order token access.
- [ ] Order cancellation rules.
- [ ] Admin status transitions.
- [ ] Admin CRUD shop isolation.
- [ ] Super-admin role checks.

Frontend tests:

- [ ] API client normalization tests.
- [ ] Auth provider/store behavior.
- [ ] Cart store behavior.
- [ ] Checkout validation.
- [ ] Admin forms validation.
- [ ] Basic route smoke tests.

End-to-end tests:

- [ ] Seed local database.
- [ ] Visit shop homepage.
- [ ] Add product to cart.
- [ ] Checkout as guest.
- [ ] View guest order detail.
- [ ] Login customer.
- [ ] Checkout as logged-in customer.
- [ ] Admin updates order status.
- [ ] Customer sees status update.
- [ ] Admin product CRUD.
- [ ] Admin settings affect checkout.

Minimum recurring verification:

- [ ] `git diff --check`
- [ ] backend `go test ./...`
- [ ] frontend `npm run lint`
- [ ] frontend `npm run build`
- [ ] browser smoke test for core flows

## Phase 7 - Deployment Readiness

### Backend Deployment

- [ ] Railway or equivalent service configured.
- [ ] Production Postgres configured.
- [ ] Migrations run safely in production.
- [ ] Firebase Admin credentials configured as secret.
- [ ] Explicit CORS origins configured.
- [ ] Health check enabled.
- [ ] Logs structured and searchable.
- [ ] Rollback path documented.

### Frontend Deployment

- [ ] Vercel project configured.
- [ ] `NEXT_PUBLIC_API_URL` points to production backend.
- [ ] Firebase web config configured.
- [ ] Build command succeeds.
- [ ] Preview environment works.
- [ ] Production domain configured.

### Observability

- [ ] Error tracking for frontend.
- [ ] Error tracking or structured alerting for backend.
- [ ] Uptime monitor for frontend and backend health.
- [ ] Basic dashboard for error rate and order creation failures.
- [ ] Manual incident checklist.

### Launch Checklist

- [ ] First super-admin can login.
- [ ] Shop admins can login.
- [ ] Shops configured with real names, contacts, addresses, pickup hours, and
  delivery pincodes.
- [ ] Product images and descriptions are production quality.
- [ ] Test order placed for each shop.
- [ ] Admin order workflow tested for each shop.
- [ ] Privacy/terms/refund pages visible.
- [ ] Backups enabled.
- [ ] Secrets verified not committed.

## Phase 8 - Post-MVP Enhancements

Only start after MVP launch criteria pass:

- [ ] Paytm payment gateway.
- [ ] UPI QR/manual UPI confirmation.
- [ ] Coupons/promotions.
- [ ] Product variants.
- [ ] CSV product import/export.
- [ ] Reviews/ratings.
- [ ] Automated WhatsApp/SMS/email notifications.
- [ ] Analytics and trend summaries.
- [ ] Pan-India delivery integration.
- [ ] Custom domains.
- [ ] Hindi/Kannada i18n.
