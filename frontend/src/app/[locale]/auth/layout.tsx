import { Store } from 'lucide-react';
import { Link } from '@/i18n/navigation';

interface AuthLayoutProps {
  children: React.ReactNode;
}

export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted/30 px-4 py-8">
      {/* Logo */}
      <Link
        href="/"
        className="flex items-center gap-2 mb-8 text-2xl font-bold text-primary hover:opacity-80 transition-opacity"
      >
        <Store className="size-8" />
        <span>Browse shops</span>
      </Link>

      {/* Auth Card Container */}
      <div className="w-full max-w-md">
        {children}
      </div>

      {/* Footer */}
      <p className="mt-8 text-sm text-muted-foreground text-center">
        By continuing, you agree to our{' '}
        <Link href="/terms" className="text-primary hover:underline">
          Terms of Service
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="text-primary hover:underline">
          Privacy Policy
        </Link>
      </p>
    </div>
  );
}
