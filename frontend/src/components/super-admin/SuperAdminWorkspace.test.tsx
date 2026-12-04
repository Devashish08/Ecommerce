import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SuperAdminWorkspace } from './SuperAdminWorkspace';
import { closeOwnerShopView, ownerShopView } from '@/lib/ownerShopView';
import { superAdminApi } from '@/lib/superAdminApi';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

vi.mock('@/lib/superAdminApi', () => ({
  superAdminApi: {
    getShops: vi.fn(), getUsers: vi.fn(), createShop: vi.fn(), updateShop: vi.fn(), updateShopUser: vi.fn(),
  },
}));

const shop = {
  id: 'shop-1', name: 'Main Shop', slug: 'main', city: 'Pune', address: 'Market Road', pincode: '411001',
  whatsapp_number: '9876543210', settings: { pickup_enabled: true, delivery_enabled: false, pickup_hours: '9-5' },
  is_active: true, created_at: '', updated_at: '',
};
const customer = { id: 'user-1', firebase_uid: 'firebase-1', name: 'Customer Name', email: 'customer@example.com', role: 'customer' as const, preferred_language: 'en', created_at: '', updated_at: '' };
const duplicateCustomer = { ...customer, id: 'user-3', firebase_uid: 'firebase-3' };
const platformOwner = { id: 'user-2', firebase_uid: 'firebase-2', name: 'Platform Owner', email: 'owner@example.com', role: 'super_admin' as const, preferred_language: 'en', created_at: '', updated_at: '' };

beforeEach(() => {
  vi.mocked(superAdminApi.getShops).mockResolvedValue({ success: true, data: [shop], error: null });
  vi.mocked(superAdminApi.getUsers).mockResolvedValue({ success: true, data: [customer, duplicateCustomer, platformOwner], error: null });
  vi.mocked(superAdminApi.updateShop).mockResolvedValue({ success: true, data: { id: shop.id }, error: null });
  vi.mocked(superAdminApi.updateShopUser).mockResolvedValue({ success: true, data: { ok: true }, error: null });
});

afterEach(() => {
  vi.clearAllMocks();
  closeOwnerShopView();
});

describe('super admin workspace', () => {
  it('omits loaded settings when editing a shop so the server preserves them', async () => {
    render(<SuperAdminWorkspace />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(superAdminApi.updateShop).toHaveBeenCalledWith(shop.id, expect.not.objectContaining({ settings: expect.anything() })));
  });

  it('leaves new-shop settings to the server defaults', async () => {
    vi.mocked(superAdminApi.createShop).mockResolvedValue({ success: true, data: { id: 'shop-2' }, error: null });
    render(<SuperAdminWorkspace />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create shop' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Second Shop' } });
    fireEvent.change(screen.getByLabelText('URL slug'), { target: { value: 'second-shop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create shop' }));

    await waitFor(() => expect(superAdminApi.createShop).toHaveBeenCalledWith(expect.not.objectContaining({ settings: expect.anything() })));
  });

  it('keeps assignment failure feedback in the confirmation dialog', async () => {
    vi.mocked(superAdminApi.updateShopUser).mockResolvedValue({ success: false, data: null, error: { code: 'SHOP_ADMIN_ALREADY_ASSIGNED', message: 'Already assigned elsewhere' } });
    render(<SuperAdminWorkspace />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Select Customer Name, Firebase UID firebase-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign as shop admin' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm assignment' }));

    expect(await within(dialog).findByText('Already assigned elsewhere')).toBeTruthy();
  });

  it('opens the admin area of a shop for the platform owner', async () => {
    render(<SuperAdminWorkspace />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open admin area of Main Shop' }));

    expect(ownerShopView()).toEqual({ id: shop.id, name: shop.name, slug: shop.slug });
    expect(push).toHaveBeenCalledWith('/admin');
  });

  it('does not open the admin area of an inactive shop, which the server refuses', async () => {
    vi.mocked(superAdminApi.getShops).mockResolvedValue({ success: true, data: [{ ...shop, is_active: false }], error: null });
    render(<SuperAdminWorkspace />);
    const open = await screen.findByRole('button', { name: 'Open admin area of Main Shop' });

    expect(open.hasAttribute('disabled')).toBe(true);
    fireEvent.click(open);
    expect(ownerShopView()).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it('does not offer shop assignment for a super admin', async () => {
    render(<SuperAdminWorkspace />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Select Platform Owner, Firebase UID firebase-2' }));

    expect(screen.getByRole('button', { name: 'Assign as shop admin' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Super admins use the platform workspace and cannot be assigned to a shop.')).toBeTruthy();
  });

  it('sends the explicitly selected duplicate account ID after confirmation', async () => {
    render(<SuperAdminWorkspace />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Select Customer Name, Firebase UID firebase-3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign as shop admin' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText((_, element) => element?.textContent === 'Firebase UID: firebase-3')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm assignment' }));

    await waitFor(() => expect(superAdminApi.updateShopUser).toHaveBeenCalledWith(shop.id, duplicateCustomer.id, 'assign'));
  });
});
