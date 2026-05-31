# Frontend (Next.js App Router)

## Local setup

1) Install dependencies:

```bash
npm install
```

2) Create local env:

```bash
cp .env.local.example .env.local
```

3) Set env values:

- `NEXT_PUBLIC_API_URL=http://localhost:8080/api`
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

4) Start dev server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Main app routes

- `/[shop]`: storefront home.
- `/[shop]/category/[slug]`: category/product listing.
- `/[shop]/product/[slug]`: product detail.
- `/[shop]/cart`: shop cart.
- `/[shop]/checkout`: checkout.
- `/[shop]/orders/[orderId]`: shop order detail.
- `/auth/login` and `/auth/register`: customer/admin auth entry.
- `/account`: customer account area.
- `/admin`: shop-admin area.

The local seed script creates sample public shops such as `/green-grocery`.

## Verification

```bash
npm run lint
npm run build
```

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
