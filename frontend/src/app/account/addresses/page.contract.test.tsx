import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AddressesPage from './page';
import { useAuthStore } from '@/store';
import type { Address } from '@/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/firebase', () => ({ getIdToken: vi.fn().mockResolvedValue('test-token'),
  onAuthChange: vi.fn(), logOut: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const saved: Address = { id: '20000000-0000-0000-0000-000000000001', name: 'Customer',
  phone: '9876543210', address_line1: 'Market Road', address_line2: 'Near the park',
  city: 'Test City', state: 'Delhi', pincode: '110017', is_default: true,
  created_at: '2026-09-26 10:00:00+00', updated_at: '2026-09-26 10:00:00+00' };
const second = { ...saved, id: '20000000-0000-0000-0000-000000000002', name: 'Second', is_default: false };
const response = (data: unknown) => ({ ok: true, status: 200,
  json: async () => ({ success: true, data, error: null }) });

beforeEach(() => useAuthStore.setState({ isAuthenticated: true, isLoading: false }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  useAuthStore.setState({ isAuthenticated: false, isLoading: true });
});

async function openMenu(index = 0) {
  fireEvent.keyDown(screen.getAllByRole('button', { name: 'Open menu' })[index], { key: 'Enter' });
  await screen.findByRole('menuitem', { name: 'Edit' });
}

function fillAddress(dialog: HTMLElement) {
  const fields = [['Name *', ' Customer '], ['Phone Number *', '+91 98765 43210'],
    ['Address Line 1 *', 'Market Road'], ['Address Line 2', 'Near the park'],
    ['City *', 'Test City'], ['State *', 'Delhi'], ['Pincode *', '110 017']];
  for (const [label, value] of fields) fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
}

describe('address mutations through the real API client', () => {
  it('reloads a created address from the backend instead of rendering the ID as a card', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ addresses: [] }))
      .mockResolvedValueOnce(response({ id: saved.id }))
      .mockResolvedValueOnce(response({ addresses: [saved] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<AddressesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add New Address' }));
    const dialog = screen.getByRole('dialog');
    fillAddress(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add Address' }));
    expect(await screen.findByRole('heading', { name: 'Customer' })).toBeTruthy();
    expect(screen.getByText('Phone: 9876543210')).toBeTruthy();
    expect(screen.getByText('Default')).toBeTruthy();
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'POST', 'GET']);
  });

  it('sends the complete address when setting a default', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ addresses: [saved, second] }))
      .mockImplementation(async (_url, options) => {
        const body = JSON.parse(options.body);
        if (!body.name || !body.phone || !body.address_line1 || !body.city || !body.pincode) {
          return { ok: false, status: 400, json: async () => ({ success: false, data: null,
            error: { code: 'VALIDATION_ERROR', message: 'Required address fields missing' } }) };
        }
        return response({ address: { ...second, is_default: true } });
      });
    vi.stubGlobal('fetch', fetchMock);
    render(<AddressesPage />);
    await screen.findByRole('heading', { name: 'Second' });
    await openMenu(1);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set as Default' }));
    await waitFor(() => expect(screen.getByText('Default').parentElement?.textContent).toContain('Second'));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ name: second.name,
      phone: second.phone, address_line1: second.address_line1, address_line2: second.address_line2,
      city: second.city, state: second.state, pincode: second.pincode, is_default: true });
    expect(screen.getAllByText('Default')).toHaveLength(1);
  });

  it('renders an edited address and retains its ID for a later delete', async () => {
    const edited = { ...saved, name: 'Updated customer', address_line1: 'New Road' };
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ addresses: [saved] }))
      .mockResolvedValueOnce(response({ address: edited }))
      .mockResolvedValueOnce(response({ deleted: true }));
    vi.stubGlobal('fetch', fetchMock);
    render(<AddressesPage />);
    await screen.findByRole('heading', { name: 'Customer' });
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name *'), { target: { value: edited.name } });
    fireEvent.change(within(dialog).getByLabelText('Address Line 1 *'), { target: { value: edited.address_line1 } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Update Address' }));
    expect(await screen.findByRole('heading', { name: edited.name })).toBeTruthy();
    expect(screen.getByText(/New Road/)).toBeTruthy();
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('heading', { name: 'No addresses saved' })).toBeTruthy();
    expect(fetchMock).toHaveBeenLastCalledWith(`http://localhost:8080/api/users/me/addresses/${saved.id}`,
      expect.objectContaining({ method: 'DELETE' }));
  });
});
