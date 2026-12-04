# Multi-shop ordering

One installation, several small shops. Each shop has a storefront at
`/<shop-slug>` where customers order from a phone for pickup or local
delivery, and an admin area where the shop manages products, stock and orders.
Customers pay the shop directly (cash on delivery, payment at the store, or
UPI to the shop's own address); there is no payment gateway. The storefront and
the admin area are available in English, Hindi and Kannada.

- `backend/` — Go API (Gin, PostgreSQL, Firebase token verification). See
  `backend/README.md` for the API contract.
- `frontend/` — Next.js storefront, account pages and admin UI.
- `docs/architecture.md` — how the parts fit together and the rules the code
  follows. Read this first.
- `docs/deployment-runbook.md`, `docs/production-operations.md`,
  `docs/incident-checklist.md` — deployment (one Render web service +
  Supabase), backups and retention, first response to an incident.
- `Dockerfile` and `render.yaml` — the one image that holds the site and the
  API, and the Render service that runs it. `deploy/` has the container start
  script, the nightly copy workflow and the SQL of the timed call.

## What you need locally

- Docker with Docker Compose (PostgreSQL 16 runs in a container).
- Go, at the toolchain version in `backend/go.mod`.
- Node.js 24 and npm (`frontend/package.json` requires 24.x).
- `psql` on the host, for the seed script.
- For real sign-in: a Firebase project (web app values for the frontend, Admin
  credentials for the API). For local work without Firebase, the API has a
  development sign-in (see below).
- For picture upload in the admin area: Cloudinary credentials.

## Run it locally

Never commit a real secret. The example files hold names and safe defaults
only.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local
docker compose up -d
```

PostgreSQL listens on host port `55433`. If that port is taken, start it with
`POSTGRES_HOST_PORT=55434 docker compose up -d` and use the same port in
`DATABASE_URL` in `backend/.env`.

Start the API. It applies the pending migrations itself at start.

```bash
cd backend
set -a; source .env; set +a
DEV_AUTH_ENABLED=true go run ./cmd/server
```

`DEV_AUTH_ENABLED=true` accepts `dev:` bearer tokens in place of Firebase
tokens, so the API can be used and tested without a Firebase project. The
configuration refuses this setting when `ENV=production`.

Load example shops and products (run from the repository root, with
`backend/.env` loaded as above):

```bash
./backend/scripts/seed_dev.sh
```

Start the frontend:

```bash
cd frontend
npm install
npm run dev
```

In `frontend/.env.local`, `NEXT_PUBLIC_API_URL` points at the API
(`http://localhost:8080/api` by default) and the `NEXT_PUBLIC_FIREBASE_*`
values come from the Firebase web app.

Open:

- `http://localhost:3000/` — shop directory
- `http://localhost:3000/green-grocery` — a seeded storefront
  (`/hi/green-grocery` and `/kn/green-grocery` for Hindi and Kannada)
- `http://localhost:3000/admin` — shop administration
- `http://localhost:3000/super-admin` — create shops, assign administrators and
  open the admin area of a shop as the platform owner

## Checks

Backend:

```bash
cd backend
gofmt -l internal/ migrations/ cmd/
go vet ./...
go test ./... -count=1
```

Live API suites. They start the real server against a database that must be
empty, so give them a fresh one:

```bash
DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:55433/<empty database>?sslmode=disable' \
API_BASE_URL=http://127.0.0.1:18080/api \
python3 backend/scripts/run_api_integration.py
```

Browser tests (Playwright, `frontend/e2e`). The runner builds the site and the
API the way the deployed image does, starts both against a database that must
be local and empty, and runs the tests in Chromium:

```bash
cd frontend && npx playwright install chromium && cd ..
DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:55433/<empty database>?sslmode=disable' \
python3 scripts/run_e2e.py
```

`python3 scripts/run_e2e.py --serve` keeps the stack up, so that you can run
`npx playwright test` from `frontend/` again and again while you write a test.
The tests sign in with development tokens (`NEXT_PUBLIC_DEV_AUTH=true` in the
site, `DEV_AUTH_ENABLED=true` in the API). A hosted build of the site and an
API in production both refuse these values.

Frontend:

```bash
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
```

Repository guards (deployment files, dependency workflow, vulnerable
dependencies):

```bash
bash scripts/check_deployment_manifests.sh
bash scripts/test_dependency_workflow.sh
bash scripts/test_frontend_hosted_env_guard.sh
bash scripts/check_dependency_vulnerabilities.sh
```

`.github/workflows/ci.yml` runs all of the above on every push and pull
request.

## Changing the database

Add the next numbered file in `backend/migrations/`. A migration that has been
applied anywhere is never edited; `schema_migrations` stores a checksum of each
applied file and the server refuses to start when one differs. Update the count
in `backend/migrations/migrations_test.go`.
