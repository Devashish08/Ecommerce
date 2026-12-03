import { installManifest } from '@/lib/installManifest';
import { fetchShop } from '@/lib/serverApi';

// The path has a dot, so the language proxy leaves it alone.
const FILE = /^([a-z0-9_-]+)\.webmanifest$/;

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/manifest+json' } });

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const name = FILE.exec((await params).file)?.[1];
  if (!name) return new Response(null, { status: 404 });

  if (name === '_site') {
    return answer(installManifest({ name: 'Local Shops', description: 'Order from shops near you.', startUrl: '/' }));
  }
  if (name === 'admin') {
    return answer(installManifest({ name: 'Shop Admin', description: 'Orders, products and settings of your shop.', startUrl: '/admin' }));
  }

  let shop;
  try {
    shop = await fetchShop(name);
  } catch (error) {
    console.error('Shop manifest: the API did not answer', error);
    return new Response(null, { status: 502 });
  }
  if (!shop) return new Response(null, { status: 404 });

  return answer(
    installManifest({
      name: shop.name,
      description: shop.settings?.short_description,
      startUrl: `/${shop.slug}`,
    }),
  );
}
