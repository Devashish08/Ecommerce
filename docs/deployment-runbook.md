# Deployment Runbook

Last updated: 2026-12-03

The service runs on free plans that ask for no payment card:

| Part | Where | Region |
|---|---|---|
| Site (`frontend/`) and API (`backend/`) | One Render web service, `ecommerce-shops`, free plan | Singapore |
| PostgreSQL | Supabase, used only as a database | Singapore (`ap-southeast-1`), next to the service |
| Timed call | Supabase Cron, in the same database | with the database |
| Nightly database copy | A GitHub Actions workflow in a private repository | set by GitHub |
| Sign-in, pictures | Firebase Authentication (free Spark plan), Cloudinary | set by the provider |

This document prepares a deployment. Nothing in it was run against a provider
account. A statement about a provider is what its documentation said on
2026-12-03, not what an account confirmed.

## What the free plan means

Read this before a shop depends on the service. The statements are from
Render's documentation.

- Render says about free web services: "Do not use them for production
  applications." It also says: "Render might restart a Free web service at any
  time."
- The service has 512 MB of memory and 0.1 CPU.
- It sleeps after 15 minutes without a request. The next request takes about
  one minute.
- A workspace gets 750 free instance hours in a calendar month. A sleeping
  service uses none. When the hours are used up, Render suspends every free
  service until the next month. One service that never sleeps uses 744 hours
  in a month of 31 days. That is why the site and the API are one service, and
  why the timed call stops at night.
- There is no shell access and no disk that survives a restart. The
  application keeps nothing on the disk.

## What the repository holds

- `Dockerfile` builds one image with the site and the API. The site listens
  on `PORT`. The API listens on port 8081 inside the container.
- `deploy/start.mjs` starts the API beside the site. When the API process
  ends, it ends the container, so that Render starts a new one.
- `render.yaml` describes the service for Render (a "Blueprint"). It holds no
  secret: each secret is typed into the Render dashboard, or Render makes it.
- `deploy/supabase-timed-call.sql` sets up the timed call.
- `deploy/nightly-copy.workflow.yml` is the workflow of the nightly copy. It
  goes into a private repository, not into this one.
- `backend/.env.production.example` and `frontend/.env.production.example`
  name every value.

How the two parts work together in the container:

- The site passes each request for `/api/...` to the API. The browser
  therefore calls the site's own address, and the image holds
  `NEXT_PUBLIC_API_URL=/api`. The image does not hold the public address, so
  the same image works with a custom domain.
- Server-rendered pages call the API directly on `127.0.0.1`.
- `/health` answers from the site alone. `/api/health` goes through the site
  to the API and to the database. Render uses `/api/health`.
- The API applies the database migrations when it starts and listens only
  after they pass.
- Next.js compiles the `NEXT_PUBLIC_*` values into the pages. The six Firebase
  values are build arguments, and one image serves one Firebase project. A
  build without them stops; none of them is a secret.

## Local checks

Run from the repository root:

```bash
bash scripts/check_deployment_manifests.sh
bash scripts/test_dependency_workflow.sh
bash scripts/test_frontend_hosted_env_guard.sh
bash backend/scripts/test_backup_postgres.sh
bash backend/scripts/test_verify_restore.sh
bash backend/scripts/test_verify_launch_readiness_guards.sh
bash backend/scripts/test_verify_launch_readiness_success.sh
```

For a trial of the image on a laptop, turn the value guard off for that one
build, and give the container the API's values in a file that is not in the
repository:

```bash
docker build -t ecommerce-shops:local \
  --build-arg REQUIRE_FRONTEND_HOSTED_ENV=false \
  --build-arg NEXT_PUBLIC_FIREBASE_API_KEY=local \
  --build-arg NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=local.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_PROJECT_ID=local \
  --build-arg NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=local.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=0 \
  --build-arg NEXT_PUBLIC_FIREBASE_APP_ID=local .
docker run --rm --network host --cpus 0.1 --memory 512m \
  --env-file /path/outside/the/repository/api.env \
  -e PORT=3000 -e CORS_ALLOW_ORIGINS=http://127.0.0.1:3000 \
  ecommerce-shops:local
```

`CORS_ALLOW_ORIGINS` must hold the address that the browser shows. Without it
the pages open, and every change (cart, order, admin) answers 403.

Never deploy an image that was built with the guard off.

## Provider steps

Each step needs a person with access to that provider. Write the results into
a copy of `docs/launch-evidence-template.md`. Put no credential into this
repository, into a shell history or into a chat.

### 1. Database (Supabase)

1. Create a project in Singapore (`ap-southeast-1`), the region of the Render
   service.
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
5. That string goes into two places only: the Render dashboard (step 4) and
   the secret of the private repository (step 7).

The pooler opens at most 15 database connections for one user on the smallest
sizes. `DATABASE_MAX_OPEN_CONNS=5` leaves room for the nightly copy and for a
person with `psql`.

The free plan has no backups, and Supabase pauses a free project after one week
without activity. Step 7 covers the first. The timed call of step 6 runs in the
database and reaches it again through the API, which should count as activity
(inference, not confirmed with Supabase).

### 2. Sign-in (Firebase)

Create the project on the free Spark plan, and a web app in it. Turn on the
Google sign-in method. The six values of the web app go into the Render
service (step 4). The API checks ID tokens with Firebase's public keys and
needs no service account.

Phone sign-in sends an SMS, which Firebase offers on its paid Blaze plan only.
The site hides the phone form unless the image is built with
`NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED=true`. Customers sign in with Google, or
order as guests without an account. Shop administrators sign in with Google.

### 3. Pictures (Cloudinary)

Create a free account. The API needs the cloud name, the API key and the API
secret (step 4). It does not start in production without them.

### 4. Service (Render)

1. Sign up to Render with the GitHub account that owns this repository, and
   give Render access to this repository only.
2. Choose **New → Blueprint**, select the repository and the branch. Render
   reads `render.yaml`.
3. Render asks for each value that the file marks with `sync: false`. Type
   the six Firebase values, `FIREBASE_PROJECT_ID`, the three Cloudinary values
   and `DATABASE_URL`. Render makes `JOBS_TOKEN` itself.
4. Start the deploy. Render builds the image and gives the environment values
   to the build as build arguments. The first start also applies the
   migrations; the log shows them.
5. The deploy is live when `/api/health` answers. If it does not answer
   within 15 minutes, Render cancels the deploy.

`render.yaml` has `autoDeployTrigger: off`. A later version goes live only
when a person presses **Manual Deploy** in the dashboard.

The API must allow the site's public address as an origin, because the site
passes the browser's `Origin` header on. The service takes that address from
Render (`RENDER_EXTERNAL_URL`) when `CORS_ALLOW_ORIGINS` is not set; the log
has a line that says so.

### 5. After the first deploy

1. Add the service's host (`<name>.onrender.com`) to Firebase **Authorized
   Domains**. Without it Google sign-in fails.
2. Make the first platform owner with `backend/scripts/promote_super_admin.sh`,
   a verified Firebase user id, and an approved database command. That person
   then creates shops in `/super-admin`. Never use development sign-in or the
   development seed data here.

### 6. Timed call

Open `deploy/supabase-timed-call.sql`, replace the address and the token in a
copy, and run it once in the SQL editor of the Supabase project. The token is
the value of `JOBS_TOKEN` in the Render dashboard. Do not save the copy.

The database then sends `POST /api/internal/jobs/expire-guest-orders` with the
header `X-Jobs-Token` every 10 minutes from 05:30 to 23:29 India time. The
call does two things:

- It cancels guest orders that a shop did not confirm in 24 hours, and gives
  their stock back. Without it those orders keep their stock.
- It keeps the service awake during shop hours. At night the service sleeps,
  and the first visitor waits about one minute. Eighteen hours a day are about
  560 of the 750 free hours in a month of 31 days, before any visit at night.

The queries at the end of the SQL file show the last calls and their answers.
The first answer must have the status code 200. Supabase's documentation does
not say whether Cron and `pg_net` are part of the free plan. If the first
statement fails, use another free service that can send a timed HTTP request
with a header, and keep the same times.

### 7. Nightly database copy

1. Create a private repository in the same GitHub account. Never use a public
   repository: every person who can read a repository can download the files
   that its workflows store, and the copy holds customer names, phone numbers
   and addresses.
2. Put `deploy/nightly-copy.workflow.yml` into it as
   `.github/workflows/nightly-copy.yml`.
3. Add the repository secret `DATABASE_URL` with the session pooler string.
4. Start the workflow once by hand (**Actions → Nightly database copy → Run
   workflow**). The run must end green and must show one stored artifact.
5. Do the restore check of `docs/production-operations.md` with that first
   copy.

The workflow stores each copy for 30 days. It reads the copy script from the
`main` branch of this repository, so it works only after this version is on
`main`. The copy holds the schema `public` only: Supabase keeps schemas of its
own in the same database, and a plain PostgreSQL cannot restore those.

The workflow was not run on GitHub. Its copy command ran on a laptop against a
local PostgreSQL 16 and wrote a copy that `pg_restore` can read.

### 8. Addresses

The service gets an address that ends in `onrender.com`. The shop link, the
printed QR code and the home-screen icon all hold the site's address, so decide
on the address before a shop prints anything.

Render's documentation includes two custom domains in a Hobby workspace. For a
custom domain:

1. Add the domain in the Render dashboard and set the DNS record that Render
   shows.
2. Set `CORS_ALLOW_ORIGINS` in the Render dashboard to both addresses,
   separated by a comma, and deploy again. Without this every change from the
   new address answers 403.
3. Add the domain to the Firebase Authorized Domains.
4. Put the new address into the timed call of step 6.

The image needs no new build for a new address.

## Migration contract

The API applies its embedded migrations before it listens. A migration that
fails ends the API, the container ends with it, and `/api/health` never
answers, so Render keeps the earlier version. An older version may take
traffic again only if it works with the migrations that already ran; a failed
start does not undo a migration.

## Rollback

1. A deploy whose health check fails does not take traffic. Read its log.
2. To go back, deploy the earlier commit again from the Render dashboard.
3. Before you go back, decide whether the older version works with the schema
   as it is now.
4. If the data itself must go back, restore into a new database as
   `docs/production-operations.md` says, check it, and then change
   `DATABASE_URL` in the Render dashboard and in the private repository.
5. Check `/api/health`, a shop page, the cart, an order, the admin order list
   and an order status change.

Do not change production rows by hand as a shortcut, unless the exact SQL is
checked and written into the incident notes first.

## Launch gate

Before the first shop goes live: CI passed for the commit, the image builds
with the value guard on, both health addresses answer, the migrations ran, a
platform owner and each shop administrator can sign in, each shop placed and
handled one test order, the policy pages are right, the dependency checks pass,
one nightly copy was restored, and the checks below are done. Keep the filled
evidence outside the repository when it holds addresses or account details.

## Checks on the first deployment

A laptop showed these with the image under a limit of 0.1 CPU and 512 MB. The
laptop cannot show Render, Supabase, Cloudinary or a phone, so repeat each one
on the first deployment:

1. Language routing (`frontend/src/proxy.ts`): `/<shop>` answers in English,
   `/hi/<shop>` and `/kn/<shop>` answer in Hindi and Kannada, and the language
   switch sets the `NEXT_LOCALE` cookie and keeps the choice on the next visit.
2. A shop, category or product that does not exist answers HTTP 404.
3. A shop home page, a category page and a product page arrive with their
   content in the HTML. A change in the admin area shows on the storefront
   within about a minute, because those pages are cached for 60 seconds.
4. `/health` and `/api/health` answer and are not redirected to a language
   prefix.
5. Add a product to the cart in a browser. If the cart stays empty and the
   browser's network list shows 403, the API does not allow the site's address
   as an origin: read "Service (Render)" above.
6. Upload one product picture of about 4 MB and open the shop on a phone. In
   the browser's network list the card picture must come from an address that
   holds `/upload/f_auto,q_auto,c_limit,w_`. This resizing was not tried with a
   real Cloudinary account. If the account refuses it ("strict
   transformations"), the page still shows the picture in the full size of the
   upload; then allow transformations in the Cloudinary security settings.
7. On an Android phone open a shop in Chrome and choose "Add to Home screen".
   The icon must carry the shop's name and open the shop without the address
   bar. Do the same for `/admin` after a shop administrator signed in.
8. Client address for the rate limits. `render.yaml` names no header, so the
   API takes the last address of `X-Forwarded-For`, which a visitor cannot
   forge. Open the site from two networks, for example home Wi-Fi and mobile
   data, add a product to the cart on each, then read the `client_ip` field of
   the API request lines in the Render log.
   - Each line shows the public address of its network: nothing to change.
   - The lines show `127.0.0.1`, or the same address for both networks:
     visitors share rate limits (`docs/production-operations.md`, "Limits to
     know"). Then try the header `CF-Connecting-IP`: set
     `TRUSTED_PLATFORM=CF-Connecting-IP` in the Render dashboard, deploy, and
     send one request with a forged value,
     `curl -H 'CF-Connecting-IP: 203.0.113.9' https://<site-address>/api/health`.
     Keep the setting only if the log shows your real address for that
     request. If it shows `203.0.113.9`, a visitor can choose the address, and
     the rate limits would stop nobody: remove the setting again.

   Render's documentation does not describe these headers, so this check is
   the only proof.
9. The first request after a sleep. Leave the site alone outside the hours of
   the timed call, then time a shop page. This is the slowest a customer will
   see.
10. Memory. After a day of use, read the memory graph of the service in the
    Render dashboard. On the laptop the container used about 85 MB of the
    512 MB.
11. The database through the pooler. The API's first start ran every
    migration, and the first nightly copy and its restore passed.

## Launch verification

After an approved deployment, export the values that the evidence template
names and run:

```bash
backend/scripts/verify_launch_readiness.sh
```

It makes live HTTP and database calls and needs its own approval. With one
service, `FRONTEND_BASE_URL` and `BACKEND_BASE_URL` are the same address and
`NEXT_PUBLIC_API_URL` is `/api`. `PREVIEW_BASE_URL` is for a host that offers
a second deployment of the site; leave it out here.

## Uptime monitoring

`backend/scripts/check_uptime.sh` checks `/health` and `/api/health`. Each
check from outside wakes a sleeping service and uses free hours. A monitor
that checks all day and all night keeps the service awake for the whole
month, which leaves 6 spare hours in a month of 31 days.

## References

- [Render free plan](https://render.com/docs/free)
- [Render Blueprint file](https://render.com/docs/blueprint-spec)
- [Render health checks](https://render.com/docs/health-checks)
- [Render Docker services](https://render.com/docs/docker)
- [Render environment values](https://render.com/docs/environment-variables)
- [Supabase connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase Data API hardening](https://supabase.com/docs/guides/database/hardening-data-api)
- [Supabase backups](https://supabase.com/docs/guides/platform/backups)
- [Next.js `output: "standalone"`](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)
