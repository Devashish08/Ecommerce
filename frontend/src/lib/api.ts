import { getIdToken } from './firebase';
import { ownerShopView } from './ownerShopView';
import type {
  ApiResponse, Shop, ShopDirectoryItem, Category, Product, Cart, Order, User, Address, AddressInput, AdminCustomer,
  WishlistItem, Inquiry, PaginatedResponse, CreateOrderInput,
  CreateProductInput, UpdateProductInput, ProductStockChange, ProductStockResult, CreateCategoryInput,
  UpdateCategoryInput, OrderStatus, DashboardStats, VerifyTokenResponse,
  ShopSettingsUpdate,
} from '@/types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';

// Session ID storage key for guest carts
const SESSION_ID_KEY = 'guest_session_id';
const GUEST_ORDER_TOKENS_KEY = 'guest_order_tokens';
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/**
 * Generate a UUID v4
 */
function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isUUID(value: string): boolean {
  return UUID_RE.test(value);
}

function isGuestOrderAccessRequest(endpoint: string, method: HttpMethod): boolean {
  const orderPath = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
  return (
    (method === 'GET' && new RegExp(`^/orders/${orderPath}$`, 'i').test(endpoint)) ||
    (method === 'POST' && new RegExp(`^/orders/${orderPath}/cancel$`, 'i').test(endpoint))
  );
}

// The platform owner works in the admin area of the shop that this header
// names. The API ignores the header for every other account.
function ownerShopHeader(endpoint: string): Record<string, string> {
  const shop = endpoint.startsWith('/admin/') ? ownerShopView() : null;
  return shop ? { 'X-Admin-Shop-Id': shop.id } : {};
}

/**
 * Get or create session ID for guest cart
 */
export function getSessionId(): string {
  if (typeof window === 'undefined') {
    return generateUUID();
  }

  let sessionId = localStorage.getItem(SESSION_ID_KEY);
  if (!sessionId) {
    sessionId = generateUUID();
    localStorage.setItem(SESSION_ID_KEY, sessionId);
  }
  return sessionId;
}

/**
 * Store guest order token after order creation
 */
export function setGuestOrderToken(orderId: string, token: string): void {
  if (typeof window === 'undefined') return;
  if (!isUUID(orderId) || !token.trim()) return;

  const tokens = getGuestOrderTokens();
  tokens[orderId] = token.trim();
  localStorage.setItem(GUEST_ORDER_TOKENS_KEY, JSON.stringify(tokens));
}

/**
 * Get guest order token for a specific order
 */
export function getGuestOrderToken(orderId: string): string | null {
  if (typeof window === 'undefined') return null;
  if (!isUUID(orderId)) return null;

  const tokens = getGuestOrderTokens();
  return tokens[orderId] || null;
}

/**
 * Get all guest order tokens from localStorage
 */
function getGuestOrderTokens(): Record<string, string> {
  if (typeof window === 'undefined') return {};

  try {
    const stored = localStorage.getItem(GUEST_ORDER_TOKENS_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

/**
 * Clear session ID (e.g., after user logs in and cart is migrated)
 */
export function clearSessionId(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_ID_KEY);
}

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  headers?: Record<string, string>;
  requiresAuth?: boolean;
  useOptionalAuth?: boolean;
  sessionId?: string;
  guestOrderToken?: string;
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(
    endpoint: string,
    options: RequestOptions = {}
  ): Promise<ApiResponse<T>> {
    const {
      method = 'GET',
      body,
      headers = {},
      requiresAuth = false,
      useOptionalAuth = false,
      sessionId,
      guestOrderToken,
    } = options;

    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...ownerShopHeader(endpoint),
      ...headers,
    };

    // Add auth token if required or using optional auth
    if (requiresAuth || useOptionalAuth) {
      const token = await getIdToken();
      if (token) {
        requestHeaders['Authorization'] = `Bearer ${token}`;
      } else if (requiresAuth) {
        // Auth is required but no token available
        return {
          success: false,
          data: null,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
          },
        };
      }
    }

    // The explicit merge endpoint needs the guest identity alongside authentication.
    if (sessionId) {
      requestHeaders['X-Session-Id'] = sessionId;
    }

    // Add guest order token for guest order operations
    if (guestOrderToken && isGuestOrderAccessRequest(endpoint, method)) {
      requestHeaders['X-Guest-Order-Token'] = guestOrderToken;
    }

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method,
        headers: requestHeaders,
        body: body ? JSON.stringify(body) : undefined,
      });

      const data = await response.json();

      if (!response.ok) {
        const error = data.error || {
          code: 'REQUEST_FAILED',
          message: `Request failed with status ${response.status}`,
        };
        return {
          success: false,
          data: null,
          // A 5xx answer does not say whether the server applied the request, so
          // callers that retry safely need the status. Other answers keep their shape.
          error: response.status >= 500 ? { ...error, status: response.status } : error,
        };
      }

      // Handle backend response format: { success: true/false, data: ..., error: ... }
      if (typeof data.success === 'boolean') {
        return {
          success: data.success,
          data: data.data,
          error: data.error || null,
        };
      }

      // Fallback for direct data responses
      return {
        success: true,
        data: data,
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: {
          code: 'NETWORK_ERROR',
          message: error instanceof Error ? error.message : 'Network error occurred',
        },
      };
    }
  }

  // Request with guest support (for cart and order endpoints)
  async requestWithGuestSupport<T>(
    endpoint: string,
    options: Omit<RequestOptions, 'useOptionalAuth' | 'sessionId'> & {
      includeSessionId?: boolean;
      guestOrderToken?: string;
    } = {}
  ): Promise<ApiResponse<T>> {
    const { includeSessionId = false, guestOrderToken, ...rest } = options;

    return this.request<T>(endpoint, {
      ...rest,
      useOptionalAuth: true,
      sessionId: includeSessionId ? getSessionId() : undefined,
      guestOrderToken,
    });
  }

  // GET request
  async get<T>(endpoint: string, requiresAuth = false): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'GET', requiresAuth });
  }

  // POST request
  async post<T>(endpoint: string, body: unknown, requiresAuth = false): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'POST', body, requiresAuth });
  }

  // PUT request
  async put<T>(endpoint: string, body: unknown, requiresAuth = false): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'PUT', body, requiresAuth });
  }

  // DELETE request
  async delete<T>(endpoint: string, requiresAuth = false): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'DELETE', requiresAuth });
  }

  // PATCH request
  async patch<T>(endpoint: string, body: unknown, requiresAuth = false): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'PATCH', body, requiresAuth });
  }

  // Upload file (multipart/form-data)
  async uploadFile<T>(endpoint: string, file: File, fieldName = 'image'): Promise<ApiResponse<T>> {
    const token = await getIdToken();
    const formData = new FormData();
    formData.append(fieldName, file);

    try {
      const headers: Record<string, string> = ownerShopHeader(endpoint);
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers,
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        return {
          success: false,
          data: null,
          error: data.error || {
            code: 'UPLOAD_FAILED',
            message: `Upload failed with status ${response.status}`,
          },
        };
      }

      // Handle backend response format
      if (typeof data.success === 'boolean') {
        return {
          success: data.success,
          data: data.data,
          error: data.error || null,
        };
      }

      return {
        success: true,
        data: data,
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: {
          code: 'NETWORK_ERROR',
          message: error instanceof Error ? error.message : 'Network error occurred',
        },
      };
    }
  }
}

export const api = new ApiClient(API_BASE_URL);

type ProductListResponse = {
  products: Product[];
  pagination: PaginatedResponse<Product>['pagination'];
};

type OrderListResponse = {
  orders: Order[];
  pagination: PaginatedResponse<Order>['pagination'];
};

type CustomerListResponse = {
  customers: AdminCustomer[];
  pagination: PaginatedResponse<AdminCustomer>['pagination'];
};

type CategoryProductsResponse = {
  category: Category;
  products: Product[];
};

// Shop API endpoints
export const shopApi = {
  listShops: async (): Promise<ApiResponse<ShopDirectoryItem[]>> => {
    const response = await api.get<{ shops: ShopDirectoryItem[] }>('/shops');
    if (response.success && response.data) {
      return { success: true, data: response.data.shops, error: null };
    }
    return { success: false, data: null, error: response.error };
  },

  getShop: (slug: string) => api.get<Shop>(`/shops/${slug}`),

  getCategories: async (shopSlug: string): Promise<ApiResponse<Category[]>> => {
    const response = await api.get<{ categories: Category[] }>(`/shops/${shopSlug}/categories`);
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.categories,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  getCategory: async (shopSlug: string, categorySlug: string): Promise<ApiResponse<Category>> => {
    const response = await api.get<CategoryProductsResponse>(`/shops/${shopSlug}/categories/${categorySlug}`);
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.category,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  getProducts: async (
    shopSlug: string,
    params?: URLSearchParams
  ): Promise<ApiResponse<PaginatedResponse<Product>>> => {
    const response = await api.get<ProductListResponse>(
      `/shops/${shopSlug}/products${params ? `?${params}` : ''}`
    );
    if (response.success && response.data) {
      return {
        success: true,
        data: {
          items: response.data.products,
          pagination: response.data.pagination,
        },
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  getProduct: (shopSlug: string, productSlug: string) =>
    api.get<Product>(`/shops/${shopSlug}/products/${productSlug}`),

  searchProducts: async (shopSlug: string, query: string): Promise<ApiResponse<Product[]>> => {
    const response = await api.get<ProductListResponse>(
      `/shops/${shopSlug}/products/search?q=${encodeURIComponent(query)}`
    );
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.products,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },
};

// Cart API endpoints - uses OptionalAuth with session ID for guests
export const cartApi = {
  mergeCart: (shopSlug: string) =>
    api.requestWithGuestSupport<Cart>(`/shops/${shopSlug}/cart/merge`, {
      method: 'POST', requiresAuth: true, includeSessionId: true,
    }),
  getCart: (shopSlug: string) =>
    api.requestWithGuestSupport<Cart>(`/shops/${shopSlug}/cart`, {
      method: 'GET',
      includeSessionId: true,
    }),
  addToCart: (shopSlug: string, productId: string, quantity: number, attributes?: Record<string, string>) =>
    api.requestWithGuestSupport<Cart>(`/shops/${shopSlug}/cart`, {
      method: 'POST',
      body: { product_id: productId, quantity, attributes },
      includeSessionId: true,
    }),
  updateCartItem: (shopSlug: string, itemId: string, quantity: number) =>
    api.requestWithGuestSupport<Cart>(`/shops/${shopSlug}/cart/${itemId}`, {
      method: 'PUT',
      body: { quantity },
      includeSessionId: true,
    }),
  removeFromCart: (shopSlug: string, itemId: string) =>
    api.requestWithGuestSupport<Cart>(`/shops/${shopSlug}/cart/${itemId}`, {
      method: 'DELETE',
      includeSessionId: true,
    }),
  clearCart: (shopSlug: string) =>
    api.requestWithGuestSupport<Cart>(`/shops/${shopSlug}/cart`, {
      method: 'DELETE',
      includeSessionId: true,
    }),
};

// Order response type that includes guest access token
interface OrderWithToken extends Order {
  guest_access_token?: string;
}

// Order API endpoints - uses OptionalAuth with guest order token support
export const orderApi = {
  createOrder: async (shopSlug: string, data: CreateOrderInput, idempotencyKey: string): Promise<ApiResponse<Order>> => {
    const response = await api.requestWithGuestSupport<OrderWithToken>(`/shops/${shopSlug}/orders`, {
      method: 'POST',
      body: data,
      headers: { 'Idempotency-Key': idempotencyKey },
      includeSessionId: true,
    });

    // Store guest order token if present
    if (response.success && response.data?.guest_access_token && response.data?.id) {
      setGuestOrderToken(response.data.id, response.data.guest_access_token);
    }

    return response;
  },

  getOrders: async (): Promise<ApiResponse<Order[]>> => {
    const response = await api.get<{ orders: Order[] }>('/orders', true);
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.orders,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  getOrder: async (orderId: string): Promise<ApiResponse<Order>> => {
    const guestToken = getGuestOrderToken(orderId);
    return api.requestWithGuestSupport<Order>(`/orders/${orderId}`, {
      method: 'GET',
      guestOrderToken: guestToken || undefined,
    });
  },

  cancelOrder: async (orderId: string): Promise<ApiResponse<Order>> => {
    const guestToken = getGuestOrderToken(orderId);
    return api.requestWithGuestSupport<Order>(`/orders/${orderId}/cancel`, {
      method: 'POST',
      body: {},
      guestOrderToken: guestToken || undefined,
    });
  },
};

// User API endpoints
export const userApi = {
  verifyToken: () => api.post<VerifyTokenResponse>('/auth/verify-token', {}, true),
  getProfile: async (): Promise<ApiResponse<User>> => {
    const response = await api.get<{ user: User }>('/users/me', true);
    return { ...response, data: response.data?.user ?? null };
  },
  updateProfile: async (data: Partial<Pick<User, 'name' | 'email' | 'preferred_language'>>): Promise<ApiResponse<User>> => {
    const response = await api.put<{ user: User }>('/users/me', data, true);
    return { ...response, data: response.data?.user ?? null };
  },

  getAddresses: async (): Promise<ApiResponse<Address[]>> => {
    const response = await api.get<{ addresses: Address[] }>('/users/me/addresses', true);
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.addresses,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  addAddress: (data: AddressInput) =>
    api.post<Pick<Address, 'id'>>('/users/me/addresses', data, true),
  updateAddress: async (id: string, data: AddressInput): Promise<ApiResponse<Address>> => {
    const response = await api.put<{ address: Address }>(`/users/me/addresses/${id}`, data, true);
    return { ...response, data: response.data?.address ?? null };
  },
  deleteAddress: (id: string) => api.delete<void>(`/users/me/addresses/${id}`, true),
};

// Wishlist API endpoints
export const wishlistApi = {
  getWishlist: async (): Promise<ApiResponse<WishlistItem[]>> => {
    const response = await api.get<{ items: WishlistItem[] }>('/users/me/wishlist', true);
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.items,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  addToWishlist: (productId: string) =>
    api.post<WishlistItem>('/users/me/wishlist', { product_id: productId }, true),
  removeFromWishlist: (productId: string) =>
    api.delete<void>(`/users/me/wishlist/${productId}`, true),
};

// Inquiry API endpoints
export const inquiryApi = {
  submitInquiry: (shopSlug: string, data: Omit<Inquiry, 'id' | 'shop_id' | 'status' | 'created_at'>) =>
    api.post<Inquiry>(`/shops/${shopSlug}/inquiries`, data),
};

// Image upload response type
interface ImageUploadResponse {
  url: string;
  public_id: string;
}

// Admin API endpoints
export const adminApi = {
  getDashboard: () => api.get<DashboardStats>('/admin/dashboard', true),

  getProducts: async (params?: URLSearchParams): Promise<ApiResponse<PaginatedResponse<Product>>> => {
    const response = await api.get<ProductListResponse>(
      `/admin/products${params ? `?${params}` : ''}`,
      true
    );
    if (response.success && response.data) {
      return {
        success: true,
        data: {
          items: response.data.products,
          pagination: response.data.pagination,
        },
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  getProduct: (id: string) => api.get<Product>(`/admin/products/${id}`, true),
  createProduct: (data: CreateProductInput) => api.post<Product>('/admin/products', data, true),
  updateProduct: (id: string, data: UpdateProductInput) =>
    api.put<Product>(`/admin/products/${id}`, data, true),
  deleteProduct: (id: string) => api.delete<void>(`/admin/products/${id}`, true),
  changeProductStock: (id: string, change: ProductStockChange) =>
    api.patch<ProductStockResult>(`/admin/products/${id}/stock`, change, true),

  // Categories - returns { categories: [...] }
  getCategories: async (): Promise<ApiResponse<Category[]>> => {
    const response = await api.get<{ categories: Category[] }>('/admin/categories', true);
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.categories,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  createCategory: (data: CreateCategoryInput) => api.post<Category>('/admin/categories', data, true),
  updateCategory: (id: string, data: UpdateCategoryInput) =>
    api.put<Category>(`/admin/categories/${id}`, data, true),
  deleteCategory: (id: string) => api.delete<void>(`/admin/categories/${id}`, true),

  getOrders: async (params?: URLSearchParams): Promise<ApiResponse<PaginatedResponse<Order>>> => {
    const response = await api.get<OrderListResponse>(
      `/admin/orders${params ? `?${params}` : ''}`,
      true
    );
    if (response.success && response.data) {
      return {
        success: true,
        data: {
          items: response.data.orders,
          pagination: response.data.pagination,
        },
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  getOrder: (id: string) => api.get<Order>(`/admin/orders/${id}`, true),
  updateOrderStatus: (id: string, status: OrderStatus) =>
    api.put<Order>(`/admin/orders/${id}/status`, { status }, true),
  markOrderPaid: (id: string) => api.put<Order>(`/admin/orders/${id}/payment`, {}, true),

  // Customers
  getCustomers: async (params?: URLSearchParams): Promise<ApiResponse<PaginatedResponse<AdminCustomer>>> => {
    const response = await api.get<CustomerListResponse>(
      `/admin/customers${params ? `?${params}` : ''}`,
      true
    );
    if (response.success && response.data) {
      return {
        success: true,
        data: {
          items: response.data.customers,
          pagination: response.data.pagination,
        },
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  // Inquiries - returns { inquiries: [...] }
  getInquiries: async (): Promise<ApiResponse<Inquiry[]>> => {
    const response = await api.get<{ inquiries: Inquiry[] }>('/admin/inquiries', true);
    if (response.success && response.data) {
      return {
        success: true,
        data: response.data.inquiries,
        error: null,
      };
    }
    return {
      success: false,
      data: null,
      error: response.error,
    };
  },

  updateInquiryStatus: (id: string, status: Inquiry['status']) =>
    api.put<Inquiry>(`/admin/inquiries/${id}/status`, { status }, true),

  // Settings
  getSettings: () => api.get<Shop>('/admin/settings', true),
  updateSettings: (data: ShopSettingsUpdate) => api.put<Shop>('/admin/settings', data, true),

  // Image upload - now uses proper auth and error handling
  uploadImage: (file: File) => api.uploadFile<ImageUploadResponse>('/admin/upload-image', file),
};
