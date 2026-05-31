'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { shopApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Store, ShoppingBag, ArrowRight } from 'lucide-react';
import type { Shop } from '@/types';

export default function HomePage() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchShops = async () => {
      try {
        // Try to get a list of shops - for now we'll show a simple landing
        // In production, you might have a public shops endpoint
        setIsLoading(false);
      } catch (error) {
        console.error('Error fetching shops:', error);
        setIsLoading(false);
      }
    };

    fetchShops();
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted">
      {/* Hero Section */}
      <div className="container mx-auto px-4 py-16 md:py-24">
        <div className="flex flex-col items-center text-center space-y-8">
          <div className="flex items-center justify-center w-20 h-20 rounded-full bg-primary/10">
            <ShoppingBag className="w-10 h-10 text-primary" />
          </div>

          <h1 className="text-4xl md:text-6xl font-bold tracking-tight">
            Welcome to <span className="text-primary">ShopHub</span>
          </h1>

          <p className="text-xl text-muted-foreground max-w-2xl">
            Your one-stop destination for amazing products from local shops.
            Browse, shop, and get your favorites delivered to your doorstep.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 mt-8">
            <Link href="/auth/login">
              <Button size="lg" className="gap-2">
                Get Started
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link href="/auth/register">
              <Button size="lg" variant="outline">
                Create Account
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Features Section */}
      <div className="container mx-auto px-4 py-16">
        <div className="grid md:grid-cols-3 gap-8">
          <Card>
            <CardHeader>
              <Store className="w-10 h-10 text-primary mb-4" />
              <CardTitle>Local Shops</CardTitle>
              <CardDescription>
                Discover amazing products from trusted local businesses in your area.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <ShoppingBag className="w-10 h-10 text-primary mb-4" />
              <CardTitle>Easy Shopping</CardTitle>
              <CardDescription>
                Browse products, add to cart, and checkout with ease. Multiple payment options available.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <ArrowRight className="w-10 h-10 text-primary mb-4" />
              <CardTitle>Fast Delivery</CardTitle>
              <CardDescription>
                Get your orders delivered quickly with real-time tracking and updates.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </div>

      {/* CTA Section */}
      <div className="container mx-auto px-4 py-16">
        <Card className="bg-primary text-primary-foreground">
          <CardContent className="flex flex-col md:flex-row items-center justify-between p-8 gap-6">
            <div>
              <h2 className="text-2xl font-bold mb-2">Ready to start shopping?</h2>
              <p className="text-primary-foreground/80">
                Create an account to save your favorites and track orders.
              </p>
            </div>
            <Link href="/auth/register">
              <Button size="lg" variant="secondary" className="whitespace-nowrap">
                Sign Up Now
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Footer */}
      <footer className="border-t mt-16">
        <div className="container mx-auto px-4 py-8">
          <p className="text-center text-muted-foreground">
            &copy; {new Date().getFullYear()} ShopHub. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
