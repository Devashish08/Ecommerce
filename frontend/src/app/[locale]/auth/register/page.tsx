'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PhoneOTPAuth } from '@/components/auth/PhoneOTPAuth';
import { GoogleAuth } from '@/components/auth/GoogleAuth';
import { phoneSignInEnabled } from '@/lib/signInMethods';
import { useAuthStore } from '@/store/authStore';
import { userApi } from '@/lib/api';
import { safeRedirectPath } from '@/lib/redirect';
import { UserPlus, Loader2, CheckCircle } from 'lucide-react';

type RegistrationStep = 'auth' | 'details' | 'complete';

function RegisterContent() {
  const t = useTranslations('Auth');
  const phoneSignIn = phoneSignInEnabled();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, isLoading, syncUser, error: authError, firebaseUser } = useAuthStore();

  const [step, setStep] = useState<RegistrationStep>('auth');
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectUrl = safeRedirectPath(searchParams.get('redirect'));

  // Check if user is already authenticated on mount
  useEffect(() => {
    if (!isLoading && !isSubmitting && isAuthenticated && user?.name?.trim() && step === 'auth' && !authError) {
      // User already has an account, redirect
      router.replace(redirectUrl);
    }
  }, [isAuthenticated, isLoading, isSubmitting, user, step, authError, router, redirectUrl]);

  useEffect(() => {
    if (step !== 'complete') return;
    const timer = setTimeout(() => router.replace(redirectUrl), 1500);
    return () => clearTimeout(timer);
  }, [step, router, redirectUrl]);

  // Handle Firebase auth success - check if user needs additional info
  const handleAuthSuccess = async () => {
    setIsSubmitting(true);
    setError(null);
    if (await syncUser()) {
      setStep(useAuthStore.getState().user?.name?.trim() ? 'complete' : 'details');
    }
    setIsSubmitting(false);
  };

  const handleAuthError = (errorMessage: string) => {
    console.error('Auth error:', errorMessage);
    setError(errorMessage);
  };

  const handleSubmitDetails = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError(t('register.nameRequired'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await userApi.updateProfile({ name: name.trim() });

      if (response.success) {
        // Stay on the name step if refreshing the saved profile fails.
        if (await syncUser()) setStep('complete');
      } else {
        setError(response.error?.message || t('register.updateFailed'));
      }
    } catch (err) {
      console.error('Error updating profile:', err);
      setError(t('register.updateFailed'));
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
            <p className="text-muted-foreground">{t('register.settingUp')}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Don't render if already authenticated (will redirect)
  if (!isSubmitting && isAuthenticated && user?.name?.trim() && step === 'auth' && !authError) {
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
            <h2 className="text-xl font-semibold">{t('register.accountCreated')}</h2>
            <p className="text-muted-foreground mt-1">{t('register.redirecting')}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Details step - collect additional info
  if (step === 'details' || (isAuthenticated && !user?.name?.trim())) {
    return (
      <Card>
        <CardHeader className="text-center">
          <div className="flex justify-center mb-2">
            <div className="p-3 bg-primary/10 rounded-full">
              <UserPlus className="size-6 text-primary" />
            </div>
          </div>
          <CardTitle className="text-2xl">{t('register.completeTitle')}</CardTitle>
          <CardDescription>
            {t('register.completeDescription')}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmitDetails} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">{t('register.yourName')}</Label>
              <Input
                id="name"
                type="text"
                placeholder={t('register.namePlaceholder')}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                disabled={isSubmitting}
                autoFocus
              />
            </div>

            {(error || authError) && (
              <p role="alert" className="text-sm text-destructive">{error || authError}</p>
            )}

            <Button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="w-full"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {t('register.saving')}
                </>
              ) : (
                t('register.completeRegistration')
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
        <CardTitle className="text-2xl">{t('register.title')}</CardTitle>
        <CardDescription>
          {t('register.description')}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {(error || authError) && (
          <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-md">
            <p role="alert" className="text-sm text-destructive">{error || authError}</p>
            {authError && firebaseUser && <Button onClick={handleAuthSuccess} disabled={isSubmitting}>{t('retryVerification')}</Button>}
          </div>
        )}

        {phoneSignIn && (
          <>
            <PhoneOTPAuth
              onSuccess={handleAuthSuccess}
              onError={handleAuthError}
            />

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <Separator className="w-full" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">
                  {t('orContinueWith')}
                </span>
              </div>
            </div>
          </>
        )}

        {/* Google Authentication */}
        <GoogleAuth
          onSuccess={handleAuthSuccess}
          onError={handleAuthError}
        />

        {/* Login Link */}
        <p className="text-center text-sm text-muted-foreground">
          {t('register.haveAccount')}{' '}
          <Link
            href={`/auth/login${redirectUrl !== '/' ? `?redirect=${encodeURIComponent(redirectUrl)}` : ''}`}
            className="text-primary font-medium hover:underline"
          >
            {t('register.signIn')}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export default function RegisterPage() {
  const t = useTranslations('Auth');
  return (
    <Suspense
      fallback={
        <Card>
          <CardContent className="flex items-center justify-center min-h-[300px]">
            <div className="animate-pulse text-muted-foreground">{t('loading')}</div>
          </CardContent>
        </Card>
      }
    >
      <RegisterContent />
    </Suspense>
  );
}
