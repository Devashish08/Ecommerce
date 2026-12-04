# Frontend

The storefront, the customer account pages and the shop admin area. Next.js
App Router, React, Tailwind and next-intl. How the parts fit together is in
[`../docs/architecture.md`](../docs/architecture.md); read that first.

`AGENTS.md` in this folder says that this Next.js version differs from older
ones. Read the guide in `node_modules/next/dist/docs/` for a feature before you
use it.

## Local setup

Node 24 is required (`engines` in `package.json`).

```bash
npm install
cp .env.local.example .env.local
npm run dev
```

Set these in `.env.local`:

- `NEXT_PUBLIC_API_URL`, for example `http://localhost:8080/api`
- the six `NEXT_PUBLIC_FIREBASE_*` values of the Firebase web app

The site opens at <http://localhost:3000>. The backend seed script creates
sample shops such as `/green-grocery`.

## Routes

English has no prefix; Hindi and Kannada use `/hi/...` and `/kn/...`.

| Path | What it is |
|---|---|
| `/` | list of shops |
| `/<shop>` | shop home |
| `/<shop>/category/<slug>`, `/<shop>/category/all` | products of a category, or all |
| `/<shop>/product/<slug>` | one product |
| `/<shop>/search?q=` | search in one shop |
| `/<shop>/cart`, `/<shop>/checkout` | cart and order placement, for guests and signed-in customers |
| `/<shop>/orders`, `/<shop>/orders/<id>` | a customer's orders in this shop |
| `/<shop>/contact`, `/<shop>/policies/<terms\|privacy\|refund>` | contact with a message form, and policies |
| `/account/...`, `/auth/login`, `/auth/register` | customer account and sign-in |
| `/admin/...` | shop administration; the platform owner works here in a shop opened from `/super-admin` |
| `/super-admin/...` | shops and their administrators, and the way into the admin area of each shop |
| `/manifests/<shop>.webmanifest` | lets a phone install a shop as an app |

## Rules of this code base

- **Texts** are never written in a component. They are in
  `messages/<language>/<area>.json` (`common`, `storefront`, `account`,
  `admin`) and are read with `useTranslations`. A new key goes into all three
  languages; a test for each area fails when the files differ.
- **Links and navigation** come from `@/i18n/navigation`, not from
  `next/link` or `next/navigation`, so that the language stays.
- **Pages that a customer opens from a shared link** (shop home, category,
  product) are a server `page.tsx` that loads the data and a client view that
  takes it as `initial*` props. The server fetchers are in `lib/serverApi.ts`.
- **Pictures** go through `components/common/SafeImage.tsx`. Give it the
  `width` at which the picture is shown.
- **Order statuses and their steps** come from `lib/orderStatus.ts`, which
  mirrors the backend. No page keeps its own list.
- **Phones first.** Controls are at least 44 px high, a page never scrolls
  sideways at 390 px, and a list is a list of cards on a phone, not a wide
  table.

## Checks

```bash
npm run typecheck
npm run lint
TZ=UTC npm test
npm run build
```

After you add, move or remove a route, run `npx next typegen` before the type
check. The tests assert the shipped English texts: `src/test/setup.ts` gives
components the real English message files.

`next dev` does not show every fault of a production build. A shop page is
rendered ahead of the request, and a page there that reads the query string
without a `Suspense` boundary answers HTTP 500 only in a production build.
Open a new or changed page once in the server that the build makes:

```bash
npm run build
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
PORT=3000 node .next/standalone/server.js
```

The build writes that server because `next.config.ts` sets
`output: "standalone"` for the container image; `next start` warns that it
does not work with such a build.

The browser tests are in `e2e/`. They need the site, the API and a database,
so `scripts/run_e2e.py` in the repository root starts them (see the root
README). `npm test` does not run them. A test signs in with
`signInAs(context, token)` from `e2e/fixtures.ts`: the site reads the token
from the browser's local storage through `src/lib/devAuth.ts`, and only when
it was built with `NEXT_PUBLIC_DEV_AUTH=true`.

`package.json` overrides `@grpc/grpc-js`. Firebase's Firestore package pins a
version with security advisories. This app loads only Firebase sign-in, so the
override changes nothing that runs; it keeps `npm audit` clean. Remove it when
Firebase asks for a fixed version itself.

## Deployment

The site runs on Render, in one container with the API, from the image that
the root `Dockerfile` builds. `render.yaml` describes the service. The six
`NEXT_PUBLIC_FIREBASE_*` values and `NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED` of
`.env.production.example` are build arguments of that image, because Next.js
compiles them into the pages. The build stops when one of the six Firebase
values is missing or is a placeholder.

These values decide how the site reaches the API:

- `API_PROXY_TARGET` (build time) is the origin of an API that the site passes
  `/api` to, for example `http://127.0.0.1:8081`. It has no path. The root
  `Dockerfile` sets it. When it is set, `NEXT_PUBLIC_API_URL` must be `/api`, so
  the browser calls the site's own address. When it is empty, no request is
  passed on and `NEXT_PUBLIC_API_URL` must be the full `https://<api-domain>/api`.
- `API_INTERNAL_URL` (run time) is the address that server-rendered pages use to
  call the API, `http://127.0.0.1:8081/api` in the image. Without it, the
  server uses `NEXT_PUBLIC_API_URL`.
- `NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED` (build time) shows the phone sign-in form
  only when it is `true`. Phone sign-in sends an SMS, which needs Firebase's
  paid plan. Otherwise the site offers Google sign-in alone.

The steps, a trial build on a laptop, and the checks for the first deployment are
in [`../docs/deployment-runbook.md`](../docs/deployment-runbook.md).
