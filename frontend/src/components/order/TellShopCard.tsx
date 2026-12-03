'use client';

import { useId } from 'react';
import { MessageCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useShop } from '@/components/shop/ShopContext';
import { formatPrice, getWhatsAppLink, normalizeIndianMobile10 } from '@/lib/utils';
import type { Order } from '@/types';

// A shop sees a new order only while its admin area is open. Until the shop has
// confirmed the order, the customer can send it a WhatsApp message with the
// order number, so that the order is not missed.
export function TellShopCard({ order }: { order: Pick<Order, 'order_number' | 'total' | 'delivery_method'> }) {
  const t = useTranslations('Orders.detail.tellShop');
  const { currentShop } = useShop();
  const titleId = useId();
  // A shop without a usable WhatsApp number has nowhere to send the message.
  if (!currentShop || !normalizeIndianMobile10(currentShop.whatsapp_number || '')) return null;

  const message = t(order.delivery_method === 'pickup' ? 'messagePickup' : 'messageDelivery', {
    shop: currentShop.name,
    number: order.order_number,
    total: formatPrice(order.total),
  });

  return (
    <section aria-labelledby={titleId} className="rounded-lg border bg-card p-4 shadow-card print:hidden">
      <h2 id={titleId} className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('hint')}</p>
      <Button asChild className="mt-3 h-11 w-full bg-green-600 hover:bg-green-700 sm:w-auto">
        <a href={getWhatsAppLink(currentShop.whatsapp_number || '', message)} target="_blank" rel="noopener noreferrer">
          <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('button')}
        </a>
      </Button>
    </section>
  );
}
