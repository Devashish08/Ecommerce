# Deployment Runbook

Selected topology: Netlify serves `frontend/`; Cloud Run serves the Go API; Neon hosts PostgreSQL. This prepares deployment only. No provider project, region, image registry, domain, Firebase project, billing account, or secret has been provisioned or verified.

## Repository configuration

- `netlify.toml` builds from the `frontend` base directory with `npm ci && npm run build`. Netlify supports Next.js App Router through its native OpenNext adapter, so no runtime adapter dependency is installed or pinned. See [Netlify's Next.js guide](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/).
- `deploy/cloud-run.yaml` is an unprovisioned template. Its image is a placeholder and it contains no project ID, database URL, or secret value. Cloud Run injects the reserved `PORT` variable, so the template only declares `containerPort: 8080`.
- `minScale: "0"`, `maxScale: "1"`, request-based CPU throttling, and the small database pool in `backend/.env.production.example` are initial cost and connection-safety proposals. Confirm them against actual traffic, region, Neon plan limits, and pooler settings before an approved deployment.

Cloud Run scales to zero by default; minimum instances kept warm can incur charges. Request-based billing charges while requests are processed, starting, or shutting down. A maximum-instance cap can bound database connections but can briefly be exceeded during spikes. See Google's [minimum-instance](https://cloud.google.com/run/docs/configuring/services/min-instances), [maximum-instance](https://cloud.google.com/run/docs/configuring/services/max-instances), and [billing](https://cloud.google.com/run/docs/configuring/services/billing-settings) documentation.

## Local checks

Run from the repository root:

```bash
bash scripts/check_deployment_manifests.sh
python3 scripts/test_dependency_workflow.py
bash backend/scripts/test_verify_launch_readiness_guards.sh
bash backend/scripts/test_verify_launch_readiness_success.sh
```

Build the frontend with `REQUIRE_FRONTEND_HOSTED_ENV=true`; this is explicit because Netlify does not provide `VERCEL_ENV`:

```bash
cd frontend
REQUIRE_FRONTEND_HOSTED_ENV=true npm run build
```

Do not add `@netlify/plugin-nextjs`. Netlify documents automatic Next.js adapter updates when the adapter is not pinned.

## Provider setup gates

These steps require an approved operator with provider access. Capture results in `docs/launch-evidence-template.md`; do not put credentials in this repository.

1. Create or select a Netlify site connected to this repository. Set the base directory to `frontend`, configure `frontend/.env.production.example` for production and preview contexts, and set `REQUIRE_FRONTEND_HOSTED_ENV=true` in every hosted context.
2. Build and publish the API image from `backend/Dockerfile` to the approved Artifact Registry location. Replace only the placeholder image reference in `deploy/cloud-run.yaml` as part of the approved deployment change.
3. Create a Cloud Run service from that image. Its HTTP startup probe calls `/api/health` on port 8080; its six 10-second attempts remain inside Cloud Run's 600-second startup-probe limit. Configure backend values from `backend/.env.production.example` in Cloud Run’s secret/environment settings. Keep `DATABASE_URL`, Cloudinary credentials, and admin tokens out of YAML, logs, and shell history. Do not set `PORT`: Cloud Run reserves and injects it. See [reserved variables](https://cloud.google.com/run/docs/configuring/services/environment-variables#reserved) and [container health checks](https://docs.cloud.google.com/run/docs/configuring/healthchecks).
4. In the Cloud Run Security tab, select **Allow public access** by disabling the Invoker IAM check. Browser Firebase ID tokens authenticate with this application’s Gin middleware; they are not Cloud Run IAM credentials. Cloud Run enforces the Invoker check by default, so leaving it enabled would return 403 before requests reach Gin. Record an unauthenticated `GET /api/health` reaching the application as evidence. This is an approved setup requirement, not an IAM change made by this repository. See [Cloud Run public access](https://docs.cloud.google.com/run/docs/authenticating/public).
5. Create the Neon database and copy its current pooled PostgreSQL connection string into Cloud Run’s secret store. Confirm the Neon region, current plan, restore capability, and pooler connection limit in the Neon console. Neon documents pooled connections through its connection-details UI; do not infer a pooler hostname. See [Neon endpoint guidance](https://neon.com/docs/manage/endpoints/).
6. Configure Firebase Authorized Domains for the Netlify production and preview hosts. The backend verifier uses Firebase public signing keys with `option.WithoutAuthentication()` and only calls ID-token verification; it does not require ADC or a Firebase service-account secret. Revocation checks and authenticated Firebase Admin RPCs remain out of scope for this verifier.
7. Set `CORS_ALLOW_ORIGINS` to the exact Netlify production and preview URLs. Do not use `*`. Cloud Run trusted-proxy/IP configuration remains open research; do not invent proxy CIDRs or set `TRUSTED_PROXIES` until the forwarding path and ranges are confirmed.
8. Bootstrap the initial platform owner through `backend/scripts/promote_super_admin.sh`
   using a verified Firebase UID and separately approved database command. The
   `/super-admin` workspace then creates shops and assigns existing users as shop
   admins. Never use development auth or the synthetic development seed in production.
9. Set `JOBS_TOKEN` on the Cloud Run service from the secret store: a random value of at least 32 characters, which the API enforces in production. Create a Cloud Scheduler job that sends `POST /api/internal/jobs/expire-guest-orders` to the service URL every 15 minutes, with the header `X-Jobs-Token` set to the same secret. The service has no timer of its own, so without this job guest orders that the shop never confirms are not cancelled and their stock stays reserved. Without `JOBS_TOKEN` the endpoint answers 404. Record a first call that returns 200 with `expired`, `failed` and `remaining` as evidence. A `remaining` value of true means the batch of 50 was full; the next scheduled call continues.

## Migration contract

The API runtime contract is to apply embedded migrations before `ListenAndServe`, retaining the migration checksum and advisory-lock safeguards. A migration failure must prevent the API from listening. The final runtime verification must prove this contract before a production deployment; this runbook does not itself verify a deployed image. An older binary may receive rollback traffic only after confirming it is compatible with the already-applied migration manifest and checksums; do not assume a later startup migration failure also rolls back schema state.

## Rollback

1. Stop a new deployment when health or startup probes fail.
2. Route traffic to the previously recorded Netlify deployment and Cloud Run revision.
3. Before rolling back an API revision, decide whether it remains compatible with the applied schema.
4. If schema recovery is required, restore into a new PostgreSQL database using `docs/production-operations.md`, verify it, and then update the API database secret.
5. Verify `/api/health`, storefront browse, cart read/write, checkout, admin order list, and order status updates.

Do not manually mutate production rows as a rollback shortcut unless the exact SQL is reviewed and recorded in incident notes.

## Launch gate

Before launch, require the target-commit CI, container build, startup/API health, migration evidence, super-admin and shop-admin login, a test order for every live shop, order workflow verification, policy pages, dependency-vulnerability checks, backups/restore drill, uptime monitoring, and structured-log alerting. Record the evidence in `docs/launch-evidence-template.md`; keep a filled record outside the repository when it contains private URLs or account details.

## Frontend checks on the first hosted deployment

These behaviours were confirmed with a local `next start` only. Netlify's Next.js
documentation lists time-based revalidation as supported, and does not name the
Next.js 16 `proxy.ts` file, so confirm each one on the first preview deployment:

1. Language routing (`frontend/src/proxy.ts`): `/green-grocery` answers in English,
   `/hi/<shop>` and `/kn/<shop>` answer in Hindi and Kannada, and the language
   switcher sets the `NEXT_LOCALE` cookie and keeps the choice on the next visit.
2. A shop, category or product that does not exist answers HTTP 404, not a 200 page.
3. A shop home page, a category page and a product page arrive with their content in the HTML, and a
   change made in the admin area is visible on the storefront within about a minute
   (pages are cached for 60 seconds).
4. `/health` answers and is not redirected to a language prefix.
5. Upload one product picture and open the shop on a phone. In the browser's network
   list the card picture must come from an address that holds
   `/upload/f_auto,q_auto,c_limit,w_`. This resizing was not tried against a real
   Cloudinary account. If the account refuses it ("strict transformations"), the page
   still shows the picture, but in the full size of the upload; then allow
   transformations in the Cloudinary security settings.

6. On an Android phone open a shop in Chrome and choose "Add to Home screen" (or
   "Install app"). The icon on the home screen must carry the shop's name and open
   the shop without the browser's address bar. Do the same for `/admin` after a
   shop administrator signed in. This was checked locally only as far as the
   manifest files and their links; no phone installed it.

7. Client address for the rate limits. Open the site from two networks (for
   example home Wi-Fi and mobile data), then read the `client_ip` field of the
   API request log for both. If both requests show the same address, the API
   sees Cloud Run's front end and not the customer, and every rate limit is
   shared by all customers (`docs/production-operations.md`, "Limits to know").
   Then set `TRUSTED_PROXIES` to the address ranges that Google documents for
   that front end and repeat the check. This could not be measured locally.

## Launch verification

After an approved production deployment, export the values listed in the launch evidence template and run:

```bash
backend/scripts/verify_launch_readiness.sh
```

This performs live HTTP and database checks. It is intentionally not a local test and requires separate exact-command approval before use against a live service.

## Uptime monitoring

Configure a monitor only after approving its endpoint, cadence, and expected database/cost effect. It should check frontend `/health` and backend `/api/health`, assert the expected JSON payloads, and alert on non-200 responses, timeouts, invalid health JSON, or a missing result for more than three minutes. The helper emits structured success lines and `backend_alert` lines for uptime failures.
