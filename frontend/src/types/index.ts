// User & Auth types
export interface User {
  id: string;
  firebase_uid: string;
  phone?: string;
  email?: string;
  name?: string;
  role: 'super_admin' | 'shop_admin' | 'customer';
  preferred_language: string;
  created_at: string;
  updated_at: string;
}

// Admin Shop type (shops a user can manage)
export interface AdminShop {
  id: string;
  name: string;
  slug: string;
}

export interface VerifyTokenResponse {
  user: User;
  admin_shops: AdminShop[];
}

export interface AdminCustomer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  orders_count: number;
  total_spent: number;
  last_order_at: string;
  is_guest: boolean;
}

// Shop types
export interface Shop {
  id: string;
  name: string;
  slug: string;
  city?: string;
  address?: string;
  pincode?: string;
  whatsapp_number?: string;
  settings: ShopSettings;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ShopDirectoryItem {
  id: string;
  name: string;
  slug: string;
  city?: string;
}

export interface ShopSettings {
  pickup_enabled?: boolean;
  delivery_enabled?: boolean;
  serviceable_pincodes?: string[];
  delivery_charge?: number;
  free_delivery_above?: number;
  store_address?: string;
  pickup_hours?: string;
  logo_url?: string;
  banner_url?: string;
  short_description?: string;
  // Public: the storefront shows the pause and tells customers where to pay.
  orders_paused?: boolean;
  orders_paused_message?: string;
  upi_id?: string;
  upi_payee_name?: string;
  // Public: shown on the shop's refund policy page.
  refund_policy_note?: string;
}

// What a settings save sends: a null key is removed, an absent key is kept.
export type ShopSettingsPatch = { [K in keyof ShopSettings]?: ShopSettings[K] | null };
export type ShopSettingsUpdate = Partial<Omit<Shop, 'settings'>> & { settings?: ShopSettingsPatch };

// Category types
export interface Category {
  id: string;
  parent_id?: string;
  name: string;
  slug: string;
  image_url?: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// Product types
export interface Product {
  id: string;
  category_id?: string;
  category?: Pick<Category, 'id' | 'name' | 'slug'>;
  name: string;
  slug: string;
  description?: string;
  price: number; // in paise (integer)
  compare_price?: number;
  images: string[];
  stock: number;
  low_stock_threshold: number;
  sku?: string;
  is_active: boolean;
  hide_when_out_of_stock: boolean;
  attributes: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// Cart types
export interface CartItemProduct {
  id: string;
  name: string;
  slug: string;
  price: number;
  compare_price?: number;
  images: string[];
  stock: number;
}

export interface CartItem {
  id: string;
  product: CartItemProduct;
  quantity: number;
  line_total: number;
}

export interface Cart {
  id?: string;
  items: CartItem[];
  subtotal: number;
  merge_adjusted?: boolean;
}

// Address types
export interface Address {
  id: string;
  name: string;
  phone: string;
  address_line1: string;
  address_line2?: string;
  city: string;
  state?: string;
  pincode: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export type AddressInput = Omit<Address, 'id' | 'created_at' | 'updated_at'>;

// Shipping address for orders (subset of Address)
export interface ShippingAddress {
  name: string;
  phone: string;
  address_line1: string;
  address_line2?: string;
  city: string;
  state?: string;
  pincode: string;
}

// Order types
export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'ready'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'not_collected';

// Who ended a cancelled order. Null for an order that is not cancelled and for
// one cancelled before the server kept the reason.
export type CancelReason = 'customer' | 'shop' | 'expired';

export type PaymentMethod = 'cod' | 'pay_at_store' | 'upi';
export type PaymentStatus = 'pending' | 'paid';
export type DeliveryMethod = 'pickup' | 'delivery';

export interface OrderItem {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  price: number;
  total: number;
}

export interface Order {
  id: string;
  shop_id?: string;
  order_number: string;
  status: OrderStatus;
  cancel_reason?: CancelReason | null;
  subtotal: number;
  discount: number;
  delivery_charge: number;
  total: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  delivery_method: DeliveryMethod;
  shipping_address?: ShippingAddress;
  notes?: string;
  guest_name?: string;
  guest_phone?: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  item_count?: number;
  guest_access_token?: string; // only returned on create
  items?: OrderItem[];
  shop?: { slug: string; name: string };
  created_at: string;
}

// Wishlist types
export interface WishlistItemProduct {
  id: string;
  shop: { slug: string; name: string };
  name: string;
  slug: string;
  price: number;
  compare_price?: number;
  images: string[];
  stock: number;
  is_active: boolean;
  hide_when_out_of_stock: boolean;
}

export interface WishlistItem {
  product: WishlistItemProduct;
  created_at: string;
}

// Inquiry types
export interface Inquiry {
  id: string;
  shop_id: string;
  product_id?: string;
  name: string;
  phone: string;
  email?: string;
  message: string;
  status: 'new' | 'contacted' | 'closed';
  created_at: string;
}

// Dashboard types (Admin)
export interface OperationalMetrics {
  started_at_utc: string;
  total_requests: number;
  error_requests: number;
  server_error_requests: number;
  error_rate_percent: number;
  availability_percent: number;
  order_creation_successes: number;
  order_creation_failures: number;
  checkout_validation_errors: number;
  admin_order_update_failures: number;
  upload_failures: number;
  frontend_error_reports: number;
}

export interface DashboardStats {
  orders_today: number;
  revenue_today: number;
  pending_orders: number;
  low_stock_count: number;
  orders_this_week: number;
  orders_this_month: number;
  revenue_this_week: number;
  revenue_this_month: number;
  total_products: number;
  total_customers: number;
  recent_orders: Order[];
  low_stock_products: Product[];
  shop_id: string;
  generated_at_utc: string;
  operational?: OperationalMetrics;
}

// API Response types
export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: ApiError | null;
}

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, string>;
  // Set only for an HTTP 5xx answer, where the server may or may not have applied the request.
  status?: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: Pagination;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

// Form/Input types
export interface CreateOrderInput {
  delivery_method: DeliveryMethod;
  payment_method: PaymentMethod;
  shipping_address?: ShippingAddress;
  notes?: string;
  guest_name?: string;
  guest_phone?: string;
  contact_name?: string;
  contact_phone?: string;
  expected_cart?: {
    items: { product_id: string; quantity: number; unit_price: number }[];
    total: number;
  };
}

// A quick stock change sends exactly one of these: a new value, or an amount to add.
export type ProductStockChange = { stock: number } | { delta: number };

export interface ProductStockResult {
  id: string;
  stock: number;
}

export interface CreateProductInput {
  name: string;
  slug?: string;
  description?: string;
  category_id?: string;
  price: number;
  compare_price?: number;
  images: string[];
  stock: number;
  low_stock_threshold?: number;
  sku?: string;
  is_active?: boolean;
  hide_when_out_of_stock?: boolean;
  attributes?: Record<string, unknown>;
}

export interface UpdateProductInput extends Partial<CreateProductInput> {
  expected_stock?: number;
}

export interface CreateCategoryInput {
  name: string;
  slug?: string;
  parent_id?: string;
  image_url?: string;
  sort_order?: number;
  is_active?: boolean;
}

export type UpdateCategoryInput = Partial<CreateCategoryInput>;
