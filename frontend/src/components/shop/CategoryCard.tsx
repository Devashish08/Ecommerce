/* eslint-disable @next/next/no-img-element */

import { Link } from '@/i18n/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { safeImageUrl } from '@/lib/utils';
import type { Category } from '@/types';

interface CategoryCardProps {
  category: Category;
  shopSlug: string;
}

export function CategoryCard({ category, shopSlug }: CategoryCardProps) {
  const imageUrl = safeImageUrl(category.image_url, '');

  return (
    <Link href={`/${shopSlug}/category/${category.slug}`}>
      <Card className="group overflow-hidden hover:shadow-md transition-shadow">
        <div className="relative aspect-square overflow-hidden bg-muted">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={category.name}
              className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/10 to-primary/20">
              <span className="text-4xl font-bold text-primary/30">
                {category.name.charAt(0)}
              </span>
            </div>
          )}
        </div>
        <CardContent className="p-4 text-center">
          <h3 className="font-medium">{category.name}</h3>
        </CardContent>
      </Card>
    </Link>
  );
}
