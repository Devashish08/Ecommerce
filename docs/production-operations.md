# Production Operations Runbook

Last updated: 2026-05-31

This runbook records MVP production policies that are not enforced fully by code
yet but must be followed before and during launch.

## Rate Limiting

Current backend rate limiting is in-memory per API process. This is acceptable
for local development, preview deployments, and a single production API
instance.

Before running more than one API instance, replace or front this with a
distributed limiter:

- Preferred: managed edge or API gateway rate limiting in front of the Go API.
- Acceptable: Redis-backed limiter such as Upstash Redis or managed Redis.
- Required keys: client IP, route group, and where authenticated, user ID.
- Required route groups: auth, checkout/order creation, inquiry creation, image
  upload, and high-volume cart writes.
- Required behavior: return HTTP 429 with `Retry-After`.

Do not scale API replicas horizontally until distributed rate limiting is
configured and smoke-tested.

## Data Retention

Guest cart session IDs are browser-local identifiers only. They can be cleared
by the customer or by browser storage cleanup.

Guest order access tokens are stored client-side in `localStorage` by order ID
and sent only to guest order detail and guest cancellation endpoints. The
backend stores only token hashes. Retention policy:

- Remove guest order access token hashes 90 days after an order reaches
  `delivered` or `cancelled`.
- Remove abandoned guest carts and cart items after 30 days of inactivity.
- Keep order records for 7 years unless local law or accounting requirements
  require a longer period.
- Keep closed inquiries for 180 days unless they are attached to an unresolved
  dispute or support case.
- Keep audit logs for at least 1 year.

Run the retention helper in dry-run mode first:

```bash
DATABASE_URL=<production-postgres-url> \
./backend/scripts/run_retention.sh
```

Apply retention only after reviewing the dry-run counts:

```bash
DATABASE_URL=<production-postgres-url> \
APPLY_RETENTION=1 \
./backend/scripts/run_retention.sh
```

The helper refuses retention windows shorter than the policy minimums unless
`ALLOW_SHORT_RETENTION=1` is set for a deliberate non-production drill.

## PostgreSQL Backups

Minimum production backup policy:

- Enable automated daily PostgreSQL backups.
- Retain daily backups for at least 14 days.
- Enable point-in-time recovery when the hosting provider supports it.
- Store backup credentials separately from application runtime credentials.
- Run a restore drill before launch and then once per quarter.

Backup health checks:

- Confirm the most recent backup completed successfully every day.
- Alert if no successful backup exists for the previous 24 hours.
- Record restore-drill date, backup timestamp, restore target, operator, and
  verification result.

Manual backup command for local drills or provider-initiated backup exports:

```bash
DATABASE_URL=<source-postgres-url> \
BACKUP_DIR=./backups \
./backend/scripts/backup_postgres.sh
```

Restore drill command. Use only a disposable or newly restored target database:

```bash
BACKUP_FILE=./backups/ecommerce-<timestamp>.dump \
RESTORE_DATABASE_URL=<disposable-restore-postgres-url> \
ALLOW_RESTORE_OVERWRITE=1 \
./backend/scripts/verify_restore.sh
```

The restore script refuses to run unless `ALLOW_RESTORE_OVERWRITE=1` is set and
also refuses when `RESTORE_DATABASE_URL` equals `DATABASE_URL`.

The backup script creates the backup directory with owner-only access and writes
dump and metadata files with owner-only read/write permissions. Keep generated
backup files out of the repository and move them only through approved provider
or operator storage.

## PostgreSQL Connection Pool

The API reads database pool limits from environment variables:

- `DATABASE_MAX_OPEN_CONNS`
- `DATABASE_MAX_IDLE_CONNS`
- `DATABASE_CONN_MAX_LIFETIME_MINUTES`

Set these below the managed PostgreSQL plan's maximum connection count, leaving
headroom for migrations, admin tools, provider maintenance connections, and
restore verification. Do not increase API replicas without recalculating the
total possible open connections across all replicas.

## Restore Procedure

1. Pause writes by putting the API in maintenance mode or stopping the API.
2. Choose the newest known-good backup or point-in-time target.
3. Restore into a new PostgreSQL instance, not over the existing production
   database.
4. Run migrations against the restored instance.
5. Verify row counts for shops, users, products, orders, order items, carts, and
   audit logs.
6. Run backend smoke checks against the restored database.
7. Update the API `DATABASE_URL` only after verification passes.
8. Restart the API and verify health, storefront browse, cart read, and admin
   order list.
9. Keep the old database read-only until the incident is closed.

## Customer Data Deletion or Deactivation

Customer data requests are handled manually for MVP.

Process:

1. Verify the requester controls the account phone/email or can provide matching
   order details for guest records.
2. Check for open orders, active disputes, refunds, or legal/accounting holds.
3. If an open order exists, defer deletion until fulfillment/support is closed.
4. For authenticated users with no hold, anonymize profile fields that are not
   required for retained order records.
5. For guest records with no hold, anonymize contact fields on inquiries and
   purge guest token hashes after the retention window.
6. Preserve order totals, item names, item prices, tax/accounting-relevant
   records, and audit logs where legally required.
7. Record the request, operator, action taken, and timestamp outside the
   application database.

Recommended future implementation:

- Add a super-admin customer data workflow.
- Schedule `backend/scripts/run_retention.sh` through the hosting provider or
  operations runner after production backup and restore evidence exists.
- Add export support before deletion/anonymization.

## Image Asset Cleanup

Uploaded image provider metadata is recorded in `image_assets` for each
successful admin upload. For MVP, cleanup is a manual production operation:

1. Query `image_assets` for assets older than the review window.
2. Compare `secure_url` against product image arrays, category `image_url`, and
   shop branding settings.
3. Delete only provider assets that are not referenced by active shop records.
4. Keep a record of provider public IDs deleted, operator, and timestamp.

Recommended future implementation:

- Add a scheduled orphan-image report.
- Add a reviewed deletion workflow before provider deletion.
