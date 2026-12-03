import { notFound } from 'next/navigation';
import { PolicyDocument } from '@/components/policies/PolicyDocument';
import { isPolicyKey, policyContent } from '@/lib/policies';
import { fetchShop } from '@/lib/serverApi';

interface PolicyPageProps {
  params: Promise<{ shop: string; policy: string }>;
}

export default async function PolicyPage({ params }: PolicyPageProps) {
  const { shop: shopSlug, policy } = await params;

  if (!isPolicyKey(policy)) {
    notFound();
  }
  const content = policyContent[policy];

  // Only the refund policy has a part that each shop writes itself.
  const shop = policy === 'refund' ? await fetchShop(shopSlug) : null;
  const note = shop?.settings?.refund_policy_note?.trim();

  return <PolicyDocument content={content} shopNote={shop && note ? { shop: shop.name, text: note } : undefined} />;
}
