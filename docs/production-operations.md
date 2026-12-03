# Production Operations

The intended production path is Netlify frontend, Cloud Run API, and Neon PostgreSQL. No live provider account, endpoint, backup configuration, alert, or credential was inspected while writing this document.

## Operating boundaries

- Treat Neon PostgreSQL as the system of record. Keep a TLS-required pooled `DATABASE_URL` in Cloud Run secrets only.
- The initial Cloud Run template proposes `minScale=0`, `maxScale=1`, and request-based billing. This trades first-request latency for lower idle cost and caps initial API fan-out. Revisit it after measured traffic and Neon connection limits are known.
- Do not configure an aggressive database-pinging uptime monitor solely to keep the service warm. Use a monitor only after its cadence, endpoint, and cost are approved.
- `TRUSTED_PROXIES` remains empty. Cloud Run proxy/IP trust is unresolved; a CIDR allow-list must come from confirmed provider documentation and the deployed forwarding path.
- The Firebase verifier validates ID tokens with public signing keys. It has no ADC/service-account requirement, and it does not provide token-revocation checks. Do not add an ADC secret as a launch prerequisite for this verifier.

## Routine release evidence

For a planned release, an approved operator should record the Netlify deployment URL/build log; Cloud Run revision, configured instance bounds, billing mode, and image digest; Neon region, pooled endpoint selection, plan limits, and pool settings; Firebase Authorized Domains and exact CORS origins; backup retention; and a successful restore drill.

Use `backend/scripts/verify_launch_readiness.sh` only with explicit production authorization. It checks configured frontend/preview health routes, API health/CORS, migration checksums, shop/admin access, storefront pages, and a bounded sample of product image URLs. Passing demonstrates only the values and rows supplied at that time; it is not a load, restart, disaster-recovery, proxy-trust, or billing verification.

## Rate limiting

Current backend rate limiting is in-memory per API process. It is acceptable only for local development, preview, and the initial single API instance. Before adding replicas, use a distributed edge/gateway or Redis-backed limiter keyed by client IP, route group, and authenticated user where available. Cover auth, checkout/order creation, inquiries, image upload, and high-volume cart writes, and return HTTP 429 with `Retry-After`.

## Data retention

Guest cart session IDs are browser-local. Guest order access tokens are stored client-side by order ID; the backend stores only their hashes. Retain delivered/cancelled/not_collected guest token hashes for 90 days, abandoned carts for 30 days, orders for 7 years unless law requires longer, closed inquiries for 180 days unless disputed, and audit logs for at least 1 year.

Supply `DATABASE_URL` through the approved environment/secret mechanism. Run
the retention helper in dry-run mode first:

```bash
./backend/scripts/run_retention.sh
```

Apply only after reviewing counts:

```bash
APPLY_RETENTION=1 ./backend/scripts/run_retention.sh
```

The helper rejects retention windows below policy minimums unless `ALLOW_SHORT_RETENTION=1` is deliberately set for a non-production drill.

## Backups, exports, and restore

Enable daily PostgreSQL backups, retain them for at least 14 days, enable point-in-time recovery when available, keep backup credentials separate from runtime credentials, and run a restore drill before launch and quarterly. Confirm a successful backup daily and alert when none succeeds in 24 hours.

For a local drill or provider-initiated export, supply `DATABASE_URL` through
the approved environment/secret mechanism and choose a private directory
outside the repository:

```bash
BACKUP_DIR=/path/to/private/backups ./backend/scripts/backup_postgres.sh
```

Restore only to a disposable or newly restored database. Supply its
`RESTORE_DATABASE_URL` through the approved secret mechanism first:

```bash
BACKUP_FILE=/path/to/private/backups/ecommerce-TIMESTAMP.dump ALLOW_RESTORE_OVERWRITE=1 ./backend/scripts/verify_restore.sh
```

The restore helper requires `ALLOW_RESTORE_OVERWRITE=1` and refuses a target equal to `DATABASE_URL`. Backup files are owner-only artifacts and must remain outside the repository.

When restoring: pause writes, select a known-good backup or point-in-time target, restore to a new database, run migrations, verify row counts for shops/users/products/orders/items/carts/audit logs, run smoke checks, update `DATABASE_URL` only after verification, then keep the old database read-only until closure.

## Connection pool

The API reads `DATABASE_MAX_OPEN_CONNS`, `DATABASE_MAX_IDLE_CONNS`, and `DATABASE_CONN_MAX_LIFETIME_MINUTES`. Set them below the managed database connection limit, reserving headroom for migrations, admin tooling, maintenance, and restore verification. Do not increase replicas without recalculating the total possible connections.

## Customer data and image cleanup

Handle deletion/deactivation manually for MVP: verify the requester, check open orders/disputes/legal holds, defer when necessary, anonymize eligible profile/contact fields while preserving legally required order and audit records, and record the operator/action/timestamp outside the application database. Future work includes a super-admin workflow, scheduled retention after backup evidence, and export support.

For image cleanup, compare `image_assets.secure_url` to product arrays, category image URLs, and shop branding before deleting only unreferenced provider assets. Record deleted public IDs, operator, and timestamp. Future work includes an orphan-image report and reviewed deletion workflow.

## Incident response

1. Preserve the Cloud Run revision, Netlify deploy, timestamp, request ID, and relevant logs before changing configuration.
2. If a release is suspected, route traffic back only through the provider’s approved rollback mechanism after recording the current revision/deploy.
3. If database integrity is at risk, stop writes according to the approved incident procedure, preserve evidence, and restore only from a known backup after an explicit recovery decision.
4. Record the incident, affected shops, user-visible impact, and post-recovery verification in the launch evidence record.

## References

- [Netlify Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)
- [Cloud Run request-based billing](https://cloud.google.com/run/docs/configuring/services/billing-settings)
- [Cloud Run instance scaling](https://cloud.google.com/run/docs/about-instance-autoscaling)
- [Neon endpoint and pooled-connection guidance](https://neon.com/docs/manage/endpoints/)
