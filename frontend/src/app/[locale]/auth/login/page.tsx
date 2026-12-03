'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Link, useRouter } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { PhoneOTPAuth } from '@/components/auth/PhoneOTPAuth';
import { GoogleAuth } from '@/components/auth/GoogleAuth';
import { useAuthStore } from '@/store/authStore';
import { safeRedirectPath } from '@/lib/redirect';
import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading, syncUser, error, firebaseUser } = useAuthStore();
  const [isVerifying, setIsVerifying] = useState(false);

  const redirectUrl = safeRedirectPath(searchParams.get('redirect'));

  // Redirect if already authenticated
  useEffect(() => {
    if (!isLoading && !isVerifying && isAuthenticated && !error) {
      router.replace(redirectUrl);
    }
  }, [isAuthenticated, isLoading, isVerifying, error, router, redirectUrl]);

  const handleAuthSuccess = async () => {
    setIsVerifying(true);
    await syncUser();
    setIsVerifying(false);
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
  if (isAuthenticated && !isVerifying && !error) {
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
        {error && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">{error}</p>
            {firebaseUser && <Button onClick={handleAuthSuccess} disabled={isVerifying}>Retry sign-in verification</Button>}
          </div>
        )}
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
