'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuthStore } from '@/store';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import {
  User,
  Mail,
  Phone,
  Package,
  MapPin,
  Heart,
  LogOut,
  Pencil,
  ChevronRight,
} from 'lucide-react';

export default function AccountPage() {
  const t = useTranslations('Account');
  const format = useFormatter();
  const router = useRouter();
  const { user, logout } = useAuthStore();

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const quickLinks = [
    {
      href: '/account/orders',
      label: t('quickLinks.orders.label'),
      description: t('quickLinks.orders.description'),
      icon: Package,
    },
    {
      href: '/account/addresses',
      label: t('quickLinks.addresses.label'),
      description: t('quickLinks.addresses.description'),
      icon: MapPin,
    },
    {
      href: '/account/wishlist',
      label: t('quickLinks.wishlist.label'),
      description: t('quickLinks.wishlist.description'),
      icon: Heart,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Profile Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar className="h-16 w-16 shrink-0">
                <AvatarImage src="" alt={user?.name || t('user')} />
                <AvatarFallback className="text-lg">
                  {user?.name ? getInitials(user.name) : t('userInitial')}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <CardTitle className="text-xl break-words">{user?.name || t('user')}</CardTitle>
                <CardDescription>
                  {t('memberSince', {
                    date: user?.created_at
                      ? format.dateTime(new Date(user.created_at), {
                          timeZone: 'Asia/Kolkata',
                          month: 'long',
                          year: 'numeric',
                        })
                      : t('notAvailable'),
                  })}
                </CardDescription>
              </div>
            </div>
            <Button variant="outline" className="h-11 sm:h-9" asChild>
              <Link href="/account/profile">
                <Pencil className="h-4 w-4 mr-2" />
                {t('editProfile')}
              </Link>
            </Button>
          </div>
        </CardHeader>
        <Separator />
        <CardContent className="pt-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Name */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <User className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{t('fullName')}</p>
                <p className="font-medium">{user?.name || t('notSet')}</p>
              </div>
            </div>

            {/* Email */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <Mail className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{t('emailAddress')}</p>
                <p className="font-medium">{user?.email || t('notSet')}</p>
              </div>
            </div>

            {/* Phone */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <Phone className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{t('phoneNumber')}</p>
                <p className="font-medium">{user?.phone || t('notSet')}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Quick Links */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {quickLinks.map((link) => {
          const Icon = link.icon;
          return (
            <Link key={link.href} href={link.href}>
              <Card className="h-full transition-colors hover:bg-accent/50 cursor-pointer">
                <CardContent className="flex items-center gap-4 p-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                    <Icon className="h-6 w-6 text-primary" />
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold">{link.label}</p>
                    <p className="text-sm text-muted-foreground">
                      {link.description}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 text-muted-foreground" />
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Logout Button (Mobile) */}
      <div className="lg:hidden">
        <Button
          variant="outline"
          className="w-full justify-center gap-2"
          onClick={handleLogout}
        >
          <LogOut className="h-5 w-5" />
          {t('logout')}
        </Button>
      </div>
    </div>
  );
}
