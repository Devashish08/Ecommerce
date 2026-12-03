import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from './page';
import { adminApi } from '@/lib/api';
import type { Shop } from '@/types';

vi.mock('@/lib/api', () => ({
  adminApi: {
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
  },
}));

vi.mock('@/components/admin/ImageUpload', () => ({
  ImageUpload: () => <div />,
}));

const shop: Shop = {
  id: 'shop-1',
  name: 'Main Shop',
  slug: 'main',
  settings: { delivery_enabled: true, pickup_enabled: false },
  is_active: true,
};

describe('admin settings', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('requires a delivery area before enabling home delivery', async () => {
    vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true, data: shop, error: null });
    render(<SettingsPage />);
    await screen.findByPlaceholderText('Enter 6-digit pincode');
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[0]);
    await waitFor(() => expect(document.getElementById('serviceable-pincode-error')?.textContent)
      .toContain('Add at least one serviceable pincode'));
    expect(adminApi.updateSettings).not.toHaveBeenCalled();
    expect(screen.queryByText('Leave empty to deliver everywhere')).toBeNull();
  });

  it('includes a valid pincode still typed in the field when saving', async () => {
    vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true, data: shop, error: null });
    vi.mocked(adminApi.updateSettings).mockResolvedValue({ success: true, data: shop, error: null });

    render(<SettingsPage />);

    const pendingPincode = await screen.findByPlaceholderText('Enter 6-digit pincode');
    fireEvent.change(pendingPincode, { target: { value: '110017' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[0]);

    expect((await screen.findByRole('status')).textContent).toContain('Settings saved successfully');
    expect(adminApi.updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      settings: expect.objectContaining({ serviceable_pincodes: ['110017'] }),
    }));
  });

  it('sends null for an emptied field, because a save changes only the keys it sends', async () => {
    const stored = { ...shop, settings: { ...shop.settings, serviceable_pincodes: ['110017'], pickup_hours: '10 AM - 8 PM' } };
    vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true, data: stored, error: null });
    vi.mocked(adminApi.updateSettings).mockResolvedValue({ success: true, data: stored, error: null });

    render(<SettingsPage />);

    await screen.findByPlaceholderText('Enter 6-digit pincode');
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[0]);

    await screen.findByRole('status');
    const sent = vi.mocked(adminApi.updateSettings).mock.calls[0][0].settings;
    expect(sent).toMatchObject({ serviceable_pincodes: ['110017'], store_address: null, logo_url: null, delivery_charge: null });
  });

  it('blocks an invalid pending pincode beside the input instead of silently saving', async () => {
    vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true, data: shop, error: null });

    render(<SettingsPage />);

    const pendingPincode = await screen.findByPlaceholderText('Enter 6-digit pincode');
    fireEvent.change(pendingPincode, { target: { value: '1100' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[0]);

    await waitFor(() => {
      expect(document.getElementById('serviceable-pincode-error')?.textContent).toContain('Please enter a valid 6-digit pincode');
    });
    expect(adminApi.updateSettings).not.toHaveBeenCalled();
  });

  it('shows a successful save message beside the mobile save action', async () => {
    vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true,
      data: { ...shop, settings: { ...shop.settings, serviceable_pincodes: ['110017'] } }, error: null });
    vi.mocked(adminApi.updateSettings).mockResolvedValue({ success: true, data: shop, error: null });

    render(<SettingsPage />);

    await screen.findByPlaceholderText('Enter 6-digit pincode');
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[1]);

    expect((await screen.findByRole('status')).textContent).toContain('Settings saved successfully');
  });

  it('shows a failed save message beside the mobile save action', async () => {
    vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true,
      data: { ...shop, settings: { ...shop.settings, serviceable_pincodes: ['110017'] } }, error: null });
    vi.mocked(adminApi.updateSettings).mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'DB_ERROR', message: 'Could not save settings' },
    });

    render(<SettingsPage />);

    await screen.findByPlaceholderText('Enter 6-digit pincode');
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[1]);

    expect((await screen.findByRole('alert')).textContent).toContain('Could not save settings');
  });
});
