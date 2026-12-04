# Production Operations

How to keep the service running once it is deployed: one Render web service
that holds the site and the API, and Supabase for PostgreSQL. One person can
run it.

Nothing in this document was checked against a live account. No deployment
existed when it was written (2026-12-03). A statement about a provider is what
the configuration in this repository and the provider's own pages say, not what
a deployment confirmed.

Render says about its free web services: "Do not use them for production
applications." The limits of the free plan are in "Limits to know" below.

## What needs attention, and when

| When | What |
|---|---|
| Never, in normal use | The service has no daily task. Shops work in their admin area. |
| After each deployment | The checks in `docs/deployment-runbook.md`; write the results into a copy of `docs/launch-evidence-template.md`. |
| Weekly | Look at the last answers of the timed call (below) and at the newest run of the nightly copy workflow and the size of its artifact. |
| Every three months | Restore a database copy into an empty database and run the retention helper. |
| When a shop joins | Create it in `/super-admin` (below). |

## How a shop learns of a new order

A shop sees a new order only while its admin area is open in a browser. The
page asks for the count of waiting orders every 30 seconds, shows a message and
plays a sound. There is no SMS, e-mail or push message. Tell each shop to keep
the admin area open during its hours, or to install it on the phone's home
screen and open it often.

The customer's order page helps: while the order waits, it offers a WhatsApp
message to the shop with the order number and the total. It appears only when
the shop has a WhatsApp number in its settings, so make sure each shop sets one.

A guest order that the shop does not confirm within 24 hours is cancelled by
the timed job and its stock returns.

## The timed job

The API has no timer of its own, because the free Render service sleeps
without requests and can restart at any time. Supabase Cron calls
`POST /api/internal/jobs/expire-guest-orders` every 10 minutes with the header
`X-Jobs-Token`. It calls between 00:00 and 17:59 UTC, which is 05:30 to 23:29
in India. The answer has `expired`, `failed` and `remaining`.

`deploy/supabase-timed-call.sql` holds the SQL that sets the call up and the
queries that show its last calls and answers. The same call keeps the service
awake during shop hours. At night the service sleeps, so the job does not run
then. A guest order that reaches its 24 hours at night is cancelled by the first
call of the morning.

- If the job stops, unconfirmed guest orders stay open and keep their stock.
  The sign in a shop is stock that does not come back.
- `failed` above 0 means that one or more orders could not be cancelled; the
  API log has a line `failed to expire guest order` with the order id.
- `remaining: true` means that the batch of 50 was full. The next call
  continues.
- Known limit: the job takes the 50 oldest orders each time. If 50 orders fail
  every time, newer ones are never reached. Fix or cancel the failing orders by
  hand first.
- Without `JOBS_TOKEN` on the service the endpoint answers 404. Render makes
  the value once, and the SQL of the timed call must carry the same value.
- Supabase's pages do not say whether Cron is part of the free plan. This is
  not confirmed here; check it when you set the call up.

## What a shop controls itself

In **Admin → Settings** a shop can stop new orders for a time with a message
for customers, set its UPI address, turn pickup and delivery on or off, list
the PIN codes it delivers to, and write its refund note. A change reaches the
storefront pages within about 60 seconds, because those pages are cached for
that long. The order endpoint itself reads the settings at once, so an order
against a stopped shop is refused immediately.

## Adding a shop

1. The future shop administrator signs in to the site once, so that an account
   exists.
2. The platform owner opens `/super-admin`, creates the shop and assigns that
   account as its administrator. One administrator manages one shop.
3. The administrator fills in the settings, categories and products, and places
   one test order from a phone.

The first platform owner is made with
`backend/scripts/promote_super_admin.sh` (see the deployment runbook). Never
use development sign-in or the development seed data in production.

## Working in a shop as the platform owner

On `/super-admin`, **Open admin area** in the row of a shop opens that shop's
admin area for the platform owner. A bar at the top names the shop, and **Back
to platform** closes it. Use it to help a shop: look at its orders, correct a
product, fill in its settings.

- The owner has the rights of the shop's administrator there. A change is a
  real change of the shop.
- Each change goes into the audit log with the owner's user id and the role
  `super_admin`, so it can be told apart from the shop's own changes. A picture
  upload is recorded in `image_assets`, not in the audit log.
- The admin area of an inactive shop stays closed. Activate the shop first.
- The open shop is kept for one browser tab. A new tab starts on the platform
  page, and a sign-out closes the shop.
- The owner hears the new-order sound of the open shop while its admin area is
  open, as its administrator does.

## Limits to know

- **One instance.** The free Render service runs as one instance with 512 MB of
  memory and 0.1 CPU. The site and the API share it. Render has no shell access
  and no persistent disk for a free service; the file system is lost on a
  restart.
- **Sleep and restarts.** The service sleeps after 15 minutes without an
  inbound request, and the next request takes about one minute. Render says it
  "might restart a Free web service at any time". The timed call keeps the
  service awake between 05:30 and 23:29 in India and stops at night on purpose.
  Do not add a monitor only to keep the service awake at night; see the free
  hours in the next point.
- **Free hours.** The free plan gives 750 instance hours in a calendar month for
  the whole workspace. A sleeping service uses none. When the hours are used
  up, Render suspends every free service until the next month, and the site
  does not open. One service that is always awake uses 744 hours in a month of
  31 days, so there is room for one service only, and a call at night would use
  the margin. Do not put a second free service in the same workspace.
- **Cached pages and rate limits are kept in memory.** The site keeps its
  cached shop pages inside the instance. With one instance every visitor sees
  a shop's change at the same time. A restart or a sleep empties the cache, and
  the first request builds each page again.
- **Rate limits are kept in memory**, per client address: sign-in 10, orders 5,
  inquiries 5, picture uploads 10, order reads 60 and cart changes 120 requests
  per minute. A restart or a sleep resets them. This is correct for one
  instance only. Before the service runs on more than one instance, move the
  limits to a shared store or to the edge.
- **Client address.** Every API request comes from the site on 127.0.0.1, so
  the image sets `TRUSTED_PROXIES=127.0.0.1/32` and the API reads the
  visitor's address from a header. `render.yaml` names no header
  (`TRUSTED_PLATFORM` is empty), so the API takes the last address of
  `X-Forwarded-For`: the address that the front end before the container
  wrote. A visitor cannot forge that entry. Render's pages do not say what its
  front end writes there. If it is the address of a Render or Cloudflare
  machine and not of the visitor, many customers share each limit, and 120
  cart changes per minute is then a limit for a large part of the site. The
  first deployment checks this, and the same check says when another header
  is safe to name (`docs/deployment-runbook.md`). Never name a header that a
  visitor can set: each request could then pick its own address and the
  limits would stop nobody. Set `TRUSTED_PROXIES` only to address ranges that
  the provider documents; the API refuses "all addresses".
- **Sign-in.** The API checks Firebase ID tokens with Firebase's public keys.
  It needs no service account. It does not ask Firebase whether a token was
  revoked, so an account that you disable stays signed in until its token
  expires.
- **Database connections.** `DATABASE_MAX_OPEN_CONNS` and
  `DATABASE_MAX_IDLE_CONNS` default to 25, and
  `DATABASE_CONN_MAX_LIFETIME_MINUTES` sets how long one lives. Supabase's
  shared pooler opens at most 15 connections for one user on the smallest
  sizes, so the production example sets 5 and leaves room for the nightly copy
  and for a person with `psql`. Use the session pooler's connection string
  (port 5432) with `sslmode=require`. Keep it in two places only: the Render
  dashboard (`DATABASE_URL`) and the secret of the private repository that
  makes the nightly copy. Put the Supabase project in Singapore
  (`ap-southeast-1`), next to the Render service.
- **A quiet database is paused.** Supabase pauses a free project after one
  week without activity. The timed call reaches the database every 10 minutes
  during shop hours. If that call stops for a week, the project can pause; start
  it again in the Supabase dashboard, then repair the call.

## Data retention

| Data | Kept for |
|---|---|
| Access-token hashes of ended guest orders | 90 days |
| Guest carts that nobody uses | 30 days |
| Closed inquiries | 180 days, unless there is a dispute |
| Audit log | 1 year at least |
| Orders | 7 years, unless law asks for longer |

A guest's cart id and order access token live in the customer's browser; the
database holds only the hash of the token.

The retention helper deletes what is older than these times. It needs
`DATABASE_URL` in its environment. Run it without changes first:

```bash
./backend/scripts/run_retention.sh
```

Read the counts, then apply:

```bash
APPLY_RETENTION=1 ./backend/scripts/run_retention.sh
```

The helper refuses a time shorter than the table above, unless
`ALLOW_SHORT_RETENTION=1` is set for a trial on a database that is not
production.

## Backups and restore

Supabase's free plan makes no backups. A scheduled GitHub Actions workflow
makes one copy each night. Its file is `deploy/nightly-copy.workflow.yml`. The
owner puts it into a **private** repository as
`.github/workflows/nightly-copy.yml`. Never use a public repository: every
person who can read a repository can download the files that its workflows
store, and the copy holds the names, phone numbers and addresses of customers.

The workflow runs `backend/scripts/backup_postgres.sh` with
`BACKUP_SCHEMA=public` in a `postgres:18-alpine` container and stores the dump
as a workflow artifact for 30 days. It starts at 20:30 UTC, which is 02:00 in
India. GitHub can start a timed run late. The private repository needs one
secret, `DATABASE_URL`: the same session pooler address that the API uses. The
copy holds the `public` schema, which is all of the application's data;
Supabase's own schemas are left out, because a plain PostgreSQL cannot restore
them.

Each week, open the newest run of the workflow in the private repository. Check
that it succeeded and look at the size of its artifact. A run that failed shows
an error and stores no artifact.

The workflow's container carries the PostgreSQL 18 tools. To read or restore one
of its copies you need `pg_restore` and `psql` of version 18 or newer.

To restore a copy, download its artifact from the run page and unpack it. The
file is `ecommerce-TIMESTAMP.dump`.

To take a copy yourself, give the helper `DATABASE_URL`, `BACKUP_SCHEMA=public`
and a private folder outside the repository:

```bash
BACKUP_SCHEMA=public BACKUP_DIR=/path/to/private/backups ./backend/scripts/backup_postgres.sh
```

To prove that a copy can be restored, restore it into an empty database, never
into the live one. Put that database's address in `RESTORE_DATABASE_URL`:

```bash
BACKUP_FILE=/path/to/private/backups/ecommerce-TIMESTAMP.dump ALLOW_RESTORE_OVERWRITE=1 ./backend/scripts/verify_restore.sh
```

The helper needs `ALLOW_RESTORE_OVERWRITE=1` and refuses a target equal to
`DATABASE_URL`. A backup file holds customer data: keep it readable by its
owner only, and never in the repository.

For a real recovery: stop writes, choose a backup or a point in time that is
known to be good, restore into a new database, let the API apply its
migrations, compare the row counts of shops, users, products, orders, order
items, carts and audit logs, run the smoke checks, and only then point
`DATABASE_URL` at the new database. Keep the old one, read-only, until the
incident is closed.

## Requests about customer data

There is no screen for this yet. On a request to delete or close an account:
confirm who asks, look for open orders or a dispute, then blank the profile and
contact fields that may go. Order and audit rows stay, because the law asks for
them. Write down what you did, when, and for whom, outside the application
database.

## Pictures nobody uses

A picture that was uploaded and then replaced stays at Cloudinary. To clean up,
compare `image_assets.secure_url` with the pictures of products, categories and
shop branding, and delete at the provider only what nothing refers to. Write
down the public ids you deleted.

## Monitoring

`backend/scripts/check_uptime.sh` reads `FRONTEND_HEALTH_URL` and
`BACKEND_HEALTH_URL`, checks the site's `/health` and the API's `/api/health`,
and prints one line for each result, with `backend_alert` on a failure. It
needs `jq`. Decide how often it runs with the free hours in mind: a call that
arrives at night wakes the sleeping service, which then stays awake for at
least 15 minutes and uses instance hours.

`backend/scripts/verify_launch_readiness.sh` runs HTTP and database checks
against the live service. A pass shows only that the values and rows it was
given were right at that moment. It is not a load test and not a restore test.

## When something breaks

Follow `docs/incident-checklist.md`.

## References

- [Supabase connection methods and pool sizes](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase backups](https://supabase.com/docs/guides/platform/backups)
