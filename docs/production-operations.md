# Production Operations

How to keep the service running once it is deployed: Cloud Run for the site
and for the API, Supabase for PostgreSQL, all in Mumbai. One person can run it.

Nothing in this document was checked against a live account. No deployment
existed when it was written (2026-12-03). A statement about a provider is what
the configuration in this repository asks for, not what a provider confirmed.

## What needs attention, and when

| When | What |
|---|---|
| Never, in normal use | The service has no daily task. Shops work in their admin area. |
| After each deployment | The checks in `docs/deployment-runbook.md`; write the results into a copy of `docs/launch-evidence-template.md`. |
| Weekly | Look at the two Cloud Scheduler jobs (below) and at the newest database copy in the bucket. |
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

The API has no timer of its own, because Cloud Run may stop the instance
between requests. Cloud Scheduler calls
`POST /api/internal/jobs/expire-guest-orders` every 15 minutes with the header
`X-Jobs-Token`. The answer has `expired`, `failed` and `remaining`.

- If the job stops, unconfirmed guest orders stay open and keep their stock.
  The sign in a shop is stock that does not come back.
- `failed` above 0 means that one or more orders could not be cancelled; the
  API log has a line `failed to expire guest order` with the order id.
- `remaining: true` means that the batch of 50 was full. The next call
  continues.
- Known limit: the job takes the 50 oldest orders each time. If 50 orders fail
  every time, newer ones are never reached. Fix or cancel the failing orders by
  hand first.
- Without `JOBS_TOKEN` on the service the endpoint answers 404.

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

## Limits to know

- **One API instance.** The Cloud Run template asks for `minScale=0` and
  `maxScale=1` with request-based billing. The cost is a slow first request
  after an idle time. Do not add a monitor only to keep the instance warm
  without deciding on its cost.
- **One site instance.** The site keeps its cached shop pages inside the
  instance. With one instance every visitor sees a shop's change at the same
  time. A new instance starts with an empty cache and builds each page on its
  first request.
- **Rate limits are kept in memory**, per client address: sign-in 10, orders 5,
  inquiries 5, picture uploads 10, order reads 60 and cart changes 120 requests
  per minute. This is correct for one instance only. Before `maxScale` goes
  above 1, move the limits to a shared store or to the edge.
- **Client address.** `TRUSTED_PROXIES` is empty, so the API takes the address
  of its direct peer as the client. If Cloud Run puts its own front end there,
  all customers share each limit, and 120 cart changes per minute is then a
  limit for the whole site (inference, not measured). Check 7 of the first
  deployment in the runbook measures this. Set `TRUSTED_PROXIES` only to
  address ranges that the provider documents; the API refuses "all addresses".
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
  with `sslmode=require`, and keep it only in Secret Manager.
- **A quiet database is paused.** Supabase pauses a free project after one
  week without activity. The timed job reaches the database every 15 minutes.
  If that job stops for a week, the project can pause; start it again in the
  Supabase dashboard, then repair the job.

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

Supabase's free plan makes no backups. A Cloud Run job makes one copy each
night with `backend/scripts/backup_to_bucket.sh` and stores it in a Cloud
Storage bucket as `ecommerce/ecommerce-TIMESTAMP.dump`. The bucket deletes a
copy after 30 days. The job's account can add a copy and cannot change or
delete one. The copy holds the `public` schema, which is all of the
application's data; Supabase's own schemas are left out, because a plain
PostgreSQL cannot restore them.

Each week, look at the newest object in the bucket: its date and its size. A
run that worked writes a log line with `"event":"postgres_backup_stored"`. A
run that failed ends with an error and writes no such line.

The job's image carries the PostgreSQL 18 tools. To read or restore one of its
copies you need `pg_restore` and `psql` of version 18 or newer.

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
needs `jq`. Decide how often it runs with the cost in mind: every call starts
an instance that was idle.

`backend/scripts/verify_launch_readiness.sh` runs HTTP and database checks
against the live service. A pass shows only that the values and rows it was
given were right at that moment. It is not a load test and not a restore test.

## When something breaks

Follow `docs/incident-checklist.md`.

## References

- [Cloud Run request-based billing](https://cloud.google.com/run/docs/configuring/services/billing-settings)
- [Cloud Run instance scaling](https://cloud.google.com/run/docs/about-instance-autoscaling)
- [Supabase connection methods and pool sizes](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase backups](https://supabase.com/docs/guides/platform/backups)
