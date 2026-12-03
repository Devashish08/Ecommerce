import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatsCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  // "attention" marks a number the shop has to act on, such as orders that wait.
  tone?: 'neutral' | 'attention';
  className?: string;
}

// One number with its name. Small enough for two in a row on a phone.
export function StatsCard({ title, value, icon: Icon, tone = 'neutral', className }: StatsCardProps) {
  return (
    <div className={cn('flex items-center justify-between gap-2 rounded-lg border bg-card p-3 shadow-card md:p-5', className)}>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground md:text-sm">{title}</p>
        <p className="truncate text-xl font-bold md:text-2xl">{value}</p>
      </div>
      <div
        className={cn(
          'shrink-0 rounded-full p-2 md:p-3',
          tone === 'attention' ? 'bg-warning-soft text-warning' : 'bg-brand-soft text-primary'
        )}
      >
        <Icon className="h-5 w-5 md:h-6 md:w-6" aria-hidden="true" />
      </div>
    </div>
  );
}
