'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { FullPageLoader } from '@/components/common/LoadingSpinner';
import { SuperAdminWorkspace } from '@/components/super-admin/SuperAdminWorkspace';
import { useAuthStore } from '@/store';

export default function SuperAdminPage() {
  const router = useRouter();
  const pathname = usePathname();
  const [isRetryingSignIn, setIsRetryingSignIn] = useState(false);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const { user, firebaseUser, isAuthenticated, isLoading, error, errorCode, syncUser } = useAuthStore();

  useEffect(() => {
    if (!isLoading && isAuthenticated && user && user.role !== 'super_admin') {
      router.replace(user.role === 'shop_admin' ? '/admin' : '/');
    }
  }, [isAuthenticated, isLoading, router, user]);

  if (isLoading) return <FullPageLoader />;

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
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="max-w-md space-y-4 text-center">
          <h1 className="text-2xl font-bold">Could not verify your sign-in</h1>
          <p className="text-muted-foreground">{error || retryMessage || 'Could not verify sign-in. Please retry.'}</p>
          <Button onClick={() => void handleRetrySignIn()} disabled={isRetryingSignIn}>
            {isRetryingSignIn ? 'Retrying...' : 'Try Again'}
          </Button>
        </div>
      </main>
    );
  }

  if (isUnverified) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="max-w-md space-y-4 text-center">
          <h1 className="text-2xl font-bold">Access Denied</h1>
          <p className="text-muted-foreground">Please log in to access platform management.</p>
          <Button onClick={() => router.push(`/auth/login?redirect=${encodeURIComponent(pathname || '/super-admin')}`)}>
            Go to Login
          </Button>
        </div>
      </main>
    );
  }

  if (user.role !== 'super_admin') {
    return <FullPageLoader />;
  }

  return <SuperAdminWorkspace />;
}
