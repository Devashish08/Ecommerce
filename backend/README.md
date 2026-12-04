# Backend (Go + Gin + PostgreSQL)

## Local setup

1) Start Postgres:
- `docker compose up -d`
- Docker publishes Postgres on host port `55433`; keep
  `DATABASE_URL=postgres://postgres:postgres@localhost:55433/ecommerce?sslmode=disable`
  for the default local setup.
- If `55433` is busy, use `POSTGRES_HOST_PORT=55434 docker compose up -d` and
  set `DATABASE_URL` to the matching host port.

2) Set env:
- Copy `backend/.env.example` to `backend/.env` and fill values
- Export env vars (example):
  - `set -a && source backend/.env && set +a`
  - Note: in `ENV=production`, `CORS_ALLOW_ORIGINS` cannot be `*`

3) Run migrations:
- Apply using `psql`:
  - `./backend/scripts/migrate_psql.sh`
- The script records applied files in `schema_migrations`, verifies checksums,
  and skips already-applied migrations.
- The API also embeds these same SQL files and applies them before accepting
  HTTP requests. The script and API share one PostgreSQL advisory transaction
  lock across history validation and application. A failed migration rolls back
  the batch and prevents startup. Startup has a two-minute migration deadline.
- Applied history must be a checksum-valid ordered prefix of the embedded files.
  Unknown versions or gaps fail closed. An older binary cannot restart against
  newer migration history; rollback requires a compatible migration manifest.
- For an older local database that was migrated before tracking existed, verify
  the schema first, then run:
  - `MIGRATIONS_BASELINE_EXISTING=1 ./backend/scripts/migrate_psql.sh`

4) Seed local development data:
- `SUPER_ADMIN_FIREBASE_UID=<your-firebase-uid> ./backend/scripts/seed_dev.sh`
- If no UID is provided, the script creates placeholder dev users and public
  sample shop data only. Protected admin access requires the seeded Firebase UID
  to match the Firebase token UID.
- Requires `python3` and `psql`. The script refuses production/unknown `ENV`
  values and non-local database URLs before invoking `psql`. Only explicit
  `postgres://` or `postgresql://` URLs to localhost, 127.0.0.1, or ::1 are
  allowed; connection host/service overrides are rejected. Set
  `ALLOW_UNSAFE_DEV_SEED=1` only to deliberately bypass this guard: seeding
  overwrites sample shops, products, and user roles at the target.

5) Promote the first production super admin:
- After the Firebase user exists, run:
  - `FIREBASE_UID=<firebase-uid> EMAIL=<email> PHONE=<phone> NAME="Admin Name" ./backend/scripts/promote_super_admin.sh`
- This command is idempotent and promotes the matching Firebase UID to
  `super_admin` without demoting any existing super admin.
- SQL errors stop the script with a non-zero exit status.
- V1 shop setup is API/script-driven: use the `/api/super-admin/*` endpoints
  with a super-admin token to create shops and assign shop admins.

6) Run server:
- `go run ./cmd/server`

7) Optional local authenticated smoke:
- Start the server with `DEV_AUTH_ENABLED=true` in development only:
  - `DEV_AUTH_ENABLED=true go run ./cmd/server`
- From the repo root, run:
  - `./backend/scripts/smoke_mvp_api.sh`
- This verifies dev customer login, logged-in checkout, per-shop admin login for
  both seeded shops, full delivery order status workflow through `delivered`,
  customer-visible status updates, admin product CRUD, and admin settings
  affecting checkout totals.
- `DEV_AUTH_ENABLED=true` is rejected when `ENV=production`.

## Authentication and request handling

- `ENV` accepts only `development`, `test`, or `production` (case-insensitive).
  An unset value warns and defaults to development; unknown values fail startup.
- Firebase requires `FIREBASE_PROJECT_ID`. The verifier only uses public signing
  keys to verify ID tokens and needs outbound HTTPS, but no ADC or service-account
  JSON. It does not perform revocation checks or other authenticated Admin RPCs.
  Adding such features requires a separate credentialed client.
- Optional authentication is optional only when Authorization is absent. Invalid
  tokens/headers return 401; verifier/database outages return 500. These failures
  never continue as guest requests.
- `/api/admin/*` works in one shop. For a `shop_admin` it is always the assigned
  shop. A `super_admin` names the shop in the header `X-Admin-Shop-Id` (a shop
  id) and then has the rights of that shop's administrator. Without the header
  the answer is 403 `SHOP_NOT_SELECTED`, for a value that is not a UUID 400, for
  an unknown shop 404, and for an inactive shop 403 `SHOP_INACTIVE`. The header
  is ignored for every other role. Each change is written to `audit_logs` with
  the super admin's user id and `actor_role = 'super_admin'`.
- Request bodies are limited to 1 MiB regardless of Content-Type. The admin image
  upload route retains its own 5 MiB file limit plus multipart overhead.
- Client request IDs must match `[A-Za-z0-9-]{1,64}`; other values are replaced.
  Production 5xx responses hide details; logs retain bounded, redacted causes
  with the request ID. Do not put request bodies or customer records in errors.
  Rate-limit alerts use `rate_limited` and warning severity, not paging severity.
- Public product detail, list, search and category responses include `category_id`
  (empty when absent). A missing SKU is returned as an empty string.

## Client IP and reverse proxies

By default no proxy is trusted, so forwarding headers cannot change the rate-limit
key. Set `TRUSTED_PROXIES` to comma-separated CIDRs for controlled immediate
proxies only; bare IPs and all-address `/0` ranges are rejected. Empty
`TRUSTED_PLATFORM` uses X-Forwarded-For, parsed from right to left. Alternatives
are `CF-Connecting-IP` and `X-Real-IP`; both still require a trusted peer CIDR.
This deliberately avoids Gin's unchecked TrustedPlatform shortcut.
See [Gin's proxy documentation](https://gin-gonic.com/en/docs/server-config/trusted-proxies/).

- **VPS with Caddy:** for a same-host proxy use
  `TRUSTED_PROXIES=127.0.0.1/32,::1/128` and empty `TRUSTED_PLATFORM`.
  Firewall the API port from public access; it currently listens on all
  interfaces. Caddy's `reverse_proxy` sets forwarding headers and ignores
  untrusted incoming ones by default. Container deployments must instead trust
  the controlled Caddy peer network, not all private networks.
  [Caddy header behavior](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#headers).
- **Cloudflare directly to origin:** use its maintained proxy CIDRs in
  `TRUSTED_PROXIES`, and `TRUSTED_PLATFORM=CF-Connecting-IP`. Restrict origin
  access to that path, keep the CIDRs updated, and account for any additional
  proxy or Workers before enabling trust.
  [Header rules](https://developers.cloudflare.com/fundamentals/reference/http-headers/),
  [IP ranges](https://www.cloudflare.com/ips/).
- **Site in front of the API in one container (Render):** every API request
  comes from the site on `127.0.0.1`. The root `Dockerfile` sets
  `TRUSTED_PROXIES=127.0.0.1/32`, so the API reads the visitor's address from a
  header. `render.yaml` leaves `TRUSTED_PLATFORM` empty: the API takes the last
  address of X-Forwarded-For, which the host's front end wrote and a visitor
  cannot forge. Render's pages do not say whether that entry is the visitor or
  one of its own machines; if it is a machine, visitors share rate limits. The
  first deployment checks the `client_ip` field of the API log, and names
  `CF-Connecting-IP` only when a forged value of that header does not reach
  the log (`docs/deployment-runbook.md`). Do not trust `/0` or guess provider
  CIDRs.

## API base
- `http://localhost:${PORT}/api`

## Health check
- `GET /api/health`

## Guest sessions (important)
- Guest cart/order requests must include `X-Session-Id` (a UUID you generate once and store in localStorage).
- After sign-in, send `POST /api/shops/:slug/cart/merge` with both the Firebase
  bearer token and the existing `X-Session-Id`. The transaction combines this
  shop's guest and user carts, caps each combined quantity at stock and 99,
  removes unavailable guest items, and consumes the guest cart. Retrying the
  request does not add those items again. The response is the current user cart;
  `merge_adjusted: true` means quantities or availability need customer review.
- Keep the guest session ID for other shops. Load the appropriate server cart
  after every auth change and when entering cart or checkout. Browser product
  snapshots are not authoritative cart data.

## Checkout review

### Order contact details

Startup applies migration `009_order_contact.sql` when needed. It adds
nullable `orders.contact_name` and `orders.contact_phone`; historical orders
are left unchanged, and older API versions may still insert NULL snapshots.

Order creation accepts `contact_name` and `contact_phone`. Each field uses the
first nonempty value from explicit contact input, the normalized delivery
address, then the guest details or signed-in profile. Every new order requires
a name of at most 120 Unicode characters and a valid Indian mobile number.
Phone input accepts the same local, leading-zero and +91 forms as other checkout
fields; storage uses ten digits. Missing or invalid contact returns 400
`VALIDATION_ERROR` before an order, stock change, or cart clear.

This tightens compatibility: an authenticated pickup request that previously
succeeded with an incomplete profile must now send the missing contact details.
The checkout UI must collect them, including for Google sign-in. Guest clients
must continue sending `guest_name` and `guest_phone`; these retain their access
semantics. A different `contact_phone` is a fulfillment contact, not an order
access credential, and does not change the user's login phone.

`GET /api/admin/orders`, `GET /api/admin/orders/:id` and dashboard `recent_orders`
add `customer_name`, `customer_phone` and `customer_email` (empty strings when
unavailable), retaining existing guest fields. Name/phone use the order snapshot,
then historical delivery/guest data, then the current user profile. New snapshots
survive profile edits and user deletion. Email comes from the current user via
a LEFT JOIN, and is empty for unlinked guests or deleted users. Valid legacy
mobile numbers are normalized to ten digits; other legacy values are preserved.
All reads remain shop-scoped. Frontend display/collection changes follow this
backend contract.

Run the contact regressions from the repository root against disposable local
PostgreSQL with all migrations, `seed_dev.sh` and development auth:

```sh
API_BASE_URL=http://localhost:18119/api DATABASE_URL='postgres://postgres:postgres@localhost:55499/ecommerce?sslmode=disable' python3 backend/scripts/test_order_contact_api.py
```

The credentials above are only the local Compose test defaults. The test refuses
remote API/database hosts and creates synthetic users, products and orders.

Repeating an admin status update to the order's current status returns success
with `already: true` and performs no writes. Cancellation restores stock only
on the first transition. Run `backend/scripts/test_order_cancel_api.py` with
the same local environment on a freshly started API to exercise eight parallel
cancellation retries, shop isolation and paid-order rejection.

### Cart snapshot

Order creation accepts optional `expected_cart` with `items` containing
`product_id`, `quantity`, and `unit_price` (paise), plus the displayed `total`
(paise, including delivery). The web checkout supplies it after refreshing its
cart and shop settings. A changed product, quantity, unit price or total returns
409 `CART_CHANGED` before creating an order or deducting stock. Refresh and ask
the customer to review; do not automatically retry the order. Existing clients
that omit this field retain their previous behavior.

The order transaction clears its cart. Clients must not send a second cart
DELETE after successful checkout, because that could remove newly added items.

### Order idempotency

Order creation accepts an optional `Idempotency-Key` header: 20 to 128
characters of letters, digits, `-` or `_`. Any other value returns 400
`VALIDATION_ERROR` before a statement runs. A client generates one key per
checkout attempt and repeats it when the outcome is unknown, for example after a
lost response. Migration `010_order_idempotency.sql` stores only the SHA-256 of
the key, unique per shop. If an order with that key exists, the API places no
new order, changes no stock or cart, and answers 200 with the stored order and
`replayed: true`. A guest order carries the same `guest_access_token` again: with
a key the token is derived from the shop and the key, not random. Only the signed-in
user may replay a user order, and only a request with the same key may replay a
guest order; any other request with that key gets 409 `IDEMPOTENCY_KEY_CONFLICT`.
Run `backend/scripts/test_order_idempotency_api.py` with the same local
environment as the other order suites.

Cart integration regressions require a disposable local PostgreSQL database,
all migrations, `seed_dev.sh`, and an API with development auth enabled:

```sh
API_BASE_URL=http://localhost:18119/api python3 backend/scripts/test_cart_api.py
```

Run from the repository root. The suite creates synthetic products, users,
carts and orders; dispose of the test database afterward. It refuses remote
API hosts and does not call Firebase.

## Guest order limit, expiry and cancel reason

Guest checkout has no phone verification, so a guest could reserve stock that
the shop never gets paid for. Two rules bound this; the numbers are the
constants `maxPendingGuestOrdersPerPhone` and `guestOrderExpiryHours` in
`internal/api/order_lifecycle.go`.

- **Limit.** A guest may have at most 2 orders with status `pending` per phone
  number per shop. The third answers 409 `GUEST_ORDER_LIMIT` with
  `details: {"limit": 2}` (details are hidden when `ENV=production`, like every
  error detail). The check runs inside the order transaction under a per-phone
  advisory lock, after the cart lock and the second idempotency lookup, so an
  idempotent replay is never refused. Signed-in users are not limited.
- **Expiry.** A guest order that is still `pending` and unpaid 24 hours after it
  was placed is cancelled and its stock returns. There is no timer in the
  service, because the free Render service sleeps without requests and can
  restart at any time. A scheduler (Supabase Cron) calls
  `POST /api/internal/jobs/expire-guest-orders` with the header `X-Jobs-Token`
  set to the value of `JOBS_TOKEN`. Without `JOBS_TOKEN` the route answers 404;
  a missing or wrong token answers 401. In production a `JOBS_TOKEN` shorter than
  32 characters stops the server at startup. The route has no rate limiter and
  needs no user. One call handles up to 50 orders, each in its own transaction,
  and answers `{"expired": n, "failed": m, "remaining": bool}`. `remaining` is true
  when the batch was full, so the scheduler may call again. A failed order is
  logged at error level with its id and is tried again by the next call. Each
  expiry writes an audit row with action `system.order.expire` and no actor.
- **Cancel reason.** Migration `011_order_cancel_reason.sql` adds
  `orders.cancel_reason`: `customer` (customer cancel), `shop` (shop admin sets the
  status to cancelled) or `expired` (the job). Every order response that has a
  `status` also has `cancel_reason`, which is `null` unless the order is cancelled.
  Orders cancelled before the column existed stay `null`.

Run `backend/scripts/test_order_expiry_api.py` with the same local environment as
the other order suites; `run_api_integration.py` gives the API and the suite a
fresh `JOBS_TOKEN`.

## Shop directory and fulfillment

`GET /api/shops` returns `{ "shops": [...] }` with active shops' `id`, `name`,
`slug`, and optional `city`, sorted by name. Addresses, contact numbers and
settings are omitted. The frontend root page uses this directory.

New shops explicitly enable pickup and disable delivery. Existing shops with
missing or malformed fulfillment flags cannot accept that fulfillment method;
configure them before taking orders. Home delivery requires at least one valid
six-digit `serviceable_pincodes` entry, and the customer's pincode must match.
An empty list no longer means delivery everywhere. Both the settings API and
checkout enforce this requirement.

The `settings` object in `PUT /api/admin/settings` and
`PUT /api/super-admin/shops/:id` is a patch. A key that is sent is set, a key
sent as `null` is removed, and a key that is not sent keeps its stored value.
A key that `internal/api/shop_settings.go` does not list is rejected with 400.
The rules that span keys run on the merged result.

## Product editing

Product creation accepts an optional `slug`. Without it, the API derives one
from the name or generates a `p-<random>` slug when no ASCII slug can be derived.
Product updates preserve the current URL when `slug` is omitted or empty.
A duplicate slug within the shop returns 409 `PRODUCT_SLUG_EXISTS`, including
when an inactive product owns that slug.

Stock edits must send `expected_stock` with the stock value originally loaded.
The update is atomic: a different current value returns 409
`PRODUCT_STOCK_CHANGED` without saving any product fields. Reload and review
before retrying. For older clients that omit this field, the submitted `stock`
is used as the expected value; unchanged-stock edits remain compatible, but
intentional stock changes require `expected_stock`.

## Shop controls

- **Pause orders.** The shop settings `orders_paused` (boolean) and
  `orders_paused_message` (text, at most 200 characters) are public. While
  `orders_paused` is true, `POST /api/shops/:slug/orders` answers 409
  `SHOP_ORDERS_PAUSED` with the message, or "This shop is not taking orders right
  now. Please try again later." when there is none. Browsing and carts stay open.
  The check runs inside the order transaction, after both idempotency lookups, so a
  replay of an order that was placed before the pause is still answered. It reads
  the shop row with a share lock, so an order that starts after the settings change
  commits sees the pause. `PUT /api/admin/settings` and `PUT /api/super-admin/shops/:id`
  set it like any other setting.
- **Manual UPI payment.** Payment method `upi` is valid for pickup and for delivery.
  The shop settings `upi_id` (a UPI address such as `name@bank`: trimmed, lower-cased,
  `^[a-z0-9._-]{2,256}@[a-z]{2,64}$`; send `null` to remove it) and `upi_payee_name`
  (text, at most 80 characters) are public, so the storefront can show where to pay.
  A `upi` order is refused with 400 `VALIDATION_ERROR` ("This shop does not accept UPI
  payments") when the shop has no `upi_id`; this is checked after the idempotency
  lookups too. The order starts with `payment_status` `pending`. The service calls no
  payment provider and takes no reference from the customer: the shop sees the money in
  its own UPI app and calls `PUT /api/admin/orders/:id/payment`, which writes a
  `payments` row with method `upi`. Migration `012_upi_and_not_collected.sql` widens the
  `orders.payment_method` and `payments.method` CHECK constraints.
- **Status `not_collected`.** The shop sets it with
  `PUT /api/admin/orders/:id/status`: a pickup order from `ready`, a delivery order
  from `out_for_delivery`, when the customer did not come or could not be reached.
  It is terminal. In one transaction the order's items return to stock, as for a cancel,
  and the usual `admin.order.status_update` audit row is written. A paid order cannot
  be marked `not_collected` (400 `STATUS_NOT_ALLOWED`), and a `not_collected` order
  cannot be marked paid. Customers cannot set it, and `POST /api/orders/:id/cancel` is
  unchanged. The rules live in `internal/api/order_lifecycle.go`
  (`orderStatusNotCollectedFrom`); the same migration widens the `orders.status` CHECK
  constraint. The dashboard revenue figures leave these orders out like cancelled ones,
  and `run_retention.sh` treats the status as final, like `delivered` and `cancelled`.
- **Quick stock change.** `PATCH /api/admin/products/:id/stock` takes exactly one of
  `{"stock": n}` (set, n from 0 to 2147483647) or `{"delta": n}` (add; n is not 0 and
  may be negative). Any other field, both fields or neither give 400 `VALIDATION_ERROR`.
  The product row of the shop is locked `FOR UPDATE` (404 `PRODUCT_NOT_FOUND` when it
  is not the shop's product), so an order that places in between is not overwritten. A
  delta that would take the stock below 0 gives 409 `INSUFFICIENT_STOCK` with the
  current stock in `details.stock`. The answer is `{"id", "stock"}`, and an audit row
  `admin.product.stock.update` records `{from, to}`.
- **Refund note.** The public shop setting `refund_policy_note` (text, at most 1000
  characters) holds the shop's own words on returns, refunds and cancellation. The
  storefront shows it on the shop's refund policy page.

Run `backend/scripts/test_shop_controls_api.py` with the same local environment as the
other order suites.

## PostgreSQL integration checks

The CI `api-integration` job starts PostgreSQL 16, applies and replays migrations,
seeds synthetic data, and runs every `backend/scripts/test_*_api.py` suite plus
`smoke_mvp_api.sh`. Each suite gets a fresh API process so rate-limit state does
not leak between suites. These checks use development auth, not real Firebase.

Before those API suites, CI runs the embedded migration lifecycle on the empty
database: replay, checksum rejection, failed-SQL rollback, concurrent starts,
cancellation, and startup refusal before HTTP listening. To run that check on
your own empty local test database, set `MIGRATIONS_TEST_DATABASE_URL` and run
`go test -v ./migrations -run TestPostgresMigrationLifecycle -count=1` in
`backend/`. The test rejects remote hosts and populated public schemas.

To run the same checks locally, create an empty disposable database and use:

```sh
API_BASE_URL=http://127.0.0.1:18119/api DATABASE_URL='postgres://postgres:postgres@localhost:55499/ecommerce_ci?sslmode=disable' python3 backend/scripts/run_api_integration.py
```

The runner requires local endpoints, an empty database and an unused API port.
It stops its own API processes but leaves synthetic database rows for inspection;
remove the disposable database or container after checking that nothing uses it.

## Order contacts and reporting

Signed-in checkout collects an order contact name and phone, including pickup
customers whose sign-in profile has no phone. Saved delivery addresses can be
selected separately. Admin order screens consume the API's `customer_*` fields.
Admin and customer order lists return `item_count` as the sum of item quantities;
they do not include full item details. Order timestamps use UTC RFC3339. Dashboard
day/week/month windows and admin date filters use `Asia/Kolkata` calendar dates.
Admin order screens and printed order dates show IST explicitly, independently
of the database session or browser timezone.

## Guest orders access
- Guest order creation returns `guest_access_token`.
- To view/cancel a guest order later, send `X-Guest-Order-Token: <guest_access_token>` (or `?guest_token=...`).
- Alternatively, where phone sign-in is turned on (it needs Firebase's paid plan; the site hides it otherwise), login with Firebase Phone OTP using the same phone number.
- If you view/cancel a guest order while logged in (same phone), the order is attached to your account for future `/api/orders` history.
