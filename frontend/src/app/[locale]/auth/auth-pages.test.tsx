import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './login/page';
import RegisterPage from './register/page';
import { useAuthStore } from '@/store/authStore';
import type { User } from '@/types';
import { userApi } from '@/lib/api';

vi.mock('@/lib/api', () => ({ userApi: { verifyToken: vi.fn(), updateProfile: vi.fn() } }));

const replace = vi.fn();
let redirectQuery = 'redirect=/account';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace,
  }),
  useSearchParams: () => new URLSearchParams(redirectQuery),
}));

vi.mock('@/components/auth/PhoneOTPAuth', () => ({
  PhoneOTPAuth: ({ onSuccess }: { onSuccess: () => void }) => <button onClick={onSuccess}>Phone auth form</button>,
}));

vi.mock('@/components/auth/GoogleAuth', () => ({
  GoogleAuth: ({ onSuccess }: { onSuccess: () => void }) => <button onClick={onSuccess}>Google auth button</button>,
}));

const customerUser: User = {
  id: 'user-1',
  firebase_uid: 'firebase-1',
  name: 'Test Customer',
  role: 'customer',
  preferred_language: 'en',
  created_at: '',
  updated_at: '',
};

describe('auth pages refresh state', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED', 'true');
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    replace.mockClear();
    redirectQuery = 'redirect=/account';
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  it.each(['Phone auth form', 'Google auth button'])('shows backend failure after %s without redirecting', async (button) => {
    useAuthStore.setState({ firebaseUser: { uid: 'firebase-1' } as never, isLoading: false });
    vi.mocked(userApi.verifyToken).mockResolvedValue({ success: false, data: null,
      error: { code: 'AUTH_UNAVAILABLE', message: 'Sign-in service unavailable. Try again.' } });
    render(<LoginPage />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: button })); });
    expect(screen.getByRole('alert').textContent).toContain('Sign-in service unavailable');
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps the name form when the auth listener verifies an unnamed user first', async () => {
    useAuthStore.setState({ isAuthenticated: false, isLoading: false });
    render(<RegisterPage />);
    act(() => { useAuthStore.setState({ user: { ...customerUser, name: '' }, isAuthenticated: true }); });
    expect(screen.getByLabelText('Your Name')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    vi.mocked(userApi.updateProfile).mockResolvedValue({ success: true, data: customerUser, error: null });
    vi.mocked(userApi.verifyToken).mockResolvedValue({ success: true,
      data: { user: customerUser, admin_shops: [] }, error: null });
    useAuthStore.setState({ firebaseUser: { uid: 'firebase-1' } as never });
    fireEvent.change(screen.getByLabelText('Your Name'), { target: { value: 'Test Customer' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Complete Registration' })); });
    expect(userApi.updateProfile).toHaveBeenCalledWith({ name: 'Test Customer' });
    expect(screen.getByText('Account created!')).toBeTruthy();
  });

  it.each([LoginPage, RegisterPage])('waits for a retry result before redirecting a previously verified user', async (Page) => {
    useAuthStore.setState({ user: customerUser, firebaseUser: { uid: 'firebase-1' } as never,
      isAuthenticated: true, isLoading: false, error: 'Service unavailable' });
    let resolve!: (value: Awaited<ReturnType<typeof userApi.verifyToken>>) => void;
    vi.mocked(userApi.verifyToken).mockReturnValue(new Promise((done) => { resolve = done; }));
    render(<Page />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry sign-in verification' })); });
    expect(replace).not.toHaveBeenCalled();
    await act(async () => { resolve({ success: false, data: null, error: { code: 'AUTH_UNAVAILABLE', message: 'Still unavailable' } }); });
    expect(screen.getByRole('alert').textContent).toContain('Still unavailable');
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ['login', LoginPage],
    ['register', RegisterPage],
  ])('offers Google sign-in alone on the %s page when phone sign-in is not turned on', (_name, Page) => {
    vi.stubEnv('NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED', '');

    render(<Page />);

    expect(screen.getByText('Google auth button')).toBeTruthy();
    expect(screen.queryByText('Phone auth form')).toBeNull();
    expect(screen.queryByText('Or continue with')).toBeNull();
  });

  it('renders login options after unauthenticated refresh state resolves', () => {
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: false,
    });

    render(<LoginPage />);

    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByText('Phone auth form')).toBeTruthy();
    expect(screen.getByText('Google auth button')).toBeTruthy();
  });

  it('redirects login when authenticated refresh state is restored', async () => {
    useAuthStore.setState({
      user: customerUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      isAuthenticated: true,
      isLoading: false,
    });

    render(<LoginPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/account');
    });
  });

  it('falls back when login redirect is unsafe', async () => {
    redirectQuery = 'redirect=https://example.com/account';
    useAuthStore.setState({
      user: customerUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      isAuthenticated: true,
      isLoading: false,
    });

    render(<LoginPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/');
    });
  });

  it('renders register options after unauthenticated refresh state resolves', () => {
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: false,
    });

    render(<RegisterPage />);

    expect(screen.getByText('Create an account')).toBeTruthy();
    expect(screen.getByText('Phone auth form')).toBeTruthy();
    expect(screen.getByText('Google auth button')).toBeTruthy();
  });

  it('redirects register when authenticated refresh state is restored', async () => {
    useAuthStore.setState({
      user: customerUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      isAuthenticated: true,
      isLoading: false,
    });

    render(<RegisterPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/account');
    });
  });

  it('falls back when register redirect is unsafe', async () => {
    redirectQuery = 'redirect=//example.com/account';
    useAuthStore.setState({
      user: customerUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      isAuthenticated: true,
      isLoading: false,
    });

    render(<RegisterPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/');
    });
  });
});
