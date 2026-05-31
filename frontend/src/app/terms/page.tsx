import { PolicyDocument } from '@/components/policies/PolicyDocument';
import { policyContent } from '@/lib/policies';

export default function TermsPage() {
  return <PolicyDocument content={policyContent.terms} scopeLabel="ShopEase" />;
}
