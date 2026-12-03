'use client';

import { useTranslations } from 'next-intl';

const KNOWN_METHODS = ['cod', 'pay_at_store', 'upi'] as const;
type KnownMethod = (typeof KNOWN_METHODS)[number];

function isKnownMethod(method: string): method is KnownMethod {
  return (KNOWN_METHODS as readonly string[]).includes(method);
}

// The one text of a payment method, for checkout and for the order pages of customer and shop.
export function PaymentMethodLabel({ method }: { method: string }) {
  const t = useTranslations('Payment');
  // A method that a newer server sends and this build does not know is shown as it is.
  return <>{isKnownMethod(method) ? t(`method.${method}`) : method.replace(/_/g, ' ')}</>;
}
