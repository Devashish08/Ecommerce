import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { getStockStatus, getStockStatusLabel } from '@/lib/utils';

interface StockBadgeProps {
  stock: number;
  threshold?: number;
  className?: string;
}

export function StockBadge({ stock, threshold = 5, className }: StockBadgeProps) {
  const status = getStockStatus(stock, threshold);
  const label = getStockStatusLabel(stock, threshold);

  const variants: Record<typeof status, 'default' | 'secondary' | 'destructive'> = {
    in_stock: 'default',
    low_stock: 'secondary',
    out_of_stock: 'destructive',
  };

  return (
    <Badge variant={variants[status]} className={cn(className)}>
      {label}
    </Badge>
  );
}
