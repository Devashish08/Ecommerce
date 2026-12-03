'use client';

/* eslint-disable @next/next/no-img-element */

import { useCallback, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { sizedSrcSet } from '@/lib/imageUrl';
import { cn } from '@/lib/utils';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  // The first image of a page loads at once; every other image waits until it is near the screen.
  eager?: boolean;
  // The widest the picture is shown, in CSS pixels. With it a picture that can
  // be resized is loaded at that size and not at the size of the upload.
  width?: number;
}

// An image that shows a quiet placeholder, not the browser's broken-image mark,
// when there is no picture or it does not load.
export function SafeImage({ src, alt, className, eager = false, width }: SafeImageProps) {
  // What did not load for this picture: only its resized copy, or the picture itself.
  const [failed, setFailed] = useState<{ src: string; what: 'resized' | 'picture' } | null>(null);

  const resized = src && width ? sizedSrcSet(src, width) : null;
  const failure = failed && failed.src === src ? failed.what : null;
  // When the resized copy does not load (for example an account that refuses
  // resizing), the picture as it was uploaded is tried before the placeholder.
  const showResized = resized !== null && failure === null;

  const markFailed = useCallback(() => {
    if (src) setFailed({ src, what: showResized ? 'resized' : 'picture' });
  }, [src, showResized]);

  // A picture of a server-rendered page can fail before React listens for the
  // error event, so the element is also checked when React attaches to it.
  const checkLoaded = useCallback((element: HTMLImageElement | null) => {
    if (element?.complete && element.naturalWidth === 0) markFailed();
  }, [markFailed]);

  if (!src || failure === 'picture') {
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
      // A new element for the second try: the browser then starts a clean load.
      key={showResized ? 'resized' : 'picture'}
      ref={checkLoaded}
      // Browsers take the resized copy from srcSet; src stays the picture as it was uploaded.
      src={src}
      srcSet={showResized ? resized : undefined}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={markFailed}
      className={cn('h-full w-full object-cover', className)}
    />
  );
}
