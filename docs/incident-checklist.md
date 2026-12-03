# Incident Checklist

Last updated: 2026-12-03

For the person who runs the service when a shop or a customer reports that
something does not work.

## First, write down and look

1. Write down the time, who reported it, which shop, and what they tried to do.
2. Open the site's `/health` and the API's `/api/health`.
3. Read the newest API log lines for HTTP 5xx answers and for database,
   Firebase or upload errors. Each line has a request id, which joins the
   lines of one request.
4. Before you change anything, note the current Netlify deployment and the
   current Cloud Run revision. You need them to go back.

Never copy a guest's order token, a Firebase token or a full customer address
into notes or a chat.

## Find the cause by what is broken

| What the report says | Look at first |
|---|---|
| The site does not open | Netlify deployment status; `/health` |
| Pages open, but no products, or every action fails | `/api/health`; Cloud Run revision and its log; the database |
| The first page after a quiet time is slow | Expected: the API instance starts on the first request |
| Sign-in fails for everybody | Firebase Authorized Domains; `CORS_ALLOW_ORIGINS`; Firebase status |
| An order cannot be placed | The answer's error code. `SHOP_ORDERS_PAUSED`: the shop stopped orders. A stock or cart code: the cart changed, the customer reviews it. HTTP 429: a rate limit (see "Client address" in `production-operations.md`) |
| A customer says "the shop did not see my order" | The shop had its admin area closed. The order is in its list, but the message and the sound come only while that page is open |
| Stock does not come back for orders nobody confirmed | The Cloud Scheduler job and its last answer (`production-operations.md`, "The timed job") |
| A picture upload fails | Cloudinary credentials and status. Products keep the pictures they have |
| A shop's change does not show on its storefront | Wait 60 seconds: storefront pages are cached that long |

## Reduce the harm

- A shop with wrong stock, wrong prices or a problem with its orders can stop
  new orders itself: **Admin → Settings → Pause new orders**.
- Fault in the site only: publish the previous Netlify deployment.
- Fault in the API only: send traffic to the previous Cloud Run revision,
  unless the new revision applied a database migration that the old one cannot
  work with. Check that first.
- Wrong or lost data: stop writes and follow "Backups and restore" in
  `docs/production-operations.md`. Restore into a new database, never over the
  live one.
- A rate limit blocks real customers: find out why first. Do not remove the
  limits on sign-in and orders.

## Confirm that it works again

- `/api/health` answers.
- A shop's home page opens with products.
- A product goes into the cart, and its quantity changes.
- A guest places an order and sees its page.
- The shop's admin area lists that order and can confirm it. Cancel it after.
- The log shows no new 5xx answer for what was broken.

## Close

- Write down the cause, what you did, and which shops and orders it touched.
  Tell those shops.
- Look at the newest database backup.
- Undo each temporary change of configuration.
- If it can happen again, add a test or a line to this checklist.
