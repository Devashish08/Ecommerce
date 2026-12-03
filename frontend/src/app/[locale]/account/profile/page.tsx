'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuthStore } from '@/store';
import { userApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Lock } from 'lucide-react';

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function ProfilePage() {
  const t = useTranslations('AccountProfile');
  const router = useRouter();
  const { user, setUser, firebaseUser } = useAuthStore();
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
  });

  // Check if the user logged in with Google (has firebase email that matches)
  const isGoogleUser =
    firebaseUser?.providerData?.[0]?.providerId === 'google.com';

  useEffect(() => {
    if (user) {
      setFormData({
        name: user.name || '',
        email: user.email || '',
      });
    }
  }, [user]);

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      toast.error(t('toast.nameRequired'));
      return;
    }
    if (!isGoogleUser && formData.email.trim() && !isValidEmail(formData.email.trim())) {
      toast.error(t('toast.invalidEmail'));
      return;
    }

    setIsLoading(true);

    try {
      const updateData: { name: string; email?: string } = {
        name: formData.name.trim(),
      };

      // Only include email if it's not a Google user
      if (!isGoogleUser) {
        updateData.email = formData.email.trim();
      }

      const response = await userApi.updateProfile(updateData);

      if (response.success && response.data) {
        setUser(response.data);
        toast.success(t('toast.updated'));
        router.push('/account');
      } else {
        toast.error(response.error?.message || t('toast.updateFailed'));
      }
    } catch (error) {
      console.error('Failed to update profile:', error);
      toast.error(t('toast.genericError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Back Link */}
      <Link
        href="/account"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        {t('backToAccount')}
      </Link>

      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>
            {t('subtitle')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Avatar Preview */}
            <div className="flex items-center gap-4">
              <Avatar className="h-20 w-20">
                <AvatarImage src="" alt={formData.name || t('user')} />
                <AvatarFallback className="text-xl">
                  {formData.name ? getInitials(formData.name) : t('userInitial')}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="font-medium">{formData.name || t('yourName')}</p>
                <p className="text-sm text-muted-foreground">
                  {formData.email || user?.phone || t('yourContactInfo')}
                </p>
              </div>
            </div>

            {/* Name Field */}
            <div className="space-y-2">
              <Label htmlFor="name">{t('fullName')}</Label>
              <Input
                id="name"
                type="text"
                placeholder={t('namePlaceholder')}
                value={formData.name}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, name: e.target.value }))
                }
                disabled={isLoading}
                required
              />
            </div>

            {/* Email Field */}
            <div className="space-y-2">
              <Label htmlFor="email">{t('emailAddress')}</Label>
              {isGoogleUser ? (
                <div className="relative">
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    disabled
                    className="pr-10 bg-muted"
                  />
                  <Lock className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                </div>
              ) : (
                <Input
                  id="email"
                  type="email"
                  placeholder={t('emailPlaceholder')}
                  value={formData.email}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, email: e.target.value }))
                  }
                  disabled={isLoading}
                />
              )}
              {isGoogleUser && (
                <p className="text-sm text-muted-foreground">
                  {t('emailLockedForGoogle')}
                </p>
              )}
            </div>

            {/* Phone (Read-only) */}
            {user?.phone && (
              <div className="space-y-2">
                <Label htmlFor="phone">{t('phoneNumber')}</Label>
                <div className="relative">
                  <Input
                    id="phone"
                    type="tel"
                    value={user.phone}
                    disabled
                    className="pr-10 bg-muted"
                  />
                  <Lock className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                </div>
                <p className="text-sm text-muted-foreground">
                  {t('phoneLocked')}
                </p>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-3 pt-4">
              <Button type="submit" disabled={isLoading}>
                {isLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {t('save')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push('/account')}
                disabled={isLoading}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
