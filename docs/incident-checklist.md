# Incident Checklist

Last updated: 2026-05-31

Use this checklist for production incidents until a full on-call system exists.

## First Response

- Record incident start time, reporter, affected shop, and affected workflow.
- Check frontend availability and backend `GET /api/health`.
- Check recent backend logs for HTTP 5xx, checkout failures, upload failures,
  Firebase verification errors, and PostgreSQL errors.
- Check PostgreSQL availability, connection count, and latest backup status.
- Pause risky admin operations if product, stock, order, or payment state is
  inconsistent.

## Customer Impact

- Identify whether the issue affects browse, cart, checkout, order detail,
  admin login, image upload, or order status updates.
- Estimate affected orders and shops.
- Preserve order IDs, timestamps, and customer contact references needed for
  support follow-up.
- Avoid logging or sharing guest access tokens, Firebase tokens, or full
  customer addresses in incident notes.

## Mitigation

- If frontend-only, roll back to the previous frontend deployment.
- If API-only and no incompatible migration shipped, roll back to the previous
  API image.
- If database state is corrupted, stop writes and follow
  `docs/production-operations.md` restore procedure.
- If rate limits are blocking legitimate users, adjust edge/provider limits
  first; do not disable checkout or auth limits globally without recording why.
- If image uploads fail, keep product forms usable with existing image URLs
  until Cloudinary credentials or provider status are fixed.

## Verification

- Backend health passes.
- Storefront loads.
- Cart add/update/remove works.
- Guest checkout creates a viewable order.
- Admin order list loads.
- Admin status update works for a test order.
- Logs show no repeated 5xx errors for the fixed path.

## Closeout

- Record root cause, mitigation, affected users/orders, and follow-up tasks.
- Confirm backup status after the incident.
- Add a regression test or runbook update for repeatable failures.
- Remove temporary config changes.
