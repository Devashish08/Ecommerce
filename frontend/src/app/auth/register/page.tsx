'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PhoneOTPAuth } from '@/components/auth/PhoneOTPAuth';
import { GoogleAuth } from '@/components/auth/GoogleAuth';
import { useAuthStore } from '@/store/authStore';
import { userApi } from '@/lib/api';
import { safeRedirectPath } from '@/lib/redirect';
import { UserPlus, Loader2, CheckCircle } from 'lucide-react';

type RegistrationStep = 'auth' | 'details' | 'complete';

function RegisterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading, syncUser, setLoading } = useAuthStore();

  const [step, setStep] = useState<RegistrationStep>('auth');
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectUrl = safeRedirectPath(searchParams.get('redirect'));

  // Check if user is already authenticated on mount
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      // User already has an account, redirect
      router.replace(redirectUrl);
    }
  }, [isAuthenticated, isLoading, router, redirectUrl]);

  // Handle Firebase auth success - check if user needs additional info
  const handleAuthSuccess = async () => {
    setLoading(true);
    try {
      // Try to verify token with backend (creates user if not exists)
      const response = await userApi.verifyToken();

      if (response.success && response.data) {
        // User exists in backend
        await syncUser();

        // Check if user has name set
        if (!response.data.user.name || response.data.user.name === '') {
          // Need to collect name
          setStep('details');
        } else {
          // User is complete, redirect
          setStep('complete');
          setTimeout(() => {
            router.replace(redirectUrl);
          }, 1500);
        }
      } else {
        // Backend user creation failed
        setError(response.error?.message || 'Failed to create account. Please try again.');
        setStep('auth');
      }
    } catch (err) {
      console.error('Error verifying token:', err);
      setError('Failed to create account. Please try again.');
      setStep('auth');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuthSuccess = async () => {
    setLoading(true);
    try {
      // Try to verify token with backend
      const response = await userApi.verifyToken();

      if (response.success && response.data) {
        await syncUser();

        // Google users usually have name from their profile
        // Check if we need to ask for name
        if (!response.data.user.name || response.data.user.name === '') {
          setStep('details');
        } else {
          setStep('complete');
          setTimeout(() => {
            router.replace(redirectUrl);
          }, 1500);
        }
      } else {
        setError(response.error?.message || 'Failed to create account. Please try again.');
        setStep('auth');
      }
    } catch (err) {
      console.error('Error verifying token:', err);
      setError('Failed to create account. Please try again.');
      setStep('auth');
    } finally {
      setLoading(false);
    }
  };

  const handleAuthError = (errorMessage: string) => {
    console.error('Auth error:', errorMessage);
    setError(errorMessage);
  };

  const handleSubmitDetails = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError('Please enter your name');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await userApi.updateProfile({ name: name.trim() });

      if (response.success) {
        await syncUser();
        setStep('complete');
        setTimeout(() => {
          router.replace(redirectUrl);
        }, 1500);
      } else {
        setError(response.error?.message || 'Failed to update profile. Please try again.');
      }
    } catch (err) {
      console.error('Error updating profile:', err);
      setError('Failed to update profile. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Show loading state
  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center min-h-[300px]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="size-8 animate-spin text-primary" />
            <p className="text-muted-foreground">Setting up your account...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Don't render if already authenticated (will redirect)
  if (isAuthenticated && step === 'auth') {
    return null;
  }

  // Complete step
  if (step === 'complete') {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center min-h-[300px] gap-4">
          <div className="p-4 bg-green-100 dark:bg-green-900/20 rounded-full">
            <CheckCircle className="size-8 text-green-600 dark:text-green-500" />
          </div>
          <div className="text-center">
            <h2 className="text-xl font-semibold">Account created!</h2>
            <p className="text-muted-foreground mt-1">Redirecting you now...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Details step - collect additional info
  if (step === 'details') {
    return (
      <Card>
        <CardHeader className="text-center">
          <div className="flex justify-center mb-2">
            <div className="p-3 bg-primary/10 rounded-full">
              <UserPlus className="size-6 text-primary" />
            </div>
          </div>
          <CardTitle className="text-2xl">Complete your profile</CardTitle>
          <CardDescription>
            Just one more step to get you started
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmitDetails} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Your Name</Label>
              <Input
                id="name"
                type="text"
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                disabled={isSubmitting}
                autoFocus
              />
            </div>

            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}

            <Button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="w-full"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Complete Registration'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  // Auth step - initial registration
  return (
    <Card>
      <CardHeader className="text-center">
        <div className="flex justify-center mb-2">
          <div className="p-3 bg-primary/10 rounded-full">
            <UserPlus className="size-6 text-primary" />
          </div>
        </div>
        <CardTitle className="text-2xl">Create an account</CardTitle>
        <CardDescription>
          Sign up to start shopping with us
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {error && (
          <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-md">
            <p className="text-sm text-destructive">{error}</p>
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
          onSuccess={handleGoogleAuthSuccess}
          onError={handleAuthError}
        />

        {/* Login Link */}
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link
            href={`/auth/login${redirectUrl !== '/' ? `?redirect=${encodeURIComponent(redirectUrl)}` : ''}`}
            className="text-primary font-medium hover:underline"
          >
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export default function RegisterPage() {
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
      <RegisterContent />
    </Suspense>
  );
}
