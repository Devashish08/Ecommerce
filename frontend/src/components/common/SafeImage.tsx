'use client';

/* eslint-disable @next/next/no-img-element */

import { useCallback, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  // The first image of a page loads at once; every other image waits until it is near the screen.
  eager?: boolean;
}

// An image that shows a quiet placeholder, not the browser's broken-image mark,
// when there is no picture or it does not load.
export function SafeImage({ src, alt, className, eager = false }: SafeImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  // A picture of a server-rendered page can fail before React listens for the
  // error event, so the element is also checked when React attaches to it.
  const checkLoaded = useCallback((element: HTMLImageElement | null) => {
    if (src && element?.complete && element.naturalWidth === 0) setFailedSrc(src);
  }, [src]);

  if (!src || failedSrc === src) {
    return (
      <div
        // A decorative picture (empty alt) stays out of the accessibility tree.
        {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
        className={cn('flex h-full w-full items-center justify-center bg-muted text-muted-foreground/60', className)}
      >
        <ImageOff className="h-8 w-8" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      ref={checkLoaded}
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={cn('h-full w-full object-cover', className)}
    />
  );
}
