import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProfilePage from './page';
import { useAuthStore } from '@/store';
import type { User } from '@/types';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/firebase', () => ({ getIdToken: vi.fn().mockResolvedValue('test-token'),
  onAuthChange: vi.fn(), logOut: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const user: User = { id: 'user-1', firebase_uid: 'firebase-1', name: 'Customer',
  phone: '9876543210', email: 'old@example.com', role: 'shop_admin',
  preferred_language: 'en', created_at: '', updated_at: '' };

beforeEach(() => useAuthStore.setState({ user, firebaseUser: { uid: user.firebase_uid,
  providerData: [{ providerId: 'phone' }] } as never, isAuthenticated: true, isLoading: false }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals();
  useAuthStore.setState({ user: null, firebaseUser: null, isAuthenticated: false, isLoading: true }); });

describe('profile saves through the real API client', () => {
  it.each(['contact@example.com', ''])('stores the returned user and sends contact email %j', async (email) => {
    const updated: User = { ...user, name: 'Updated customer', email };
    if (!email) delete updated.email;
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200,
      json: async () => ({ success: true, data: { user: updated }, error: null }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: updated.name } });
    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: email } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/account'));
    expect(useAuthStore.getState().user).toEqual(updated);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: updated.name, email });
  });

  it('preserves the user and stays on the page after a rejected save', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400,
      json: async () => ({ success: false, data: null,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid email' } }) }));
    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Changed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Save Changes' }) as HTMLButtonElement).disabled).toBe(false));
    expect(useAuthStore.getState().user).toEqual(user);
    expect(push).not.toHaveBeenCalled();
  });
});
