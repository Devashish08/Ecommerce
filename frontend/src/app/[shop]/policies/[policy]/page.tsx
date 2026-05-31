import { notFound } from 'next/navigation';
import { PolicyDocument } from '@/components/policies/PolicyDocument';
import { isPolicyKey, policyContent } from '@/lib/policies';

interface PolicyPageProps {
  params: Promise<{ shop: string; policy: string }>;
}

export default async function PolicyPage({ params }: PolicyPageProps) {
  const { shop, policy } = await params;

  if (!isPolicyKey(policy)) {
    notFound();
  }
  const content = policyContent[policy];

  return <PolicyDocument content={content} scopeLabel={`/${shop}`} />;
}
