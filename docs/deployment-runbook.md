# Deployment Runbook

Last updated: 2026-05-31

This runbook is the production deployment checklist for the MVP architecture.
Use Railway, Render, Fly.io, or another container-capable service for the Go
API. Use Vercel or another Next.js-capable service for the frontend.

## Backend API

Repo deployment manifest:

- `railway.json` builds `backend/Dockerfile`, starts `/ecommerce-api`, and uses
  `/api/health` as the Railway health check.
- The backend Dockerfile uses a patched Go 1.25.10 builder. Do not downgrade the
  builder image without rerunning `./scripts/check_dependency_vulnerabilities.sh`.

Build the API container from the repo root:

```bash
docker build -f backend/Dockerfile -t ecommerce-api:local .
```

The Docker build context is intentionally constrained by `.dockerignore`.
Keep local env files, backup dumps, secret keys, browser automation artifacts,
caches, and generated frontend output out of the API image context.

Required production environment:

```text
ENV=production
PORT=8080
SERVER_READ_HEADER_TIMEOUT_SECONDS=10
SERVER_READ_TIMEOUT_SECONDS=30
SERVER_WRITE_TIMEOUT_SECONDS=30
SERVER_IDLE_TIMEOUT_SECONDS=60
DATABASE_URL=<production-postgres-url-with-sslmode-require-or-verify-full>
DATABASE_MAX_OPEN_CONNS=25
DATABASE_MAX_IDLE_CONNS=25
DATABASE_CONN_MAX_LIFETIME_MINUTES=30
FIREBASE_PROJECT_ID=<firebase-project-id>
GOOGLE_APPLICATION_CREDENTIALS=<mounted-service-account-path>
CORS_ALLOW_ORIGINS=https://<frontend-domain>,https://<preview-domain>
CLOUDINARY_CLOUD_NAME=<cloud-name>
CLOUDINARY_API_KEY=<api-key>
CLOUDINARY_API_SECRET=<api-secret>
CLOUDINARY_UPLOAD_FOLDER=ecommerce
LOG_LEVEL=info
```

Use `backend/.env.production.example` as the provider-secret checklist. It is
a template only; real values belong in the deployment provider, not in the
repository.

Service requirements:

- Health check: `GET /api/health`.
- Start command: `/ecommerce-api`.
- Expose the configured `PORT`.
- Store Firebase and Cloudinary values as provider secrets, not repository
  files.
- Mount the Firebase service account JSON as a secret file or use provider
  workload identity if available.
- Production API startup fails if the Firebase Admin verifier cannot initialize.
- Keep `CORS_ALLOW_ORIGINS` as an explicit comma-separated allow-list in
  production.
- Run a single API instance until distributed rate limiting is configured.

## Database

Production PostgreSQL must be created before the API starts.
Use an explicit TLS mode in `DATABASE_URL`; launch readiness refuses database
URLs unless `sslmode` is `require`, `verify-ca`, or `verify-full`. The backend
also refuses to boot in `ENV=production` without one of those TLS modes.

Pre-deploy migration:

```bash
DATABASE_URL=<production-postgres-url-with-sslmode-require-or-verify-full> ./backend/scripts/migrate_psql.sh
```

Migration rules:

- Run migrations before deploying a new API image.
- Never set `MIGRATIONS_BASELINE_EXISTING=1` in production unless the schema was
  manually audited against every file in `backend/migrations`.
- If a migration fails, stop the deploy, keep the old API running, and restore
  from backup only if the failed migration partially changed production data.
- Do not edit an already-applied migration file. Add a new numbered migration.

Bootstrap:

```bash
FIREBASE_UID=<owner-firebase-uid> \
EMAIL=<owner-email> \
NAME="<owner-name>" \
./backend/scripts/promote_super_admin.sh
```

## Frontend

Deploy `frontend/` as the Next.js project root.

Repo deployment manifest:

- `frontend/vercel.json` sets the Vercel framework, install, build, and dev
  commands for the frontend project root.

Build command:

```bash
npm run build
```

Required production environment:

```text
REQUIRE_FRONTEND_HOSTED_ENV=true
NEXT_PUBLIC_API_URL=https://<api-domain>/api
NEXT_PUBLIC_FIREBASE_API_KEY=<firebase-web-api-key>
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=<project>.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=<firebase-project-id>
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=<project>.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=<sender-id>
NEXT_PUBLIC_FIREBASE_APP_ID=<app-id>
```

Use `frontend/.env.production.example` as the frontend provider environment
checklist. Real production values must be configured in Vercel or the chosen
hosting provider.
Vercel preview and production builds validate these values automatically through
`VERCEL_ENV`. Set `REQUIRE_FRONTEND_HOSTED_ENV=true` on non-Vercel hosts to make
the Next.js build fail closed when required public config is missing,
placeholder, or insecure. The API URL must use HTTPS, point to the backend
`/api` base, and not use a local or private host.

Frontend release checks:

- Preview deployment builds successfully.
- Preview deployment URL is distinct from the production frontend URL.
- Frontend health check `GET /health` returns success.
- Preview points to the intended API environment.
- Firebase web config matches the backend Firebase project.
- Production and preview domains are added to Firebase authorized domains.
- Production and preview domains are included in backend
  `CORS_ALLOW_ORIGINS`.

## Rollback

Rollback order:

1. Stop new deploy if health checks fail.
2. Repoint traffic to the previous frontend deployment.
3. Repoint traffic to the previous API image.
4. If a migration was deployed, decide whether the old API is compatible with
   the migrated schema before rolling the API back.
5. If schema rollback is required, restore into a new PostgreSQL instance using
   `docs/production-operations.md`, then point the API to the restored database.
6. Verify `/api/health`, seeded shop browse, cart read/write, guest checkout,
   admin order list, and order status update.

Do not manually mutate production rows as a rollback shortcut unless the exact
SQL is reviewed and recorded in the incident notes.

## Launch Gate

Before launch:

- GitHub Actions CI passes for the target commit.
- Backend container build passes for the target commit.
- Backend health check passes.
- Migrations have run against production.
- Super-admin login works.
- At least one shop admin login works.
- At least one test order is placed for each live shop.
- Admin can move orders through the expected pickup and delivery statuses.
- Policy pages are visible from every storefront footer.
- Daily PostgreSQL backups and restore drill are confirmed.
- Backup and restore drill commands are documented in
  `docs/production-operations.md`.
- Uptime monitor is active for frontend and backend health.
- Error tracking or structured log alerts are active.
- Dependency vulnerability checks pass:
  `./scripts/check_dependency_vulnerabilities.sh`.

Run the fail-closed launch readiness verifier after production and preview are
configured:

```bash
DATABASE_URL=<production-postgres-url-with-sslmode-require-or-verify-full> \
FRONTEND_BASE_URL=https://<frontend-domain> \
BACKEND_BASE_URL=https://<api-domain> \
PREVIEW_BASE_URL=https://<preview-domain> \
NEXT_PUBLIC_API_URL=https://<api-domain>/api \
NEXT_PUBLIC_FIREBASE_API_KEY=<firebase-web-api-key> \
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=<project>.firebaseapp.com \
NEXT_PUBLIC_FIREBASE_PROJECT_ID=<firebase-project-id> \
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=<project>.appspot.com \
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=<sender-id> \
NEXT_PUBLIC_FIREBASE_APP_ID=<app-id> \
SUPER_ADMIN_ID_TOKEN=<fresh-super-admin-firebase-id-token> \
SHOP_ADMIN_ID_TOKENS=<fresh-shop-admin-token-for-shop-1>,<fresh-shop-admin-token-for-shop-2> \
RAILWAY_SERVICE_CONFIGURED=true \
PRODUCTION_POSTGRES_CONFIGURED=true \
FIREBASE_ADMIN_SECRET_CONFIGURED=true \
VERCEL_PROJECT_CONFIGURED=true \
FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true \
UPTIME_MONITOR_CONFIGURED=true \
BACKUPS_ENABLED_CONFIRMED=true \
BACKUP_RESTORE_DRILL_CONFIRMED=true \
./backend/scripts/verify_launch_readiness.sh
```

This script checks live frontend/backend/preview health, production database
launch data, production `schema_migrations` versions and checksums against the
repo, each active shop's public API and storefront page, every active product
image URL for HTTPS reachability, API URL wiring, frontend and preview public
Firebase config, required frontend security headers, distinct production and
preview frontend URLs, live CORS from the production and preview frontend
origins to the backend, live super-admin and shop-admin authentication, and
explicit operator confirmations for provider resources, uptime monitoring, and
backups.
Do not check off the live launch items in `.agents/implementation.md` until
this script passes against production and any remaining provider consoles have
matching evidence.

Use fresh Firebase ID tokens for `SUPER_ADMIN_ID_TOKEN` and
`SHOP_ADMIN_ID_TOKENS`. Provide at least one verified shop-admin token for
every active production shop. Do not paste these tokens into shell history,
tickets, logs, or committed files.

Record the final launch review using `docs/launch-evidence-template.md`. Keep
the filled copy outside the repository if it contains provider details, private
URLs, tokens, screenshots with account data, or other sensitive information.

## Uptime Monitor Setup

Configure an external uptime monitor, hosting-provider monitor, or cron runner
to check both health endpoints every minute:

```bash
FRONTEND_HEALTH_URL=https://<frontend-domain>/health \
BACKEND_HEALTH_URL=https://<api-domain>/api/health \
./backend/scripts/check_uptime.sh
```

Alert on any non-200 response, timeout, invalid health JSON payload, or missing
check result for more than three minutes. If the monitor supports response-body
assertions, require frontend `status=ok` with `service=frontend` and backend
`success=true` with `data.status=ok`. The script emits structured JSON lines
for successful checks and `backend_alert` JSON lines with
`alert_kind=uptime_failure` for failed checks.
