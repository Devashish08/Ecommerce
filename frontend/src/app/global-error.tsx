'use client';

import { useEffect } from 'react';
import { reportFrontendError } from '@/lib/telemetry';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportFrontendError('react_error', error, {
      source: 'global-error',
      component_stack: error.digest || '',
    });
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p className="max-w-md text-muted-foreground">
            The error has been recorded. Try again or return to the shop home page.
          </p>
          <Button onClick={reset}>Try Again</Button>
        </main>
      </body>
    </html>
  );
}
