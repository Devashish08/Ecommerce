'use client';

import { LayoutDashboard, Menu, Package, Settings, ShoppingCart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

interface AdminBottomNavProps {
  pendingOrders: number | null;
  onMore: () => void;
}

const TABS = [
  { key: 'home', href: '/admin', icon: LayoutDashboard },
  { key: 'orders', href: '/admin/orders', icon: ShoppingCart },
  { key: 'products', href: '/admin/products', icon: Package },
  { key: 'settings', href: '/admin/settings', icon: Settings },
] as const;

// The four screens a shop uses every day, one thumb away on a phone. Everything
// else is behind "More", which opens the full menu.
export function AdminBottomNav({ pendingOrders, onMore }: AdminBottomNavProps) {
  const t = useTranslations('AdminNav');
  const pathname = usePathname() || '';
  const isActive = (href: string) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href));
  const itemClass = 'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium';

  return (
    <nav aria-label={t('label')} className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
      {TABS.map(({ key, href, icon: Icon }) => {
        const active = isActive(href);
        const badge = key === 'orders' && pendingOrders ? pendingOrders : 0;
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(itemClass, active ? 'text-primary' : 'text-muted-foreground')}
          >
            <span className="relative">
              <Icon className="h-5 w-5" aria-hidden="true" />
              {badge > 0 && (
                <span className="absolute -right-3 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-white">
                  <span aria-hidden="true">{badge > 99 ? '99+' : badge}</span>
                  <span className="sr-only">{t('pendingOrders', { count: badge })}</span>
                </span>
              )}
            </span>
            {t(key)}
          </Link>
        );
      })}
      <button type="button" onClick={onMore} className={cn(itemClass, 'text-muted-foreground')}>
        <Menu className="h-5 w-5" aria-hidden="true" />
        {t('more')}
      </button>
    </nav>
  );
}
