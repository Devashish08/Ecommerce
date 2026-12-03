'use client';

import { MoreVertical, Edit, Trash2, Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Address } from '@/types';

interface AddressCardProps {
  address: Address;
  onEdit: (address: Address) => void;
  onDelete: (address: Address) => void;
  onSetDefault: (address: Address) => void;
}

export function AddressCard({ address, onEdit, onDelete, onSetDefault }: AddressCardProps) {
  const t = useTranslations('AddressCard');
  const fullAddress = [
    address.address_line1,
    address.address_line2,
    address.city,
    address.state,
    address.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Card className="relative">
      <CardContent className="p-4 md:p-6">
        {/* Header with name and actions */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-base">{address.name}</h3>
            {address.is_default && (
              <Badge variant="secondary" className="text-xs">
                {t('default')}
              </Badge>
            )}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="shrink-0">
                <MoreVertical className="h-4 w-4" />
                <span className="sr-only">{t('openMenu')}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEdit(address)}>
                <Edit className="h-4 w-4" />
                {t('edit')}
              </DropdownMenuItem>
              {!address.is_default && (
                <DropdownMenuItem onClick={() => onSetDefault(address)}>
                  <Star className="h-4 w-4" />
                  {t('setDefault')}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(address)}
              >
                <Trash2 className="h-4 w-4" />
                {t('delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Address details */}
        <div className="mt-3 space-y-1">
          <p className="text-sm text-muted-foreground">{fullAddress}</p>
          <p className="text-sm text-muted-foreground">{t('phone', { phone: address.phone })}</p>
        </div>
      </CardContent>
    </Card>
  );
}
