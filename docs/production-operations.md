# Production Operations

How to keep the service running once it is deployed: Netlify for the site,
Cloud Run for the API, Neon for PostgreSQL. One person can run it.

Nothing in this document was checked against a live account. No deployment
existed when it was written (2026-12-03). A statement about a provider is what
the configuration in this repository asks for, not what a provider confirmed.

## What needs attention, and when

| When | What |
|---|---|
| Never, in normal use | The service has no daily task. Shops work in their admin area. |
| After each deployment | The checks in `docs/deployment-runbook.md`; write the results into a copy of `docs/launch-evidence-template.md`. |
| Weekly | Look at the Cloud Scheduler job (below) and at the newest database backup. |
| Every three months | Restore a backup into an empty database and run the retention helper. |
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
  `DATABASE_CONN_MAX_LIFETIME_MINUTES` sets how long one lives. Keep them below
  the limit of the Neon plan, with room for a migration and for a restore
  check. Use Neon's pooled connection string, with TLS required, and keep it
  only in the Cloud Run secret store.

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

Turn on daily backups at the database provider, keep them for 14 days or more,
and turn on point-in-time recovery if the plan has it. Keep the backup
credentials apart from the credentials the API runs with.

To take a copy yourself, give the helper `DATABASE_URL` and a private folder
outside the repository:

```bash
BACKUP_DIR=/path/to/private/backups ./backend/scripts/backup_postgres.sh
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
needs `jq`. Decide how often it runs with the cost in mind: every call to the
API health check wakes the instance and the database.

`backend/scripts/verify_launch_readiness.sh` runs HTTP and database checks
against the live service. A pass shows only that the values and rows it was
given were right at that moment. It is not a load test and not a restore test.

## When something breaks

Follow `docs/incident-checklist.md`.

## References

- [Netlify Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)
- [Cloud Run request-based billing](https://cloud.google.com/run/docs/configuring/services/billing-settings)
- [Cloud Run instance scaling](https://cloud.google.com/run/docs/about-instance-autoscaling)
- [Neon endpoint and pooled-connection guidance](https://neon.com/docs/manage/endpoints/)
