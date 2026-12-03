'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { CancelReason as CancelReasonValue } from '@/types';

const REASONS = ['customer', 'shop', 'expired'] as const;

interface CancelReasonProps {
  reason: CancelReasonValue | null | undefined;
  // The customer reads "you cancelled"; the shop reads "the customer cancelled".
  audience: 'customer' | 'admin';
  className?: string;
}

// One line that says who cancelled an order. Nothing when the server has no reason.
export function CancelReason({ reason, audience, className }: CancelReasonProps) {
  const t = useTranslations('OrderStatus');
  if (!reason || !(REASONS as readonly string[]).includes(reason)) return null;
  const key = audience === 'admin' ? 'cancelReasonAdmin' : 'cancelReason';
  return <p className={cn('text-sm text-muted-foreground', className)}>{t(`${key}.${reason}`)}</p>;
}
