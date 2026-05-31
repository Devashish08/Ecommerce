'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { PhoneOTPAuth } from '@/components/auth/PhoneOTPAuth';
import { GoogleAuth } from '@/components/auth/GoogleAuth';
import { useAuthStore } from '@/store/authStore';
import { safeRedirectPath } from '@/lib/redirect';
import { LogIn } from 'lucide-react';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading, syncUser } = useAuthStore();

  const redirectUrl = safeRedirectPath(searchParams.get('redirect'));

  // Redirect if already authenticated
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(redirectUrl);
    }
  }, [isAuthenticated, isLoading, router, redirectUrl]);

  const handleAuthSuccess = async () => {
    // Sync user with backend
    await syncUser();
    // Redirect to the intended page
    router.replace(redirectUrl);
  };

  const handleAuthError = (error: string) => {
    console.error('Auth error:', error);
    // Error is displayed in the component itself
  };

  // Show nothing while checking auth state
  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center min-h-[300px]">
          <div className="animate-pulse text-muted-foreground">Loading...</div>
        </CardContent>
      </Card>
    );
  }

  // Don't render if authenticated (will redirect)
  if (isAuthenticated) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <div className="flex justify-center mb-2">
          <div className="p-3 bg-primary/10 rounded-full">
            <LogIn className="size-6 text-primary" />
          </div>
        </div>
        <CardTitle className="text-2xl">Welcome back</CardTitle>
        <CardDescription>
          Sign in to your account to continue shopping
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Phone OTP Authentication */}
        <PhoneOTPAuth
          onSuccess={handleAuthSuccess}
          onError={handleAuthError}
        />

        {/* Separator */}
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <Separator className="w-full" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-card px-2 text-muted-foreground">
              Or continue with
            </span>
          </div>
        </div>

        {/* Google Authentication */}
        <GoogleAuth
          onSuccess={handleAuthSuccess}
          onError={handleAuthError}
        />

        {/* Register Link */}
        <p className="text-center text-sm text-muted-foreground">
          Don&apos;t have an account?{' '}
          <Link
            href={`/auth/register${redirectUrl !== '/' ? `?redirect=${encodeURIComponent(redirectUrl)}` : ''}`}
            className="text-primary font-medium hover:underline"
          >
            Create account
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardContent className="flex items-center justify-center min-h-[300px]">
            <div className="animate-pulse text-muted-foreground">Loading...</div>
          </CardContent>
        </Card>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
