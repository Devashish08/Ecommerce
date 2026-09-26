'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, MapPin, Store } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { shopApi } from '@/lib/api';
import type { ShopDirectoryItem } from '@/types';

export default function HomePage() {
  const [shops, setShops] = useState<ShopDirectoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const retry = () => {
    setIsLoading(true);
    setError(null);
    setRetryKey((key) => key + 1);
  };

  useEffect(() => {
    let cancelled = false;
    void shopApi.listShops().then((response) => {
      if (cancelled) return;
      if (response.success && response.data) {
        setShops(response.data);
      } else {
        setShops([]);
        setError(response.error?.message || 'Could not load shops.');
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  return (
    <main className="min-h-screen bg-background">
      <section className="container mx-auto px-4 py-10 sm:py-14 md:py-20">
        <div className="mx-auto max-w-4xl">
          <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            <Store className="h-6 w-6 text-primary" />
          </div>
          <div className="mb-8 space-y-3 sm:mb-10">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Choose a shop</h1>
            <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
              Browse local shops and see what is available.
            </p>
          </div>

          {isLoading ? (
            <div role="status" className="rounded-xl border bg-card p-8 text-center text-muted-foreground">
              Loading shops…
            </div>
          ) : error ? (
            <div role="alert" className="rounded-xl border bg-card p-8 text-center">
              <h2 className="text-xl font-semibold">Unable to load shops</h2>
              <p className="mt-2 text-sm text-muted-foreground">{error}</p>
              <Button className="mt-5" onClick={retry}>Try Again</Button>
            </div>
          ) : shops.length === 0 ? (
            <div className="rounded-xl border bg-card p-8 text-center">
              <h2 className="text-xl font-semibold">No shops available</h2>
              <p className="mt-2 text-sm text-muted-foreground">Please check back soon.</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {shops.map((shop) => (
                <Link key={shop.id} href={`/${shop.slug}`} aria-label={`Open ${shop.name}`} className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Card className="h-full transition-colors group-hover:border-primary/50">
                    <CardHeader>
                      <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                        <Store className="h-5 w-5 text-primary" />
                      </div>
                      <CardTitle className="text-lg">{shop.name}</CardTitle>
                      {shop.city && (
                        <CardDescription className="flex items-center gap-1.5">
                          <MapPin className="h-4 w-4" />
                          {shop.city}
                        </CardDescription>
                      )}
                    </CardHeader>
                    <CardContent className="flex items-center text-sm font-medium text-primary">
                      Shop now
                      <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
