import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from './page';
import { adminApi } from '@/lib/api';
import type { Shop } from '@/types';

vi.mock('@/lib/api', () => ({ adminApi: { getSettings: vi.fn(), updateSettings: vi.fn() } }));
vi.mock('@/components/admin/ImageUpload', () => ({ ImageUpload: () => <div /> }));

type StoredSettings = NonNullable<Shop['settings']>;

async function open(settings: StoredSettings = {}) {
  const stored: Shop = {
    id: 'shop-1', name: 'Main Shop', slug: 'main', is_active: true,
    settings: { delivery_enabled: false, pickup_enabled: true, ...settings },
  };
  vi.mocked(adminApi.getSettings).mockResolvedValue({ success: true, data: stored, error: null });
  vi.mocked(adminApi.updateSettings).mockResolvedValue({ success: true, data: stored, error: null });
  render(<SettingsPage />);
  await screen.findByLabelText('Refund note');
}
const save = () => fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' })[0]);
const sentSettings = () => vi.mocked(adminApi.updateSettings).mock.calls[0][0].settings;

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('refund note', () => {
  it('shows the saved note with its character counter', async () => {
    await open({ refund_policy_note: 'Return within 7 days' });
    expect((screen.getByLabelText('Refund note') as HTMLTextAreaElement).value).toBe('Return within 7 days');
    expect(screen.getByText('20/1000')).toBeTruthy();
  });

  it('sends a changed note', async () => {
    await open({ refund_policy_note: 'Return within 7 days' });
    fireEvent.change(screen.getByLabelText('Refund note'), { target: { value: 'No returns on fresh items.\nRefund in 3 days.' } });
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ refund_policy_note: 'No returns on fresh items.\nRefund in 3 days.' });
  });

  it('sends null for an emptied note and for a note of spaces only', async () => {
    await open({ refund_policy_note: 'Return within 7 days' });
    fireEvent.change(screen.getByLabelText('Refund note'), { target: { value: '   ' } });
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ refund_policy_note: null });
  });

  it('sends null for a shop that never wrote a note', async () => {
    await open();
    save();
    await screen.findByRole('status');
    expect(sentSettings()).toMatchObject({ refund_policy_note: null });
  });

  it('limits the note to 1000 characters', async () => {
    await open();
    expect(screen.getByLabelText('Refund note').getAttribute('maxlength')).toBe('1000');
  });
});
