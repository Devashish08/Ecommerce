'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { wishlistApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface WishlistButtonProps {
  productId: string;
  isInWishlist?: boolean;
  className?: string;
  variant?: 'default' | 'icon' | 'icon-sm';
  showLabel?: boolean;
}

export function WishlistButton({
  productId,
  isInWishlist: initialIsInWishlist = false,
  className,
  variant = 'icon',
  showLabel = false,
}: WishlistButtonProps) {
  const router = useRouter();
  const { isAuthenticated } = useAuthStore();

  const [isInWishlist, setIsInWishlist] = useState(initialIsInWishlist);
  const [isLoading, setIsLoading] = useState(false);
  const [showLoginDialog, setShowLoginDialog] = useState(false);

  // Update local state when prop changes
  useEffect(() => {
    setIsInWishlist(initialIsInWishlist);
  }, [initialIsInWishlist]);

  const handleToggleWishlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Check if user is authenticated
    if (!isAuthenticated) {
      setShowLoginDialog(true);
      return;
    }

    // Optimistic update
    const previousState = isInWishlist;
    setIsInWishlist(!isInWishlist);
    setIsLoading(true);

    try {
      if (previousState) {
        // Remove from wishlist
        const response = await wishlistApi.removeFromWishlist(productId);
        if (response.success) {
          toast.success('Removed from wishlist');
        } else {
          // Revert on failure
          setIsInWishlist(previousState);
          toast.error(response.error?.message || 'Failed to remove from wishlist');
        }
      } else {
        // Add to wishlist
        const response = await wishlistApi.addToWishlist(productId);
        if (response.success) {
          toast.success('Added to wishlist');
        } else {
          // Revert on failure
          setIsInWishlist(previousState);
          toast.error(response.error?.message || 'Failed to add to wishlist');
        }
      }
    } catch (err) {
      // Revert on error
      setIsInWishlist(previousState);
      console.error('Error toggling wishlist:', err);
      toast.error('Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = () => {
    setShowLoginDialog(false);
    router.push('/auth/login?redirect=' + encodeURIComponent(window.location.pathname));
  };

  const buttonSize = variant === 'icon-sm' ? 'icon-sm' : variant === 'icon' ? 'icon' : 'default';

  return (
    <>
      <Button
        variant="ghost"
        size={buttonSize}
        className={cn(
          'transition-colors',
          variant !== 'default' && 'bg-white/80 hover:bg-white',
          isInWishlist && 'text-red-500 hover:text-red-600',
          !isInWishlist && 'text-muted-foreground hover:text-red-500',
          className
        )}
        onClick={handleToggleWishlist}
        disabled={isLoading}
        aria-label={isInWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
      >
        <Heart
          className={cn(
            variant === 'icon-sm' ? 'h-3 w-3' : 'h-4 w-4',
            isInWishlist && 'fill-current',
            isLoading && 'animate-pulse'
          )}
        />
        {showLabel && (
          <span className="ml-2">
            {isInWishlist ? 'Remove from Wishlist' : 'Add to Wishlist'}
          </span>
        )}
      </Button>

      {/* Login Prompt Dialog */}
      <Dialog open={showLoginDialog} onOpenChange={setShowLoginDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sign in required</DialogTitle>
            <DialogDescription>
              Please sign in to your account to add items to your wishlist.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLoginDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleLogin}>
              Sign In
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
