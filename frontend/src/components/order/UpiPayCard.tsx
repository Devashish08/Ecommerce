'use client';

import { useId } from 'react';
import { Copy, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useShop } from '@/components/shop/ShopContext';
import { formatPrice } from '@/lib/utils';
import { buildUpiPayLink } from '@/lib/upi';
import type { Order } from '@/types';

// What the customer still has to do for an order that is paid by UPI. The shop sees the
// money in its own UPI app and marks the order paid; nothing here confirms a payment.
export function UpiPayCard({ order }: { order: Pick<Order, 'order_number' | 'total'> }) {
  const t = useTranslations('Payment.upiCard');
  const { currentShop } = useShop();
  const titleId = useId();
  const upiId = currentShop?.settings?.upi_id;
  // Without a UPI ID there is nowhere to pay, so the card has nothing to show.
  if (!currentShop || !upiId) return null;
  const payeeName = currentShop.settings.upi_payee_name || currentShop.name;

  const copyUpiId = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      toast.success(t('copied'));
    } catch {
      toast.error(t('copyFailed'));
    }
  };

  return (
    <Card role="region" aria-labelledby={titleId} className="border-primary/30 bg-brand-soft shadow-card">
      <CardHeader>
        <CardTitle id={titleId} className="flex items-center gap-2">
          <Smartphone className="h-5 w-5" aria-hidden="true" />
          {t('title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground">{t('amount')}</p>
          <p className="text-2xl font-bold">{formatPrice(order.total)}</p>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{t('upiId')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-all font-mono font-medium">{upiId}</span>
            <Button type="button" variant="outline" onClick={() => void copyUpiId()}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              {t('copy')}
            </Button>
          </div>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{t('payee')}</p>
          <p className="font-medium">{payeeName}</p>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <a href={buildUpiPayLink({ upiId, payeeName, amountPaise: order.total, note: `Order ${order.order_number}` })}>
            {t('openApp')}
          </a>
        </Button>
        <p className="text-sm text-muted-foreground">{t('confirmNote')}</p>
      </CardContent>
    </Card>
  );
}
