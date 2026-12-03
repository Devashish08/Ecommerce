# Deployment Runbook

Last updated: 2026-12-03

The service runs on free plans, in one region near the shops:

| Part | Where | Region |
|---|---|---|
| Site (`frontend/`) | Cloud Run service `ecommerce-web` | `asia-south1` (Mumbai) |
| API (`backend/`) | Cloud Run service `ecommerce-api` | `asia-south1` (Mumbai) |
| PostgreSQL | Supabase, used only as a database | `ap-south-1` (Mumbai) |
| Timed calls | Cloud Scheduler | `asia-south1` |
| Nightly database copy | Cloud Run job and a Cloud Storage bucket | `asia-south1` |
| Sign-in, pictures | Firebase Authentication, Cloudinary | set by the provider |

This document prepares a deployment. Nothing in it was run against a provider
account: no project, registry, database, bucket or secret existed when it was
written. A statement about a provider is what its documentation said on
2026-12-03, not what an account confirmed.

## What the repository holds

- `backend/Dockerfile` builds the API image. The API applies the database
  migrations when it starts and listens only after they pass.
- `frontend/Dockerfile` builds the site image. Next.js compiles the
  `NEXT_PUBLIC_*` values into the pages, so the seven values of
  `frontend/.env.production.example` are build arguments and one image serves
  one deployment. A build without them stops; none of them is a secret.
- `deploy/cloud-run.yaml` and `deploy/cloud-run-web.yaml` are templates of the
  two services. Each has a placeholder image and no project id, address or
  secret. Both ask for no instance while idle, one instance at most, and
  request-based billing. Cloud Run sets `PORT` itself; do not set it.
- `deploy/backup/Dockerfile` builds the image of the nightly database copy. It
  runs `backend/scripts/backup_to_bucket.sh`.
- `backend/.env.production.example` names every value of the API.

One instance of each service is a decision, not a default. The API keeps its
rate limits in memory, and the site keeps its cached shop pages in the
instance. Read "Limits to know" in `docs/production-operations.md` before
either number goes up.

## Local checks

Run from the repository root:

```bash
bash scripts/check_deployment_manifests.sh
bash scripts/test_dependency_workflow.sh
bash scripts/test_frontend_hosted_env_guard.sh
bash backend/scripts/test_backup_postgres.sh
bash backend/scripts/test_backup_to_bucket.sh
bash backend/scripts/test_verify_launch_readiness_guards.sh
bash backend/scripts/test_verify_launch_readiness_success.sh
docker build -f backend/Dockerfile -t ecommerce-api:local .
docker build -f deploy/backup/Dockerfile -t ecommerce-backup:local .
```

The site image needs its seven values. For a trial on a laptop, give it the
address of a local API and turn the value guard off for that one build:

```bash
docker build -f frontend/Dockerfile -t ecommerce-web:local \
  --build-arg REQUIRE_FRONTEND_HOSTED_ENV=false \
  --build-arg NEXT_PUBLIC_API_URL=http://127.0.0.1:8080/api \
  --build-arg NEXT_PUBLIC_FIREBASE_API_KEY=local \
  --build-arg NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=local.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_PROJECT_ID=local \
  --build-arg NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=local.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=0 \
  --build-arg NEXT_PUBLIC_FIREBASE_APP_ID=local .
docker run --rm --network host -e PORT=3000 ecommerce-web:local
```

Never deploy an image that was built with the guard off.

## Provider steps

Each step needs a person with access to that provider. Write the results into
a copy of `docs/launch-evidence-template.md`. Put no credential into this
repository, into a shell history or into a chat.

### 1. Database (Supabase)

1. Create a project in the region `ap-south-1` (Mumbai).
2. Turn the Data API off: **Integrations → Data API → Enable Data API**. This
   application talks to PostgreSQL only. Its tables have no row level security,
   and Supabase's documentation says that such tables can be read through the
   Data API by every role that has a grant.
3. Turn on the setting that refuses connections without SSL (Database
   settings).
4. Take the connection string of the **session pooler** (port 5432) from the
   **Connect** button, and add `sslmode=require`. The direct address works over
   IPv6 only on the free plan. The transaction pooler (port 6543) does not
   support prepared statements, which the API's driver uses.
5. Store that string as a secret in Secret Manager. It goes nowhere else.

The pooler opens at most 15 database connections for one user on the smallest
sizes. `DATABASE_MAX_OPEN_CONNS=5` leaves room for the nightly copy and for a
person with `psql`.

The free plan has no backups, and Supabase pauses a free project after one week
without activity. Step 7 covers the first. The timed call of step 6 reaches the
database every 15 minutes, which should count as activity (inference, not
confirmed with Supabase).

### 2. Sign-in (Firebase)

Create the project and a web app, and turn on the Google and the phone sign-in
methods; the site uses both. Phone sign-in needs a billing account, and each
SMS after the free daily amount is charged. The six values of the web app go
into the site image (step 4). The API checks ID tokens with Firebase's public
keys and needs no service account.

### 3. API service

1. Create an Artifact Registry repository for Docker images in `asia-south1`,
   build the API image from `backend/Dockerfile` and push it.
2. Create the service `ecommerce-api` from that image, with the values of
   `backend/.env.production.example`. `DATABASE_URL`, the Cloudinary secret and
   `JOBS_TOKEN` come from Secret Manager; no secret is a plain environment
   value, and none is in a YAML file.
3. Allow public access (no Invoker check). The browser's Firebase token is
   checked by the application, not by Cloud Run; with the Invoker check on,
   Cloud Run answers 403 before the request reaches the application.
4. An unauthenticated `GET /api/health` must answer from the application. The
   first start also applies the migrations; the log shows them.

### 4. Site service

1. Build the site image from `frontend/Dockerfile` with the seven build
   arguments: `NEXT_PUBLIC_API_URL` is the API's address with `/api`, and the
   other six are the Firebase web app values. Leave the value guard on. Push
   the image.
2. Create the service `ecommerce-web` from that image, with public access and
   without any environment value.
3. `GET /health` must answer.

### 5. Join the two

1. Set the API's `CORS_ALLOW_ORIGINS` to the exact address of the site, never
   `*`, and deploy the API again. Until this is right, the browser refuses the
   API's answers, while server-rendered pages still work.
2. Add the site's host to Firebase **Authorized Domains**.
3. Make the first platform owner with `backend/scripts/promote_super_admin.sh`,
   a verified Firebase user id, and an approved database command. That person
   then creates shops in `/super-admin`. Never use development sign-in or the
   development seed data here.

### 6. Timed call

Set `JOBS_TOKEN` on the API from Secret Manager: a random value of 32
characters or more. Create a Cloud Scheduler job that sends
`POST /api/internal/jobs/expire-guest-orders` to the API every 15 minutes with
the header `X-Jobs-Token`. Without the job, guest orders that a shop never
confirms are not cancelled and keep their stock. Without `JOBS_TOKEN` the
endpoint answers 404. The first call must answer 200 with `expired`, `failed`
and `remaining`.

### 7. Nightly database copy

1. Create a bucket in `asia-south1` that is not public, with a lifecycle rule
   that deletes an object after 30 days.
2. Create a service account for the copy. Give it the right to create objects
   in that bucket and to read the `DATABASE_URL` secret, and nothing else. It
   can then add a copy, but it cannot change or delete an older one.
3. Build the image from `deploy/backup/Dockerfile`, push it, and create a Cloud
   Run job from it that runs as that service account, with `DATABASE_URL` from
   the secret, `BACKUP_BUCKET` set to the bucket's name and
   `BACKUP_SCHEMA=public`.
4. Create a Cloud Scheduler job that runs the Cloud Run job once a night.
5. Run the job once by hand. Its log must show
   `"event":"postgres_backup_stored"` with the object name and the byte count.
   A run that fails ends with an error and reports no stored copy.
6. Do the restore check of `docs/production-operations.md` with that first
   copy.

`BACKUP_SCHEMA=public` matters: Supabase keeps schemas of its own in the same
database, and a plain PostgreSQL cannot restore those. The bucket costs a small
amount, not zero: a copy of the seed data is under 0.1 MB.

### 8. Addresses

Each service gets an address that ends in `run.app`. The shop link, the printed
QR code and the home-screen icon all hold the site's address, so decide on the
address before a shop prints anything.

Cloud Run's own domain mapping is not offered in Mumbai. Google's documentation
names a load balancer or Firebase Hosting for a custom domain there. Neither is
set up. A custom domain also changes `CORS_ALLOW_ORIGINS` and the Authorized
Domains.

To try a new site image before visitors get it, deploy the revision with a tag
and without traffic. The tagged revision has an address of its own; add that
address to `CORS_ALLOW_ORIGINS` and to the Authorized Domains while it is in
use.

## Migration contract

The API applies its embedded migrations before it listens. A migration that
fails stops the start, so Cloud Run keeps the earlier revision. An older image
may take traffic again only if it works with the migrations that already ran;
a failed start does not undo a migration.

## Rollback

1. Stop a deployment when a health or startup probe fails.
2. Send the traffic of the failing service to its previous revision.
3. Before you go back with the API, decide whether the older image works with
   the schema as it is now.
4. If the data itself must go back, restore into a new database as
   `docs/production-operations.md` says, check it, and then change the
   `DATABASE_URL` secret.
5. Check `/api/health`, a shop page, the cart, an order, the admin order list
   and an order status change.

Do not change production rows by hand as a shortcut, unless the exact SQL is
checked and written into the incident notes first.

## Launch gate

Before the first shop goes live: CI passed for the commit, the three images
build, both health addresses answer, the migrations ran, a platform owner and
each shop administrator can sign in, each shop placed and handled one test
order, the policy pages are right, the dependency checks pass, one nightly copy
was restored, and the checks below are done. Keep the filled evidence outside
the repository when it holds addresses or account details.

## Checks on the first deployment

A laptop showed these with the site image under a 512 MB limit and a local
API. The laptop cannot show Cloud Run, Supabase, Cloudinary or a phone, so
repeat each one on the first deployment:

1. Language routing (`frontend/src/proxy.ts`): `/<shop>` answers in English,
   `/hi/<shop>` and `/kn/<shop>` answer in Hindi and Kannada, and the language
   switch sets the `NEXT_LOCALE` cookie and keeps the choice on the next visit.
2. A shop, category or product that does not exist answers HTTP 404.
3. A shop home page, a category page and a product page arrive with their
   content in the HTML. A change in the admin area shows on the storefront
   within about a minute, because those pages are cached for 60 seconds.
4. `/health` answers and is not redirected to a language prefix.
5. Upload one product picture and open the shop on a phone. In the browser's
   network list the card picture must come from an address that holds
   `/upload/f_auto,q_auto,c_limit,w_`. This resizing was not tried with a real
   Cloudinary account. If the account refuses it ("strict transformations"),
   the page still shows the picture in the full size of the upload; then allow
   transformations in the Cloudinary security settings.
6. On an Android phone open a shop in Chrome and choose "Add to Home screen".
   The icon must carry the shop's name and open the shop without the address
   bar. Do the same for `/admin` after a shop administrator signed in.
7. Client address for the rate limits. Open the site from two networks, for
   example home Wi-Fi and mobile data, then read the `client_ip` field of the
   API request log for both. If both show the same address, the API sees Cloud
   Run's front end and not the customer, and all customers share each rate
   limit (`docs/production-operations.md`, "Limits to know"). Then set
   `TRUSTED_PROXIES` to the address ranges that Google documents for that
   front end, and repeat the check.
8. The first request after a quiet time. Leave the site alone for 20 minutes,
   then time a shop page and a cart change. Both services start from nothing,
   so this is the slowest a customer will see. A minimum of one instance
   removes the wait and is not free.
9. The database through the pooler. The API's first start ran every migration,
   and the first nightly copy and its restore passed.

## Launch verification

After an approved deployment, export the values that the evidence template
names and run:

```bash
backend/scripts/verify_launch_readiness.sh
```

It makes live HTTP and database calls and needs its own approval. It asks for
a second site address (`PREVIEW_BASE_URL`); use the tagged revision of step 8.

## Uptime monitoring

`backend/scripts/check_uptime.sh` checks the site's `/health` and the API's
`/api/health`. Decide how often it runs with the cost in mind: each call starts
an instance that was idle.

## References

- [Cloud Run locations and domain mapping](https://docs.cloud.google.com/run/docs/locations)
- [Cloud Run custom domains](https://docs.cloud.google.com/run/docs/mapping-custom-domains)
- [Cloud Run public access](https://docs.cloud.google.com/run/docs/authenticating/public)
- [Cloud Run reserved environment values](https://cloud.google.com/run/docs/configuring/services/environment-variables#reserved)
- [Supabase connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase Data API hardening](https://supabase.com/docs/guides/database/hardening-data-api)
- [Supabase backups](https://supabase.com/docs/guides/platform/backups)
- [Next.js `output: "standalone"`](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)
