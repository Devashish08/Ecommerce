import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from './page';
import { adminApi } from '@/lib/api';
import type { Shop } from '@/types';

vi.mock('@/lib/api', () => ({ adminApi: { getSettings: vi.fn(), updateSettings: vi.fn() } }));
vi.mock('@/components/admin/ImageUpload', () => ({ ImageUpload: () => <div /> }));

const shop: Shop = {
  id: 'shop-1', name: 'Main Shop', slug: 'main', is_active: true,
  settings: { delivery_enabled: false, pickup_enabled: true },
};

async function open(settings: Shop['settings'] = {}) {
  const stored = { ...shop, settings: { ...shop.settings, ...settings } };
  vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true, data: stored, error: null });
  vi.mocked(adminApi.updateSettings).mockResolvedValue({ success: true, data: stored, error: null });
  render(<SettingsPage />);
  await screen.findByLabelText('UPI ID');
}
const save = () => fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[0]);
const sentSettings = () => vi.mocked(adminApi.updateSettings).mock.calls[0][0].settings;

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('pause new orders', () => {
  it('shows the stored state and saves a pause with its message', async () => {
    await open();
    const toggle = screen.getByRole('switch', { name: 'Pause new orders' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('Message for customers'), { target: { value: 'Back on Monday' } });
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ orders_paused: true, orders_paused_message: 'Back on Monday' });
  });

  it('loads a stored pause', async () => {
    await open({ orders_paused: true, orders_paused_message: 'Closed today' });
    expect(screen.getByRole('switch', { name: 'Pause new orders' }).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText('Message for customers') as HTMLTextAreaElement).value).toBe('Closed today');
  });

  it('sends false and null when the pause and its message are cleared', async () => {
    await open({ orders_paused: true, orders_paused_message: 'Closed today' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pause new orders' }));
    fireEvent.change(screen.getByLabelText('Message for customers'), { target: { value: '   ' } });
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ orders_paused: false, orders_paused_message: null });
  });

  it('limits the message to 200 characters', async () => {
    await open();
    expect(screen.getByLabelText('Message for customers').getAttribute('maxlength')).toBe('200');
  });
});

describe('UPI payment', () => {
  it('saves a UPI ID in lower case with the payee name', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('UPI ID'), { target: { value: '  Green.Shop@OkBank ' } });
    fireEvent.change(screen.getByLabelText('Payee name'), { target: { value: ' Green Grocery ' } });
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ upi_id: 'green.shop@okbank', upi_payee_name: 'Green Grocery' });
  });

  it('sends null for an emptied UPI ID and payee name, never an empty string', async () => {
    await open({ upi_id: 'green@okbank', upi_payee_name: 'Green' });
    fireEvent.change(screen.getByLabelText('UPI ID'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Payee name'), { target: { value: '' } });
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ upi_id: null, upi_payee_name: null });
  });

  it('sends false and null for the new keys of a shop that never set them', async () => {
    await open();
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ upi_id: null, upi_payee_name: null, orders_paused: false, orders_paused_message: null });
  });

  it.each(['shop', 'shop@', 'a@bank', 'shop@bank1', 'sh op@bank'])('refuses the UPI ID %j next to the field and sends nothing', async (value) => {
    await open();
    fireEvent.change(screen.getByLabelText('UPI ID'), { target: { value } });
    save();
    await waitFor(() => expect(document.getElementById('upi-id-error')?.textContent)
      .toBe('Enter a UPI ID like name@bank, with small letters, numbers, dots, dashes or underscores.'));
    expect(screen.getByLabelText('UPI ID').getAttribute('aria-invalid')).toBe('true');
    expect(adminApi.updateSettings).not.toHaveBeenCalled();
  });

  it('removes the message when the ID is typed again', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('UPI ID'), { target: { value: 'shop' } });
    save();
    await waitFor(() => expect(document.getElementById('upi-id-error')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('UPI ID'), { target: { value: 'shop@bank' } });
    expect(document.getElementById('upi-id-error')).toBeNull();
  });
});
