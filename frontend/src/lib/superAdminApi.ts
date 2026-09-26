import { api } from './api';
import type { ApiResponse } from '@/types';

export interface SuperAdminShop {
  id: string;
  name: string;
  slug: string;
  city?: string;
  address?: string;
  pincode?: string;
  whatsapp_number?: string;
  settings: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SuperAdminUser {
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

export interface SuperAdminShopInput {
  name: string;
  slug: string;
  city: string;
  address: string;
  pincode: string;
  whatsapp_number: string;
  settings?: Record<string, unknown>;
  is_active?: boolean;
}

export const superAdminApi = {
  async getShops(): Promise<ApiResponse<SuperAdminShop[]>> {
    const response = await api.get<{ shops: SuperAdminShop[] }>('/super-admin/shops', true);
    return { ...response, data: response.data?.shops ?? null };
  },

  createShop: (shop: SuperAdminShopInput) =>
    api.post<{ id: string }>('/super-admin/shops', shop, true),

  updateShop: (id: string, shop: SuperAdminShopInput) =>
    api.put<{ id: string }>(`/super-admin/shops/${id}`, shop, true),

  async getUsers(): Promise<ApiResponse<SuperAdminUser[]>> {
    const response = await api.get<{ users: SuperAdminUser[] }>('/super-admin/users', true);
    return { ...response, data: response.data?.users ?? null };
  },

  updateShopUser: (shopId: string, userId: string, action: 'assign' | 'remove') =>
    api.put<{ ok: boolean }>('/super-admin/shop-users', {
      shop_id: shopId,
      user_id: userId,
      action,
    }, true),
};
