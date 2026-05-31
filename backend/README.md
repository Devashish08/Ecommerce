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
- For an older local database that was migrated before tracking existed, verify
  the schema first, then run:
  - `MIGRATIONS_BASELINE_EXISTING=1 ./backend/scripts/migrate_psql.sh`

4) Seed local development data:
- `SUPER_ADMIN_FIREBASE_UID=<your-firebase-uid> ./backend/scripts/seed_dev.sh`
- If no UID is provided, the script creates placeholder dev users and public
  sample shop data only. Protected admin access requires the seeded Firebase UID
  to match the Firebase token UID.

5) Promote the first production super admin:
- After the Firebase user exists, run:
  - `FIREBASE_UID=<firebase-uid> EMAIL=<email> PHONE=<phone> NAME="Admin Name" ./backend/scripts/promote_super_admin.sh`
- This command is idempotent and promotes the matching Firebase UID to
  `super_admin` without demoting any existing super admin.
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

## API base
- `http://localhost:${PORT}/api`

## Health check
- `GET /api/health`

## Guest sessions (important)
- Guest cart/order requests must include `X-Session-Id` (a UUID you generate once and store in localStorage).

## Guest orders access
- Guest order creation returns `guest_access_token`.
- To view/cancel a guest order later, send `X-Guest-Order-Token: <guest_access_token>` (or `?guest_token=...`).
- Alternatively, login with Firebase Phone OTP using the same phone number.
- If you view/cancel a guest order while logged in (same phone), the order is attached to your account for future `/api/orders` history.
