# Backend (Go + Gin + PostgreSQL)

## Local setup

1) Start Postgres:
- `docker compose up -d`

2) Set env:
- Copy `backend/.env.example` to `backend/.env` and fill values
- Export env vars (example):
  - `set -a && source backend/.env && set +a`
  - Note: in `ENV=production`, `CORS_ALLOW_ORIGINS` cannot be `*`

3) Run migrations:
- Apply using `psql`:
  - `./backend/scripts/migrate_psql.sh`

4) Run server:
- `go run ./cmd/server`

## API base
- `http://localhost:${PORT}/api`

## Guest sessions (important)
- Guest cart/order requests must include `X-Session-Id` (a UUID you generate once and store in localStorage).

## Guest orders access
- Guest order creation returns `guest_access_token`.
- To view/cancel a guest order later, send `X-Guest-Order-Token: <guest_access_token>` (or `?guest_token=...`).
- Alternatively, login with Firebase Phone OTP using the same phone number.
- If you view/cancel a guest order while logged in (same phone), the order is attached to your account for future `/api/orders` history.
