import { MessageCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { getWhatsAppLink } from '@/lib/utils';
import { cn } from '@/lib/utils';

interface WhatsAppButtonProps {
  phone: string;
  message?: string;
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  className?: string;
  children?: React.ReactNode;
}

export function WhatsAppButton({
  phone,
  message,
  variant = 'default',
  size = 'default',
  className,
  children
}: WhatsAppButtonProps) {
  const t = useTranslations('Common');
  const handleClick = () => {
    window.open(getWhatsAppLink(phone, message), '_blank');
  };

  return (
    <Button
      onClick={handleClick}
      variant={variant}
      size={size}
      className={cn('bg-green-600 hover:bg-green-700 text-white', className)}
    >
      <MessageCircle className="h-4 w-4 mr-2" />
      {children || t('whatsapp')}
    </Button>
  );
}
