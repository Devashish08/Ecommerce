import { Link } from '@/i18n/navigation';
import { SafeImage } from '@/components/common/SafeImage';
import { safeImageUrl } from '@/lib/utils';
import type { Category } from '@/types';

interface CategoryCardProps {
  category: Category;
  shopSlug: string;
}

// A round picture with the name under it: small enough for a row that scrolls sideways on a phone.
export function CategoryCard({ category, shopSlug }: CategoryCardProps) {
  const imageUrl = safeImageUrl(category.image_url, '');

  return (
    <Link
      href={`/${shopSlug}/category/${category.slug}`}
      className="group flex w-20 shrink-0 snap-start flex-col items-center gap-2 text-center sm:w-24"
    >
      <span className="block h-20 w-20 overflow-hidden rounded-full border bg-muted shadow-card transition-shadow group-hover:shadow-raised sm:h-24 sm:w-24">
        {imageUrl ? (
          <SafeImage src={imageUrl} alt={category.name} width={96} />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-brand-soft text-2xl font-bold text-primary/50">
            {category.name.charAt(0)}
          </span>
        )}
      </span>
      <span className="line-clamp-2 text-xs font-medium leading-4 sm:text-sm">{category.name}</span>
    </Link>
  );
}
