# Architecture

One installation serves several small shops. Each shop has its own storefront
under `/<shop-slug>`, its own products, orders, settings and administrators.
Customers order from a phone, as a guest or signed in, and pay the shop
directly: cash on delivery, payment at the store, or a UPI transfer to the
shop's own UPI address. There is no payment gateway.

## Parts

| Part | Technology | Hosted on |
|---|---|---|
| Storefront, account pages and admin UI (`frontend/`) | Next.js App Router, React, Tailwind, next-intl | Render, one free web service; the site and the API run in one container |
| API (`backend/`) | Go, Gin, `database/sql` with pgx, embedded SQL migrations | The same Render service and container as the site |
| Database | PostgreSQL | Supabase, used only as a database |
| Sign-in | Firebase Authentication (ID tokens checked by the API) | Firebase |
| Product and category pictures | Cloudinary (signed upload through the API) | Cloudinary |
| Timed jobs | Supabase Cron calls an API endpoint (`deploy/supabase-timed-call.sql`) | Supabase |
| Nightly database copy | A scheduled GitHub Actions workflow (`deploy/nightly-copy.workflow.yml`), stored as a workflow artifact | A private GitHub repository |

The root `Dockerfile` builds the one image, `render.yaml` describes the Render
service, and `deploy/start.mjs` starts the API beside the site.

The browser calls `/api` on the site's own address, and the site passes that
request to the API in the same container. Server-rendered pages call the API on
`127.0.0.1` (`API_INTERNAL_URL`). A deployment with a separate API address
instead sets the full API address as `NEXT_PUBLIC_API_URL`, and the browser
talks to the API directly over HTTPS with CORS.

## Backend

### Layout

```
backend/
  cmd/server/           process start: config, database, migrations, router
  internal/config/      environment variables, validated at start
  internal/database/    connection pool
  internal/auth/        Firebase token verification, development tokens
  internal/middleware/  auth, shop scoping, rate limits, body size, request log, metrics
  internal/httpapi/     response envelope, typed errors, redaction
  internal/api/         handlers, one file per resource
  migrations/           numbered SQL files, embedded and applied at start
  scripts/              migration, seed, backup, retention and live API test scripts
```

### Rules that hold everywhere

- **Raw SQL, no ORM.** Every statement is in the handler file that uses it.
- **One transaction per change.** `withTx` (`internal/api/tx.go`) runs the work
  and the audit row together; a change without its audit row cannot commit.
- **Typed errors.** A handler returns `httpapi.Error` values and
  `httpapi.Respond` writes them. A database failure is a 500, never a 404 or an
  empty success. In production the `details` of an error are not sent.
- **Money is integer paise.** No floating point reaches the database.
- **Shop isolation.** Public routes take the shop from the URL slug. Admin
  routes take it from the signed-in user's `shop_users` row
  (`RequireShopAdmin`), never from the request, and every admin statement
  filters by that shop id.
- **No background work in the process.** The free service sleeps without
  requests and can restart at any time, so anything timed is an endpoint that
  a scheduler calls (`POST /api/internal/jobs/...`, guarded by `JOBS_TOKEN`).

### Roles

`customer`, `shop_admin` (linked to one shop through `shop_users`) and
`super_admin` (creates shops and assigns administrators). A `super_admin` can
also work in the admin area of any active shop: the platform page opens a shop,
the site sends its id in the header `X-Admin-Shop-Id` with each `/api/admin`
request, and the audit log records the `super_admin` as the actor. The API
ignores that header for every other role. A guest has no user
row: a guest cart is keyed by a random `X-Session-Id`, and a guest order is
read back with a token whose hash is stored on the order.

### Orders

Order rules are in two files.

- `order_create.go` places an order in one transaction: lock the cart, check
  that the cart is what the customer reviewed (`expected_cart`), check that the
  shop takes orders (pause, UPI), check the guest limit, deduct stock in
  product-id order, insert the order and its items, empty the cart.
- `order_lifecycle.go` holds the statuses, the one forward step per status and
  delivery method, who may cancel, which statuses return stock, and the stock
  return itself (same lock order as the deduction).

```
pickup:   pending → confirmed → processing → ready → delivered
delivery: pending → confirmed → processing → shipped → out_for_delivery → delivered
cancelled      from pending, confirmed or processing (customer or shop), or by the expiry job
not_collected  from ready (pickup) or out_for_delivery (delivery), by the shop
```

`cancelled` and `not_collected` end the order and return its stock.
`orders.cancel_reason` records `customer`, `shop` or `expired`.

**Safe retry.** The client sends an `Idempotency-Key` header with each order.
Only the SHA-256 of the key is stored, with a unique index per shop. A second
request with the same key answers with the stored order and `replayed: true`,
so a lost answer on a weak mobile connection cannot create a second order. A
guest's order token is derived from the key, so the replay returns the same
token.

**Guests.** Guest checkout has no phone verification. To bound the stock one
phone number can hold, a phone may have at most 2 unconfirmed guest orders per
shop, and the expiry job cancels unpaid guest orders that the shop did not
confirm within 24 hours. Known limit of this design: somebody who knows a phone
number can use up that number's 2 orders at one shop until the shop cancels
them or they expire.

### Shop settings

`shops.settings` is a JSON object with a fixed set of keys
(`shop_settings.go`). Each key has a normaliser and a public/private flag. A
save is a patch: an absent key is kept, a `null` removes the key, an unknown
key is an error, and the merged result is validated under a row lock. Public
keys are the only ones the storefront receives.

### Limits and logs

Rate limits are per client address and kept in memory, which is correct for
one instance, and a restart or a sleep empties them. Each request has an id, a structured log line
and, for admin and system changes, an `audit_logs` row.

## Frontend

### Routes

```
src/app/[locale]/                     language segment (en, hi, kn)
  page.tsx                            shop directory
  [shop]/                             one shop's storefront
    page.tsx, product/, category/, search/, cart/, checkout/, orders/, policies/, contact/
  account/                            signed-in customer pages
  admin/                              shop administration
  super-admin/                        shop and administrator management
  auth/                               sign-in and registration
  privacy/, terms/                    site-wide legal pages
```

English URLs have no prefix; Hindi and Kannada use `/hi/...` and `/kn/...`.
`src/proxy.ts` picks the language from the URL, then the `NEXT_LOCALE` cookie,
then the browser. Texts are in `messages/<language>/`, one file per area of
the app (`common`, `storefront`, `account`, `admin`); `src/i18n/messages.ts`
merges them, and a top-level key belongs to one file only. A key that is
missing in Hindi or Kannada falls back to English. Components import `Link`,
`useRouter`, `usePathname` and `redirect` from `@/i18n/navigation` so links
keep the language.

### Rendering

The shop layout, the shop home page, the category page and the product page
are rendered on the server from the public API and cached for 60 seconds
(`lib/serverApi.ts`), so a shared link opens with its content and a missing
shop, category or product is a real 404. A product list starts with the page
the server loaded and the browser loads the following pages
(`lib/productList.ts` holds the order and page size both sides use). Each such page is a thin server `page.tsx` plus a client view that takes
the server data as `initial*` props and can also load it itself. Cart, wishlist
and sign-in state are client state (zustand stores) because they belong to one
visitor.

Shop data reaches components through `useShop()`
(`components/shop/ShopContext.tsx`): the server-loaded copy first, and the
client store's refreshed copy once it exists.

### Shared rules

- `lib/orderStatus.ts` mirrors `order_lifecycle.go`; no page keeps its own list
  of statuses. `components/order/OrderStatusBadge.tsx` and
  `components/admin/OrderStatusSelect.tsx` are the only status UI.
- Dates are shown in Indian time on every device, with the month in the
  language of the page and Latin digits (`lib/utils.ts`, `lib/orderDate.ts`).
  Prices keep one form, `₹1,234`, in every language.
- Pictures go through `components/common/SafeImage.tsx`: a placeholder when a
  picture is missing or does not load, lazy loading, and for Cloudinary uploads
  a `srcset` with a copy at the shown width (`lib/imageUrl.ts`).
- The site, each shop and the admin area can be put on a phone's home screen.
  `app/manifests/[file]/route.ts` answers one web manifest for each
  (`lib/installManifest.ts`); there is no service worker and no offline mode.
- Colours, radii and shadows are tokens in `app/globals.css`. A shop theme
  changes the brand hue only, so text contrast stays the same.
- The storefront is built for phones first: 44 px controls, one always-visible
  search field, a cart bar fixed to the bottom of the screen, and a fixed
  action row on the product, cart and checkout pages.
- The admin area is built for a phone too: a bottom navigation with the four
  daily screens, lists as cards, and a count of orders that wait. While the
  admin area is open it asks for that count every 30 seconds and announces a
  new order with a message and a sound (`components/admin/usePendingOrderCount.ts`).

## Data model

| Table | Holds |
|---|---|
| `shops` | name, slug, contact data, `settings` JSON, active flag |
| `users`, `shop_users` | accounts and which shop an administrator manages (one shop per administrator) |
| `categories`, `products` | catalogue per shop; price and stock on the product |
| `carts`, `cart_items` | one open cart per shop and visitor (user or guest session) |
| `orders`, `order_items`, `order_counters` | orders with a per-shop running number; item rows keep the name and price at order time |
| `payments` | one row when the shop marks an order paid |
| `addresses`, `wishlists` | customer account data |
| `inquiries` | questions sent to a shop |
| `image_assets` | uploaded pictures and their owner shop |
| `audit_logs` | who changed what, with the request id |

## Tests

- Go unit tests use sqlmock with strict statement order (`go test ./...`).
- Live API suites (`backend/scripts/run_api_integration.py`) start the real
  server against an empty PostgreSQL database and exercise it over HTTP.
- Frontend tests use Vitest and Testing Library; they assert the shipped
  English texts.
- Browser tests (`frontend/e2e`, started by `scripts/run_e2e.py`) drive
  Chromium against the standalone site, the real API and PostgreSQL: guest and
  signed-in orders, the shop admin area, and the platform owner page. They sign
  in through `frontend/src/lib/devAuth.ts`, which reads a development token
  from the browser's local storage when the site was built with
  `NEXT_PUBLIC_DEV_AUTH=true`. No picture upload and no real Firebase sign-in
  is tested.
- CI (`.github/workflows/ci.yml`) runs all of these, the container build and a
  dependency vulnerability check.
