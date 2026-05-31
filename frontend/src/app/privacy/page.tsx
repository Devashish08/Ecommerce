import { PolicyDocument } from '@/components/policies/PolicyDocument';
import { policyContent } from '@/lib/policies';

export default function PrivacyPage() {
  return <PolicyDocument content={policyContent.privacy} scopeLabel="ShopEase" />;
}
