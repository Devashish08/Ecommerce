import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Monetary values are stored as integer paise in the backend/database.
export function formatPrice(amountPaise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: amountPaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amountPaise / 100);
}

export function rupeesToPaise(amountRupees: number): number {
  return Math.round(amountRupees * 100);
}

export function paiseToRupees(amountPaise: number): string {
  return (amountPaise / 100).toFixed(2);
}

export function safeImageUrl(value?: string | null, fallback = '/placeholder-product.png'): string {
  const url = (value || '').trim();
  if (!url) return fallback;
  if (url.startsWith('/')) return url.startsWith('//') ? fallback : url;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return fallback;
    if (parsed.pathname.toLowerCase().endsWith('.svg')) return fallback;
    return parsed.toString();
  } catch {
    return fallback;
  }
}

// Format date
export function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

// Format datetime
export function formatDateTime(dateString: string): string {
  return new Date(dateString).toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Get stock status
export function getStockStatus(stock: number, threshold: number = 5): 'in_stock' | 'low_stock' | 'out_of_stock' {
  if (stock <= 0) return 'out_of_stock';
  if (stock <= threshold) return 'low_stock';
  return 'in_stock';
}

// Get stock status label
export function getStockStatusLabel(stock: number, threshold: number = 5): string {
  const status = getStockStatus(stock, threshold);
  switch (status) {
    case 'in_stock': return 'In Stock';
    case 'low_stock': return `Only ${stock} left`;
    case 'out_of_stock': return 'Out of Stock';
  }
}

// Calculate discount percentage
export function getDiscountPercentage(price: number, comparePrice: number | null): number | null {
  if (!comparePrice || comparePrice <= price) return null;
  return Math.round(((comparePrice - price) / comparePrice) * 100);
}

// Generate WhatsApp link
export function getWhatsAppLink(phone: string, message?: string): string {
  const cleanPhone = phone.replace(/\D/g, '');
  const encodedMessage = message ? encodeURIComponent(message) : '';
  return `https://wa.me/${cleanPhone}${encodedMessage ? `?text=${encodedMessage}` : ''}`;
}

// Keep normalization aligned with backend/internal/api/validation.go.
export function normalizeIndianMobile10(phone: string): string {
  // Unicode White_Space matches Go strings.TrimSpace (JS trim differs for BOM/NEL).
  let value = phone.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '').replace(/[ -]/g, '');
  if (value.length === 13 && value.startsWith('+91')) value = value.slice(3);
  else if (value.length === 12 && value.startsWith('91')) value = value.slice(2);
  else if (value.length === 11 && value.startsWith('0')) value = value.slice(1);
  return /^[6-9][0-9]{9}$/.test(value) ? value : '';
}

export function formatIndianPhone(phone: string): string {
  const number = normalizeIndianMobile10(phone);
  return number ? `+91 ${number.slice(0, 5)} ${number.slice(5)}` : '';
}

export function normalizeIndianPincode6(pincode: string): string {
  const value = pincode.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '').replace(/ /g, '');
  return /^[1-9][0-9]{5}$/.test(value) ? value : '';
}

export function isValidIndianPhone(phone: string): boolean {
  return normalizeIndianMobile10(phone) !== '';
}

// Validate Indian pincode
export function isValidPincode(pincode: string): boolean {
  return normalizeIndianPincode6(pincode) !== '';
}

// Truncate text
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength).trim() + '...';
}

// Generate order status steps
export function getOrderStatusSteps(currentStatus: string, deliveryMethod?: 'pickup' | 'delivery') {
  const pickupSteps = [
    { key: 'pending', label: 'Order Placed' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'processing', label: 'Processing' },
    { key: 'ready', label: 'Ready' },
    { key: 'delivered', label: 'Delivered' },
  ];

  const deliverySteps = [
    { key: 'pending', label: 'Order Placed' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'processing', label: 'Processing' },
    { key: 'shipped', label: 'Shipped' },
    { key: 'out_for_delivery', label: 'Out for Delivery' },
    { key: 'delivered', label: 'Delivered' },
  ];

  const steps = deliveryMethod === 'pickup' ? pickupSteps : deliverySteps;
  const currentIndex = steps.findIndex(s => s.key === currentStatus);

  return steps.map((step, index) => ({
    ...step,
    completed: index < currentIndex,
    current: index === currentIndex,
    upcoming: index > currentIndex,
  }));
}

// Slugify text
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}
