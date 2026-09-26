# Multi-Shop Ecommerce MVP

This repo contains a production-oriented multi-shop ecommerce MVP:

- `backend/`: Go, Gin, PostgreSQL, Firebase Admin auth, migrations, and REST APIs.
- `frontend/`: Next.js App Router storefront, account, checkout, and admin UI.
- `.agents/architecture.md`: governing architecture and product source of truth.
- `.agents/implementation.md`: phase-by-phase implementation checklist.
- `.agents/goal.md`: Codex goal contract for completing the MVP.

## Local Prerequisites

- Docker and Docker Compose for PostgreSQL.
- `psql` on the host for migrations and seed scripts.
- Go 1.25.10 or a patched Docker Go image for backend commands.
- Node.js compatible with Next.js 16 and npm for the frontend.
- Firebase project config for frontend auth.
- Firebase Admin credentials for protected backend routes.
- Cloudinary credentials for admin product/category image upload.

## Environment Files

Do not commit real secrets.

Backend:

```bash
cp backend/.env.example backend/.env
```

The default `DATABASE_URL` uses host port `55433` because `docker-compose.yml`
publishes Postgres as `55433:5432`.

If `55433` is already in use on your machine, start compose with another host
port and mirror it in `backend/.env`:

```bash
POSTGRES_HOST_PORT=55434 docker compose up -d
DATABASE_URL=postgres://postgres:postgres@localhost:55434/ecommerce?sslmode=disable
```

Frontend:

```bash
cp frontend/.env.local.example frontend/.env.local
```

Set `NEXT_PUBLIC_API_URL=http://localhost:8080/api` for local backend access and
fill the Firebase web-app values from your Firebase project.

For admin image upload, set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
`CLOUDINARY_API_SECRET` in `backend/.env`. Uploaded images are stored under
`CLOUDINARY_UPLOAD_FOLDER/<shop-id>`.

## Local Setup

Start Postgres:

```bash
docker compose up -d
```

Load backend env and run migrations:

```bash
set -a
source backend/.env
set +a
./backend/scripts/migrate_psql.sh
```

The migration script records applied SQL files in `schema_migrations`, verifies
checksums on reruns, and applies only pending files. If you are upgrading an
older local database that was migrated before tracking existed, first verify the
schema manually, then run:

```bash
MIGRATIONS_BASELINE_EXISTING=1 ./backend/scripts/migrate_psql.sh
```

Seed local development data:

```bash
SUPER_ADMIN_FIREBASE_UID=<your-firebase-uid> ./backend/scripts/seed_dev.sh
```

Optional seed variables:

- `SUPER_ADMIN_EMAIL`
- `SUPER_ADMIN_NAME`
- `SHOP_ADMIN_FIREBASE_UID`
- `SHOP_ADMIN_EMAIL`
- `SHOP_ADMIN_NAME`
- `SECOND_SHOP_ADMIN_FIREBASE_UID`
- `SECOND_SHOP_ADMIN_EMAIL`
- `SECOND_SHOP_ADMIN_NAME`

Run backend:

```bash
cd backend
set -a
source .env
set +a
go run ./cmd/server
```

For local API smoke tests without real Firebase credentials, run the backend
with `DEV_AUTH_ENABLED=true`. This mode accepts only `dev:` bearer tokens and
is rejected by config when `ENV=production`.

```bash
cd backend
set -a
source .env
set +a
DEV_AUTH_ENABLED=true go run ./cmd/server
```

If local Go is unavailable, use Docker from the repo root:

```bash
docker run --rm -v "$PWD":/app -w /app/backend golang:1.25.10 go test ./...
```

Run frontend:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

## Main Local Routes

- Storefront: `http://localhost:3000/green-grocery`
- Storefront category: `http://localhost:3000/green-grocery/category/all`
- Cart: `http://localhost:3000/green-grocery/cart`
- Checkout: `http://localhost:3000/green-grocery/checkout`
- Account: `http://localhost:3000/account`
- Admin: `http://localhost:3000/admin`

## Verification Commands

```bash
docker compose up -d
./backend/scripts/migrate_psql.sh
./backend/scripts/seed_dev.sh
go -C backend vet ./...
go -C backend test ./...
docker build -f backend/Dockerfile -t ecommerce-api:local .
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run typecheck
npm --prefix frontend run build
bash scripts/test_dependency_workflow.sh
bash scripts/test_frontend_hosted_env_guard.sh
bash scripts/check_deployment_manifests.sh
bash scripts/check_dependency_vulnerabilities.sh
```

The GitHub Actions workflow in `.github/workflows/ci.yml` runs backend tests,
backend container build, frontend lint/tests/build, and dependency
vulnerability checks for pushes and pull requests.

Use the Go toolchain specified in `backend/go.mod` and Node 24 LTS, as specified
in `frontend/package.json`. The vulnerability check uses an installed
`govulncheck` or downloads its pinned version through `go run`; network access
is required for advisory data and dependency installation. The workflow guard
tests use Python 3, Git, jq, Bash, and the installed frontend dependencies.

Authenticated local MVP API smoke, with the backend already running in
development mode with `DEV_AUTH_ENABLED=true`:

```bash
./backend/scripts/smoke_mvp_api.sh
```

This smoke verifies dev customer login, logged-in checkout, per-shop admin
login for both seeded shops, full delivery order status workflow through
`delivered`, customer order status visibility, admin product CRUD, and checkout
totals from admin shop settings.

## Production Runbooks

- `docs/deployment-runbook.md`: backend/frontend deployment, migration,
  bootstrap, rollback, and launch gates.
- `docs/production-operations.md`: backups, restore, retention, and customer
  data handling.
- `docs/incident-checklist.md`: first-response checklist for production
  incidents.

## Generated Local Artifacts

`frontend/node_modules/`, `frontend/.next/`, local `.env` files, logs, and cache
folders are ignored. They can remain in the worktree during development and may
be deleted locally whenever a clean rebuild is needed.
