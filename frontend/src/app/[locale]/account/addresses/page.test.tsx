import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AddressesPage from './page';
import { userApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import type { Address, User } from '@/types';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

vi.mock('@/lib/api', () => ({
  userApi: {
    getAddresses: vi.fn(),
    addAddress: vi.fn(),
    updateAddress: vi.fn(),
    deleteAddress: vi.fn(),
  },
}));

const user: User = {
  id: '10000000-0000-0000-0000-000000000001',
  firebase_uid: 'firebase-user-1',
  email: 'customer@example.com',
  name: 'Customer',
  role: 'customer',
  preferred_language: 'en',
  created_at: '2026-05-31T00:00:00Z',
  updated_at: '2026-05-31T00:00:00Z',
};

const address: Address = {
  id: '20000000-0000-0000-0000-000000000001',
  name: 'Customer',
  phone: '9876543210',
  address_line1: 'Warehouse Road',
  city: 'Bangalore',
  state: 'KA',
  pincode: '560001',
  is_default: true,
  created_at: '2026-05-31T00:00:00Z',
  updated_at: '2026-05-31T00:00:00Z',
};

describe('account addresses', () => {
  afterEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: true,
      error: null,
    });
  });

  it('retries failed address loads without reloading the browser', async () => {
    useAuthStore.setState({
      user,
      firebaseUser: { uid: user.firebase_uid } as never,
      adminShops: [],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });

    vi.mocked(userApi.getAddresses)
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'DB_ERROR', message: 'Failed to load addresses' },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [address],
        error: null,
      });

    render(<AddressesPage />);

    expect(await screen.findByRole('heading', { name: 'Failed to load addresses' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByText(/Warehouse Road/)).toBeTruthy();
    expect(userApi.getAddresses).toHaveBeenCalledTimes(2);
  });
});
