'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ArrowLeft, ExternalLink, LogOut, User } from 'lucide-react';
import { useAuthStore, useOwnerShopView } from '@/store';
import { closeOwnerShopView } from '@/lib/ownerShopView';
import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { AdminBottomNav } from '@/components/admin/AdminBottomNav';
import { playNewOrderSound } from '@/components/admin/newOrderSound';
import { usePendingOrderCount } from '@/components/admin/usePendingOrderCount';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import type { AdminShop } from '@/types';

export function AdminFrame({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isRetryingSignIn, setIsRetryingSignIn] = useState(false);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const { user, firebaseUser, adminShops, isLoading, isAuthenticated, error, errorCode, logout, syncUser } = useAuthStore();

  // A platform owner works here only in a shop opened from the platform page.
  const ownerShop = useOwnerShopView();
  const isAdmin = user?.role === 'shop_admin' || Boolean(ownerShop);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user?.role === 'super_admin' && !ownerShop) {
      router.replace('/super-admin');
    }
  }, [isAuthenticated, isLoading, ownerShop, router, user?.role]);

  // Show loading state
  if (isLoading) {
    return (
      <div className="flex h-screen">
        <div className="hidden lg:block w-64 border-r">
          <div className="p-4 space-y-4">
            <Skeleton className="h-8 w-32" />
            <div className="space-y-2">
              {Array.from({ length: 7 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          </div>
        </div>
        <div className="flex-1 flex flex-col">
          <div className="h-16 border-b flex items-center justify-between px-4">
            <Skeleton className="h-8 w-8 lg:hidden" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-8 w-8 rounded-full" />
          </div>
          <div className="flex-1 p-6">
            <div className="space-y-4">
              <Skeleton className="h-8 w-48" />
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-32 w-full" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isUnverified = !isAuthenticated || !user;
  const hasRetryableSignInError = isUnverified && firebaseUser && error && errorCode !== 'UNAUTHORIZED';

  const handleRetrySignIn = async () => {
    setRetryMessage(error);
    setIsRetryingSignIn(true);
    try {
      await syncUser();
    } finally {
      setIsRetryingSignIn(false);
    }
  };

  if (isUnverified && (hasRetryableSignInError || isRetryingSignIn)) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center space-y-4">
          <h1 className="text-2xl font-bold">Could not verify your sign-in</h1>
          <p className="text-muted-foreground">{error || retryMessage || 'Could not verify sign-in. Please retry.'}</p>
          <Button onClick={() => void handleRetrySignIn()} disabled={isRetryingSignIn}>
            {isRetryingSignIn ? 'Retrying...' : 'Try Again'}
          </Button>
        </div>
      </div>
    );
  }

  // Check authentication and authorization
  if (!isAuthenticated || !user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center space-y-4">
          <h1 className="text-2xl font-bold">Access Denied</h1>
          <p className="text-muted-foreground">
            Please log in to access the admin panel.
          </p>
          <Button onClick={() => router.push(`/auth/login?redirect=${encodeURIComponent(pathname || '/admin')}`)}>
            Go to Login
          </Button>
        </div>
      </div>
    );
  }

  if (user.role === 'super_admin' && !ownerShop) {
    return <Skeleton className="m-6 h-10 w-48" />;
  }

  if (!isAdmin) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center space-y-4">
          <h1 className="text-2xl font-bold">Access Denied</h1>
          <p className="text-muted-foreground">
            You don&apos;t have permission to access the admin panel.
          </p>
          <Button onClick={() => router.push('/')}>
            Go to Home
          </Button>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  const getUserInitials = () => {
    if (!user?.name) return 'A';
    return user.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const accountMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="relative h-8 w-8 rounded-full">
          <Avatar>
            <AvatarFallback>{getUserInitials()}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium leading-none">{user.name}</p>
            <p className="text-xs leading-none text-muted-foreground">
              {user.email || user.phone}
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push('/account/profile')}>
          <User className="mr-2 h-4 w-4" />
          Profile
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleLogout} className="text-destructive">
          <LogOut className="mr-2 h-4 w-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <AdminShell
      shop={ownerShop ?? adminShops[0]}
      isOwnerView={Boolean(ownerShop)}
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
      header={accountMenu}
    >
      {children}
    </AdminShell>
  );
}

interface AdminShellProps {
  shop?: AdminShop;
  isOwnerView: boolean;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  header: React.ReactNode;
  children: React.ReactNode;
}

// The frame around every admin page. It is its own component so that the watch
// for new orders starts only for a verified shop administrator, or for a
// platform owner with a shop open.
function AdminShell({ shop, isOwnerView, sidebarOpen, setSidebarOpen, header, children }: AdminShellProps) {
  const t = useTranslations('AdminNav');
  const router = useRouter();

  const announceNewOrder = useCallback(() => {
    playNewOrderSound();
    toast.success(t('newOrder'), {
      duration: 15000,
      action: { label: t('newOrderAction'), onClick: () => router.push('/admin/orders') },
    });
  }, [router, t]);
  const pendingOrders = usePendingOrderCount(announceNewOrder);

  // The waiting orders also show in the tab title, for a shop that keeps the page open in the background.
  // A page change sets a new title, so the number is put back after each one.
  const pathname = usePathname();
  useEffect(() => {
    const withoutCount = () => document.title.replace(/^\(\d+\) ?/, '');
    document.title = pendingOrders ? `(${pendingOrders}) ${withoutCount()}` : withoutCount();
    return () => {
      document.title = withoutCount();
    };
  }, [pendingOrders, pathname]);

  return (
    // On paper only the shop name and the page print: the frame gives up its fixed
    // height and its scroll area, or a long order is cut at the first sheet.
    <div className="flex h-dvh bg-background print:block print:h-auto">
      {/* Sidebar */}
      <AdminSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        shopName={shop?.name}
        pendingOrders={pendingOrders}
      />

      {/* Main content */}
      <div className="flex flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        {/* Header */}
        <header className="flex h-14 items-center justify-between gap-2 border-b bg-card px-3 md:h-16 md:px-4 print:h-auto print:border-0 print:px-0 print:pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate text-base font-semibold md:text-lg lg:hidden print:block">{shop?.name || t('fallbackTitle')}</p>
            {shop && (
              <Link
                href={`/${shop.slug}`}
                className="flex h-11 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary hover:bg-brand-soft print:hidden"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{t('viewShop')}</span>
              </Link>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2 print:hidden">
            <LanguageSwitcher className="h-10" />
            {header}
          </div>
        </header>

        {isOwnerView && shop && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b bg-brand-soft px-3 py-2 text-sm md:px-4 print:hidden">
            <p>{t('ownerView', { shop: shop.name })}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                closeOwnerShopView();
                router.push('/super-admin');
              }}
            >
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('ownerViewClose')}
            </Button>
          </div>
        )}

        {/* Page content; on a phone it ends above the bottom navigation */}
        <main className="flex-1 overflow-y-auto p-3 pb-24 md:p-6 lg:pb-6 print:overflow-visible print:p-0">
          {children}
        </main>
      </div>
      <AdminBottomNav pendingOrders={pendingOrders} onMore={() => setSidebarOpen(true)} />
    </div>
  );
}
