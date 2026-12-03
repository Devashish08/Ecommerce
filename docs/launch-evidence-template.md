# Launch Evidence Template

Fill this after approved provider setup. Do not record secret values, database URLs, ID tokens, API keys, or service-account material here.

## Release identity

- Date/time and operator:
- Git commit:
- Render service name, region, deployed commit, and deploy time:
- Supabase project, region and plan confirmed in the dashboard:
- Firebase project and Authorized Domains confirmed:

## Launch readiness command

Run with fresh Firebase ID tokens through an approved secret mechanism. Do not paste them into this document.

```text
HOST_SERVICE_CONFIGURED=true
SUPABASE_DATABASE_CONFIGURED=true
FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true
UPTIME_MONITOR_CONFIGURED=true
BACKUPS_ENABLED_CONFIRMED=true
BACKUP_RESTORE_DRILL_CONFIRMED=true
```

The readiness verifier also reads these environment names. Supply values only
through the approved secret mechanism; do not record values here.
`PREVIEW_BASE_URL` is optional: the free plan has no second deployment, so leave
it out unless the host offers one. With one service, `FRONTEND_BASE_URL` and
`BACKEND_BASE_URL` are the same address and `NEXT_PUBLIC_API_URL` is `/api`.

```text
DATABASE_URL
FRONTEND_BASE_URL
BACKEND_BASE_URL
PREVIEW_BASE_URL (optional)
NEXT_PUBLIC_API_URL
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
SUPER_ADMIN_ID_TOKEN
SHOP_ADMIN_ID_TOKENS
```

- Command result:
- Output timestamp:
- Evidence location:
- Notes:

## Selected provider confirmations

- [ ] `HOST_SERVICE_CONFIGURED=true`: the Render service was created from `render.yaml` on the reviewed commit, has its values and secrets in the dashboard, was built with the value guard on (`REQUIRE_FRONTEND_HOSTED_ENV=true`), and `/api/health` answers.
- [ ] `SUPABASE_DATABASE_CONFIGURED=true`: the Supabase project is in a region next to the Render service (Singapore, `ap-southeast-1`), its Data API is off, the session pooler's connection string with `sslmode=require` is kept in the Render dashboard and in the secret of the private copy repository, and the plan and pool limits were confirmed.
- [ ] `FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true`: the site's host is an Authorized Domain.
- [ ] `UPTIME_MONITOR_CONFIGURED=true`: monitor endpoint and cadence were approved with their expected database/cost effect.
- [ ] `BACKUPS_ENABLED_CONFIRMED=true`: retention and backup mechanism are documented.
- [ ] `BACKUP_RESTORE_DRILL_CONFIRMED=true`: a restore drill passed against a disposable target.

## Required environment shape

Confirm `DATABASE_URL` uses `sslmode=require`, `verify-ca`, or `verify-full`, that the frontend and preview origins differ when a preview origin is set, that `NEXT_PUBLIC_API_URL` is `/api` and both base addresses are equal for one service, and all six Firebase public settings match the Firebase project. Pass the runtime admin tokens through an approved secret mechanism, never this document.

## Checks and outcomes

- Local manifest check: `bash scripts/check_deployment_manifests.sh`
- Local guard checks: `bash backend/scripts/test_verify_launch_readiness_guards.sh`
- Hosted frontend build guard: `bash scripts/test_frontend_hosted_env_guard.sh`
- Live readiness command and UTC timestamp:
- Result JSON saved outside the repository:
- Active shop count checked by the verifier:
- Product-image sample count checked by the verifier:
- CORS origins checked:
- Open issues, including the client address header on Render (the `client_ip` field of the API log from two networks):

## Deployment and domain evidence

### Render service

- Service name, region, deployed commit, and deploy time:
- Health check evidence (`/api/health` through the site):
- Required environment names present in the dashboard, secrets entered there only:
- Site address:
- Build source/commit:
- Custom domain, if any, with its DNS target and TLS issuer/expiry:
- [ ] The image was built with `REQUIRE_FRONTEND_HOSTED_ENV=true`.
- [ ] `GET /api/health` succeeded from production.
- [ ] `/health` succeeded and reports the expected API and Firebase configuration.
- [ ] The runtime migration-before-listen contract was verified.
- [ ] The site's host is a Firebase Authorized Domain.
- [ ] Production domain serves valid HTTPS and every active storefront loads.

### Supabase database

- Project/database/region:
- Session pooler selected, and TLS mode:
- Pool limits:
- [ ] The Data API is off.
- [ ] The nightly copy workflow ran, its artifact exists, and one copy was restored.
- [ ] `DATABASE_URL` is kept only in the Render dashboard and in the secret of the private copy repository, not local or committed.
- [ ] Production migration versions/checksums match `backend/migrations`.
- [ ] Production row checks passed in the readiness verifier.

### Identity, observability, shops, and products

- Super-admin Firebase UID and verified role:
- Shop-admin Firebase UIDs and shop coverage:
- Monitor provider, frontend/backend URLs, cadence, threshold, and tested alert destination:
- [ ] Super-admin can access `/api/super-admin/shops`.
- [ ] Each active shop-admin token can access `/api/admin/settings`.
- [ ] For each active shop: name, slug, contact/WhatsApp, address, pickup hours, delivery pincodes, and public/admin evidence are recorded.
- [ ] Product samples have production descriptions/prices and reachable non-placeholder HTTPS images.
- [ ] Backup mechanism, retention, restore target/date, and `verify_restore.sh` result are recorded.

## Migration evidence

- Embedded migration implementation commit/revision:
- Proof migrations complete before the API listens:
- Applied migration versions and checksums:
- Failure/rollback decision, if any:

Do not mark migration evidence passed until the implementation and its regression test are reviewed. An old binary can receive rollback traffic only after compatibility with the applied migration manifest/checksums is confirmed. Deployment remains unverified until provider evidence is collected.
