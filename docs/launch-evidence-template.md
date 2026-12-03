# Launch Evidence Template

Fill this after approved provider setup. Do not record secret values, database URLs, ID tokens, API keys, or service-account material here.

## Release identity

- Date/time and operator:
- Git commit:
- Cloud Run site service, region, revision, and image digest:
- Cloud Run API service, region, revision, and image digest:
- Supabase project, region and plan confirmed in the dashboard:
- Firebase project and Authorized Domains confirmed:

## Launch readiness command

Run with fresh Firebase ID tokens through an approved secret mechanism. Do not paste them into this document.

```text
CLOUD_RUN_SERVICE_CONFIGURED=true
SUPABASE_DATABASE_CONFIGURED=true
CLOUD_RUN_SITE_CONFIGURED=true
FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true
UPTIME_MONITOR_CONFIGURED=true
BACKUPS_ENABLED_CONFIRMED=true
BACKUP_RESTORE_DRILL_CONFIRMED=true
```

The readiness verifier also requires these environment names. Supply values only
through the approved secret mechanism; do not record values here.

```text
DATABASE_URL
FRONTEND_BASE_URL
BACKEND_BASE_URL
PREVIEW_BASE_URL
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

- [ ] `CLOUD_RUN_SITE_CONFIGURED=true`: the site service runs an image that was built with the seven public values and with `REQUIRE_FRONTEND_HOSTED_ENV=true`, and a tagged revision without traffic gives the second address.
- [ ] `CLOUD_RUN_SERVICE_CONFIGURED=true`: Cloud Run points at the reviewed image, has the reviewed environment/secrets, and exposes `/api/health`.
- [ ] `SUPABASE_DATABASE_CONFIGURED=true`: the Supabase project is in Mumbai, its Data API is off, the session pooler's connection string with `sslmode=require` is in Secret Manager, and the plan and pool limits were confirmed.
- [ ] `FIREBASE_AUTHORIZED_DOMAINS_CONFIGURED=true`: the site's host and the host of the tagged revision are Authorized Domains.
- [ ] `UPTIME_MONITOR_CONFIGURED=true`: monitor endpoint and cadence were approved with their expected database/cost effect.
- [ ] `BACKUPS_ENABLED_CONFIRMED=true`: retention and backup mechanism are documented.
- [ ] `BACKUP_RESTORE_DRILL_CONFIRMED=true`: a restore drill passed against a disposable target.

## Required environment shape

Confirm `DATABASE_URL` uses `sslmode=require`, `verify-ca`, or `verify-full`, that frontend and preview origins differ, and all six Firebase public settings match the Firebase project. Pass the runtime admin tokens through an approved secret mechanism, never this document.

## Checks and outcomes

- Local manifest check: `bash scripts/check_deployment_manifests.sh`
- Local guard checks: `bash backend/scripts/test_verify_launch_readiness_guards.sh`
- Hosted frontend build guard: `bash scripts/test_frontend_hosted_env_guard.sh`
- Live readiness command and UTC timestamp:
- Result JSON saved outside the repository:
- Active shop count checked by the verifier:
- Product-image sample count checked by the verifier:
- CORS origins checked:
- Open issues, including Cloud Run trusted-proxy/IP configuration:

## Deployment and domain evidence

### Cloud Run API

- Service/project/region:
- Revision and image digest:
- Health/startup probe evidence:
- Required backend environment names present as secrets:
- [ ] Cloud Run **Allow public access** is enabled and an unauthenticated `GET /api/health` reaches the application rather than Cloud Run IAM returning 403.
- [ ] `GET /api/health` succeeded from production.
- [ ] The runtime migration-before-listen contract was verified.

### Supabase database

- Project/database/region:
- Session pooler selected, and TLS mode:
- Pool limits:
- [ ] The Data API is off.
- [ ] The nightly copy ran, its object is in the bucket, and one copy was restored.
- [ ] `DATABASE_URL` is a provider secret, not local or committed.
- [ ] Production migration versions/checksums match `backend/migrations`.
- [ ] Production row checks passed in the readiness verifier.

### Cloud Run site

- Service, revision and image digest:
- Site address and the address of the tagged revision:
- Build source/commit:
- Custom domain, if any, with its DNS target and TLS issuer/expiry:
- [ ] The image was built with `REQUIRE_FRONTEND_HOSTED_ENV=true`.
- [ ] `/health` succeeded at both addresses and reports the expected API and Firebase configuration.
- [ ] The two addresses differ, and both hosts are Firebase Authorized Domains.
- [ ] Production domain serves valid HTTPS and every active storefront loads.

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
