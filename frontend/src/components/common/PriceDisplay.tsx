import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { formatPrice, getDiscountPercentage } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';

interface PriceDisplayProps {
  price: number;
  comparePrice?: number | null;
  size?: 'sm' | 'md' | 'lg';
  showDiscount?: boolean;
  className?: string;
}

const sizeClasses = {
  sm: { price: 'text-sm font-medium', compare: 'text-xs' },
  md: { price: 'text-lg font-semibold', compare: 'text-sm' },
  lg: { price: 'text-2xl font-bold', compare: 'text-base' },
};

export function PriceDisplay({
  price,
  comparePrice,
  size = 'md',
  showDiscount = true,
  className
}: PriceDisplayProps) {
  const t = useTranslations('Storefront.product');
  const discount = getDiscountPercentage(price, comparePrice ?? null);
  const classes = sizeClasses[size];

  return (
    <div className={cn('flex items-center gap-2 flex-wrap', className)}>
      <span className={classes.price}>{formatPrice(price)}</span>
      {comparePrice != null && comparePrice > price && (
        <>
          <span className={cn('text-muted-foreground line-through', classes.compare)}>
            {formatPrice(comparePrice)}
          </span>
          {showDiscount && discount && (
            <Badge variant="secondary" className="text-xs">
              {t('off', { percent: discount })}
            </Badge>
          )}
        </>
      )}
    </div>
  );
}
