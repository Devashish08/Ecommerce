'use client';

import { useState } from 'react';
import { Check, Copy, MessageCircle, QrCode, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useSiteOrigin } from '@/lib/useSiteOrigin';
import { getWhatsAppLink } from '@/lib/utils';

interface ShareShopCardProps {
  shopName: string;
  shopSlug: string;
}

// The link that a shop gives to its customers, with the ways a shop owner passes
// it on: a WhatsApp message, a copy for anywhere else, and a QR code for the counter.
export function ShareShopCard({ shopName, shopSlug }: ShareShopCardProps) {
  const t = useTranslations('AdminDashboard.share');
  const origin = useSiteOrigin();
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');

  if (!origin) return null;
  const link = `${origin}/${shopSlug}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopy('done');
    } catch {
      // No clipboard permission, or a page that is not on HTTPS: the link stays on screen to copy by hand.
      setCopy('failed');
    }
  };

  return (
    <section aria-labelledby="share-shop-title" className="rounded-lg border bg-card p-4 shadow-card print:hidden">
      <h2 id="share-shop-title" className="flex items-center gap-2 text-base font-semibold">
        <Share2 className="h-4 w-4 text-primary" aria-hidden="true" />
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('hint')}</p>
      <p className="mt-3 select-all break-all rounded-md bg-muted px-3 py-2 text-sm font-medium">{link}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Button asChild className="h-11">
          <a href={getWhatsAppLink('', t('message', { name: shopName, link }))} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('whatsapp')}
          </a>
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={copyLink}>
          {copy === 'done'
            ? <Check className="mr-2 h-4 w-4 text-success" aria-hidden="true" />
            : <Copy className="mr-2 h-4 w-4" aria-hidden="true" />}
          {copy === 'done' ? t('copied') : t('copy')}
        </Button>
        <Button asChild variant="outline" className="h-11">
          <Link href="/admin/qr">
            <QrCode className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('qr')}
          </Link>
        </Button>
      </div>
      {copy === 'failed' && <p role="alert" className="mt-2 text-sm text-destructive">{t('copyFailed')}</p>}
    </section>
  );
}
