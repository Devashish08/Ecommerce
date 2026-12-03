import { Store } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

interface AuthLayoutProps {
  children: React.ReactNode;
}

export default function AuthLayout({ children }: AuthLayoutProps) {
  const t = useTranslations('Auth.layout');
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted/30 px-4 py-8">
      {/* Logo */}
      <Link
        href="/"
        className="flex items-center gap-2 mb-8 text-2xl font-bold text-primary hover:opacity-80 transition-opacity"
      >
        <Store className="size-8" />
        <span>{t('browseShops')}</span>
      </Link>

      {/* Auth Card Container */}
      <div className="w-full max-w-md">
        {children}
      </div>

      {/* Footer */}
      <p className="mt-8 text-sm text-muted-foreground text-center">
        {t.rich('agreement', {
          terms: (chunks) => (
            <Link href="/terms" className="text-primary hover:underline">
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link href="/privacy" className="text-primary hover:underline">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
