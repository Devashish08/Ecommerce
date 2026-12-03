'use client';

import { useState, useEffect } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { wishlistApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { safeRedirectPath } from '@/lib/redirect';
import { clearWishlist, loadWishlist, useWishlistState } from './wishlistState';

interface WishlistButtonProps {
  productId: string;
  className?: string;
  variant?: 'default' | 'icon' | 'icon-sm';
  showLabel?: boolean;
}

export function WishlistButton({ productId, className, variant = 'icon', showLabel = false }: WishlistButtonProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, user } = useAuthStore();
  const userId = isAuthenticated ? user?.id : null;
  const saved = useWishlistState();
  const [isSaving, setIsSaving] = useState(false);
  const isInWishlist = Boolean(userId && saved.userId === userId && saved.ids.includes(productId));
  const isLoading = isSaving || Boolean(userId && (saved.userId !== userId || saved.loading));

  useEffect(() => {
    if (userId) void loadWishlist(userId);
    else clearWishlist();
  }, [userId]);

  const isCurrentUser = () => {
    const auth = useAuthStore.getState();
    return auth.isAuthenticated && auth.user?.id === userId;
  };

  const handleToggleWishlist = async () => {
    if (!userId) {
      router.push('/auth/login?redirect=' + encodeURIComponent(safeRedirectPath(pathname)));
      return;
    }
    if (saved.error) {
      await loadWishlist(userId);
      return;
    }
    setIsSaving(true);
    try {
      const response = isInWishlist
        ? await wishlistApi.removeFromWishlist(productId)
        : await wishlistApi.addToWishlist(productId);
      if (!response.success) {
        if (isCurrentUser()) toast.error(response.error?.message || 'Could not update wishlist');
        return;
      }
      const current = useWishlistState.getState();
      if (!isCurrentUser() || current.userId !== userId) return;
      useWishlistState.setState({ ids: isInWishlist
        ? current.ids.filter((id) => id !== productId)
        : [...new Set([...current.ids, productId])] });
      toast.success(isInWishlist ? 'Removed from wishlist' : 'Added to wishlist');
    } catch {
      if (isCurrentUser()) toast.error('Could not update wishlist. Try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const label = saved.error && userId ? 'Retry wishlist' : isInWishlist ? 'Remove from wishlist' : 'Add to wishlist';
  return (
    <Button
      variant="ghost"
      size={variant === 'icon-sm' ? 'icon-sm' : variant === 'icon' ? 'icon' : 'default'}
      className={cn('transition-colors', variant !== 'default' && 'bg-white/80 hover:bg-white',
        isInWishlist ? 'text-red-500 hover:text-red-600' : 'text-muted-foreground hover:text-red-500', className)}
      onClick={handleToggleWishlist}
      disabled={isLoading}
      aria-label={label}
      aria-pressed={isInWishlist}
      title={saved.error && userId ? saved.error : label}
    >
      <Heart className={cn(variant === 'icon-sm' ? 'h-3 w-3' : 'h-4 w-4', isInWishlist && 'fill-current', isLoading && 'animate-pulse')} />
      {showLabel && <span className="ml-2">{label}</span>}
      {saved.error && userId && <span className="text-xs">Retry</span>}
    </Button>
  );
}
