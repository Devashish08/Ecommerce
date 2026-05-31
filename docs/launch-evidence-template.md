# Launch Evidence Template

Use this template for the final production launch review. Do not commit a filled
copy if it contains secrets, Firebase ID tokens, private URLs, customer data,
provider account details, screenshots with account data, or database connection
strings.

The launch checklist in `.agents/implementation.md` can be checked only when
the evidence below exists and `backend/scripts/verify_launch_readiness.sh`
passes against production.

## Launch Metadata

- Run date/time:
- Operator:
- Git commit SHA:
- Production frontend URL:
- Production backend URL:
- Preview URL:
- Firebase project ID:
- Railway/service identifier:
- Vercel/project identifier:
- Production Postgres provider/resource ID:

## Launch Readiness Command

Run the command with fresh Firebase ID tokens supplied through environment
variables. Do not paste token values into this document.

```bash
RAILWAY_SERVICE_CONFIGURED=true \
PRODUCTION_POSTGRES_CONFIGURED=true \
FIREBASE_ADMIN_SECRET_CONFIGURED=true \
VERCEL_PROJECT_CONFIGURED=true \
FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true \
UPTIME_MONITOR_CONFIGURED=true \
BACKUPS_ENABLED_CONFIRMED=true \
BACKUP_RESTORE_DRILL_CONFIRMED=true \
DATABASE_URL="<production-postgres-url-with-sslmode-require-or-verify-full>" \
FRONTEND_BASE_URL="https://<frontend-domain>" \
BACKEND_BASE_URL="https://<backend-domain>" \
PREVIEW_BASE_URL="https://<preview-domain>" \
NEXT_PUBLIC_API_URL="https://<backend-domain>/api" \
NEXT_PUBLIC_FIREBASE_API_KEY="<configured>" \
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="<configured>" \
NEXT_PUBLIC_FIREBASE_PROJECT_ID="<configured>" \
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="<configured>" \
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID="<configured>" \
NEXT_PUBLIC_FIREBASE_APP_ID="<configured>" \
SUPER_ADMIN_ID_TOKEN="<fresh-token>" \
SHOP_ADMIN_ID_TOKENS="<fresh-token-per-active-shop>" \
backend/scripts/verify_launch_readiness.sh
```

- Command result:
  - [ ] `backend/scripts/verify_launch_readiness.sh` passed.
  - Output timestamp:
  - Evidence location:
  - Notes:

## Backend Deployment

### Railway Or Equivalent Service Configured

- Provider:
- Service/project name:
- Production backend URL:
- Runtime/build source and commit:
- Health check path:
- Evidence:
  - [ ] Provider dashboard shows successful deploy for the target commit.
  - [ ] Runtime command matches `railway.json` or documented equivalent.
  - [ ] Required backend env var names are present as provider secrets.
  - [ ] `GET /api/health` returns success from production.

### Production Postgres Configured

- Provider:
- Database/project name:
- Connection mode:
- SSL mode:
- Pool limits:
- Evidence:
  - [ ] `DATABASE_URL` is configured as a provider secret.
  - [ ] `DATABASE_URL` is not local and not committed.
  - [ ] `DATABASE_URL` explicitly uses `sslmode=require`, `sslmode=verify-ca`,
        or `sslmode=verify-full`.
  - [ ] Migrations completed against production.
  - [ ] `verify_launch_readiness.sh` matched production migration versions and
        checksums against `backend/migrations`.
  - [ ] Production row checks passed in `verify_launch_readiness.sh`.

### Firebase Admin Credentials Configured As Secret

- Firebase project ID:
- Backend secret mechanism:
- Evidence:
  - [ ] `FIREBASE_PROJECT_ID` is configured in backend production env.
  - [ ] Firebase Admin credential is mounted or configured as a provider secret.
  - [ ] Super-admin token verifies through production `/api/auth/verify-token`.

## Frontend Deployment

### Vercel Or Equivalent Project Configured

- Provider:
- Project name:
- Production frontend URL:
- Build source and commit:
- Evidence:
  - [ ] Provider dashboard shows successful deploy for the target commit.
  - [ ] Build command is `npm run build` or documented equivalent.
  - [ ] Required frontend env var names are present in provider settings.
  - [ ] `GET /health` returns success from production.

### API URL And Firebase Web Config

- `NEXT_PUBLIC_API_URL`:
- Firebase web project ID:
- Evidence:
  - [ ] `NEXT_PUBLIC_API_URL` equals `https://<api-domain>/api`.
  - [ ] Firebase web env vars are configured in frontend production env.
  - [ ] Production domain is authorized in Firebase Auth.
  - [ ] Preview domain is authorized in Firebase Auth.
  - [ ] Backend CORS preflight allows the production frontend origin.
  - [ ] Backend CORS preflight allows the preview frontend origin.

### Preview And Production Domain

- Preview URL:
- Production domain:
- DNS target:
- TLS issuer/expiry:
- Evidence:
  - [ ] Preview deployment builds and `/health` passes.
  - [ ] Preview URL is distinct from production URL.
  - [ ] Preview `/health` reports the expected backend API URL and Firebase
        project.
  - [ ] Production domain DNS points to the frontend provider.
  - [ ] Production domain serves a valid HTTPS certificate.
  - [ ] Production storefront loads each active shop page.

## Observability

### Uptime Monitor

- Monitor provider:
- Frontend monitor URL:
- Backend monitor URL:
- Alert destination:
- Evidence:
  - [ ] Monitor checks frontend `/health`.
  - [ ] Monitor checks backend `/api/health`.
  - [ ] Monitor asserts the expected frontend/backend health JSON payload.
  - [ ] Monitor interval and failure threshold are documented.
  - [ ] Alert destination has been tested or provider test notification passed.
  - [ ] `backend/scripts/check_uptime.sh` passes for production URLs.

## Launch Checklist

### Admin Login

- Super-admin Firebase UID:
- Shop-admin Firebase UIDs:
- Evidence:
  - [ ] `SUPER_ADMIN_ID_TOKEN` verified as `super_admin`.
  - [ ] Super-admin can access production `/api/super-admin/shops`.
  - [ ] Super-admin shop bootstrap/assignment runbook path is available for
        v1 operations.
  - [ ] At least one shop-admin token is provided for every active production
        shop.
  - [ ] Shop-admin tokens can access production `/api/admin/settings`.
  - [ ] Shop admins can load their production admin dashboard.

### Shops

For each active production shop:

- Shop name:
- Shop slug:
- Contact/WhatsApp:
- Address:
- Pickup hours:
- Delivery pincodes:
- Evidence:
  - [ ] Public API returns expected shop name and slug.
  - [ ] Storefront `/<shop-slug>` loads on production domain.
  - [ ] Admin settings match production business details.
  - [ ] Shop has valid contact number, address, pickup hours, and six-digit
        delivery pincodes.

### Product Content

For each active production shop:

- Product count:
- Sample product slugs/SKUs:
- Evidence:
  - [ ] Active products have production descriptions.
  - [ ] Active products have valid pricing and compare-price values.
  - [ ] Active products have non-placeholder HTTPS image URLs on public hosts.
  - [ ] Every active product image URL is reachable without non-HTTPS
        redirects.
  - [ ] Storefront product cards render product images.

### Backups

- Backup provider/mechanism:
- Retention:
- Restore drill target:
- Restore drill date:
- Evidence:
  - [ ] Daily automated backups are enabled.
  - [ ] Backup retention is at least 14 days.
  - [ ] Point-in-time restore setting is documented if provider supports it.
  - [ ] Restore drill completed against a disposable or restored database.
  - [ ] `backend/scripts/verify_restore.sh` passed during the restore drill.

## Implementation Checklist Mapping

- [ ] Railway or equivalent service configured:
- [ ] Production Postgres configured:
- [ ] Firebase Admin credentials configured as secret:
- [ ] Vercel project configured:
- [ ] `NEXT_PUBLIC_API_URL` points to production backend:
- [ ] Firebase web config configured:
- [ ] Preview environment works:
- [ ] Production domain configured:
- [ ] Uptime monitor for frontend and backend health:
- [ ] First super-admin can login:
- [ ] Shop admins can login:
- [ ] Shops configured with real names, contacts, addresses, pickup hours, and
      delivery pincodes:
- [ ] Product images and descriptions are production quality:
- [ ] Backups enabled:

## Final Decision

- [ ] All launch evidence above is complete.
- [ ] `backend/scripts/verify_launch_readiness.sh` passed.
- [ ] No production secrets or tokens are committed.
- [ ] `.agents/implementation.md` live launch checkboxes have been updated only
      after evidence was collected.
