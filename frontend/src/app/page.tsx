import Link from 'next/link';
import { ArrowRight, ShieldCheck, Store } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-background">
      <section className="container mx-auto px-4 py-16 md:py-24">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
            <Store className="h-6 w-6 text-primary" />
          </div>
          <div className="space-y-3">
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
              Multi-Shop Ecommerce
            </h1>
            <p className="text-lg text-muted-foreground">
              Shop-specific storefronts for local businesses with cart,
              checkout, order tracking, and shop-admin operations.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/green-grocery">
                Open Demo Shop
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/admin">Admin Dashboard</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="border-t bg-muted/30">
        <div className="container mx-auto grid gap-4 px-4 py-10 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Store className="h-4 w-4" />
                Customer Entry
              </CardTitle>
              <CardDescription>
                Customers normally enter through a shop URL such as
                `/green-grocery`.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary">
                <Link href="/green-grocery">Visit Green Grocery</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4" />
                Operations
              </CardTitle>
              <CardDescription>
                Shop admins manage products, categories, settings, inquiries,
                and order workflow from the admin area.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary">
                <Link href="/auth/login?redirect=/admin">Sign In</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>
    </main>
  );
}
