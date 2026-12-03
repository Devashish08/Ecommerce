'use client';

import { ArrowLeft, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useSiteOrigin } from '@/lib/useSiteOrigin';
import { useAuthStore } from '@/store';

// A sheet for the shop counter: a customer scans the code and the shop opens on the phone.
export default function ShopQrPage() {
  const t = useTranslations('AdminQr');
  const shop = useAuthStore((state) => state.adminShops[0]);
  const origin = useSiteOrigin();

  if (!shop || !origin) return null;
  const link = `${origin}/${shop.slug}`;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="flex items-start gap-2 print:hidden">
        <Button variant="ghost" size="icon" className="size-11 shrink-0" asChild>
          <Link href="/admin" aria-label={t('back')}>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
        </Button>
        <div>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('hint')}</p>
        </div>
      </div>

      {/* Black on white in every theme, or a phone camera cannot read the code. On paper
          the sheet covers the page, so nothing of the admin frame prints around it. */}
      <div className="flex flex-col items-center gap-4 rounded-lg border bg-white p-6 text-center text-black shadow-card print:fixed print:inset-0 print:z-50 print:justify-center print:gap-8 print:rounded-none print:border-0 print:shadow-none">
        <p className="text-2xl font-bold print:text-5xl">{shop.name}</p>
        <QRCodeSVG value={link} size={240} level="M" marginSize={2} title={t('codeLabel', { link })} className="h-auto w-60 print:w-96" />
        <p className="text-lg font-semibold print:text-3xl">{t('scan')}</p>
        <p className="break-all text-sm print:text-lg">{link}</p>
      </div>

      <Button type="button" className="h-11 w-full print:hidden" onClick={() => window.print()}>
        <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
        {t('print')}
      </Button>
    </div>
  );
}
