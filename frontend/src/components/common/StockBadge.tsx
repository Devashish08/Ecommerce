import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { getStockStatus } from '@/lib/utils';

interface StockBadgeProps {
  stock: number;
  threshold?: number;
  className?: string;
}

export function StockBadge({ stock, threshold = 5, className }: StockBadgeProps) {
  const t = useTranslations('Common.stock');
  const status = getStockStatus(stock, threshold);
  const labels: Record<typeof status, string> = {
    in_stock: t('in_stock'),
    low_stock: t('low_stock', { count: stock }),
    out_of_stock: t('out_of_stock'),
  };

  const variants: Record<typeof status, 'default' | 'secondary' | 'destructive'> = {
    in_stock: 'default',
    low_stock: 'secondary',
    out_of_stock: 'destructive',
  };

  return (
    <Badge variant={variants[status]} className={cn(className)}>
      {labels[status]}
    </Badge>
  );
}
