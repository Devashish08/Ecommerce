import { MessageCircle } from 'lucide-react';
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
      {children || 'WhatsApp'}
    </Button>
  );
}

// Floating WhatsApp button for shop pages
export function FloatingWhatsAppButton({ phone, shopName }: { phone: string; shopName?: string }) {
  const message = shopName ? `Hi, I'm interested in products from ${shopName}` : undefined;

  return (
    <button
      onClick={() => window.open(getWhatsAppLink(phone, message), '_blank')}
      className="fixed bottom-6 right-6 z-50 bg-green-600 hover:bg-green-700 text-white rounded-full p-4 shadow-lg transition-transform hover:scale-110"
      aria-label="Contact on WhatsApp"
    >
      <MessageCircle className="h-6 w-6" />
    </button>
  );
}
