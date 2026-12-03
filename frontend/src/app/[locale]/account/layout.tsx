'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useAuthStore } from '@/store';
import type { User as AppUser } from '@/types';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  User,
  Package,
  MapPin,
  Heart,
  LogOut,
  Menu,
  ChevronRight,
} from 'lucide-react';

const navItems: {
  href: string;
  label: 'profile' | 'orders' | 'addresses' | 'wishlist';
  icon: typeof User;
  exact?: boolean;
}[] = [
  { href: '/account', label: 'profile', icon: User, exact: true },
  { href: '/account/orders', label: 'orders', icon: Package },
  { href: '/account/addresses', label: 'addresses', icon: MapPin },
  { href: '/account/wishlist', label: 'wishlist', icon: Heart },
];

function isActivePath(pathname: string, href: string, exact?: boolean) {
  if (exact) {
    return pathname === href;
  }
  return pathname.startsWith(href);
}

function getInitials(name: string) {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

type AccountSidebarContentProps = {
  user: AppUser | null;
  pathname: string;
  onNavigate?: () => void;
  onLogout: () => void;
};

function AccountSidebarContent({
  user,
  pathname,
  onNavigate,
  onLogout,
}: AccountSidebarContentProps) {
  const t = useTranslations('Account');
  return (
    <div className="flex flex-col h-full">
      {/* User Info */}
      <div className="p-4">
        <div className="flex items-center gap-3">
          <Avatar size="lg">
            <AvatarImage src="" alt={user?.name || t('user')} />
            <AvatarFallback>
              {user?.name ? getInitials(user.name) : t('userInitial')}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="font-semibold truncate">{user?.name || t('user')}</p>
            <p className="text-sm text-muted-foreground truncate">
              {user?.email || user?.phone}
            </p>
          </div>
        </div>
      </div>

      <Separator />

      {/* Navigation */}
      <nav className="flex-1 p-4">
        <ul className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.href, item.exact);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-accent'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="flex-1">{t(`nav.${item.label}`)}</span>
                  <ChevronRight
                    className={`h-4 w-4 ${active ? 'opacity-100' : 'opacity-0'}`}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <Separator />

      {/* Logout */}
      <div className="p-4">
        <Button
          variant="outline"
          className="w-full justify-start gap-3"
          onClick={onLogout}
        >
          <LogOut className="h-5 w-5" />
          {t('logout')}
        </Button>
      </div>
    </div>
  );
}

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations('Account');
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading, logout } = useAuthStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/auth/login?redirect=' + encodeURIComponent(pathname));
    }
  }, [isAuthenticated, isLoading, router, pathname]);

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Mobile Header */}
      <div className="lg:hidden sticky top-0 z-40 bg-background border-b">
        <div className="flex items-center justify-between px-4 py-3">
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon">
                <Menu className="h-5 w-5" />
                <span className="sr-only">{t('openMenu')}</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[280px] p-0">
              <SheetHeader className="p-4 border-b">
                <SheetTitle>{t('title')}</SheetTitle>
              </SheetHeader>
              <AccountSidebarContent
                user={user}
                pathname={pathname}
                onNavigate={() => setMobileMenuOpen(false)}
                onLogout={handleLogout}
              />
            </SheetContent>
          </Sheet>
          <h1 className="font-semibold">{t('title')}</h1>
          <div className="w-9" /> {/* Spacer for centering */}
        </div>
      </div>

      <div className="container mx-auto px-4 py-6 lg:py-8">
        <div className="flex gap-8">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block w-64 shrink-0">
            <div className="sticky top-6 rounded-xl border bg-card">
              <AccountSidebarContent
                user={user}
                pathname={pathname}
                onLogout={handleLogout}
              />
            </div>
          </aside>

          {/* Main Content */}
          <main className="flex-1 min-w-0">{children}</main>
        </div>
      </div>
    </div>
  );
}
