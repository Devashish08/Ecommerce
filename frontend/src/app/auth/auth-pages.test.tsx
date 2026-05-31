import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './login/page';
import RegisterPage from './register/page';
import { useAuthStore } from '@/store/authStore';
import type { User } from '@/types';

const replace = vi.fn();
let redirectQuery = 'redirect=/account';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace,
  }),
  useSearchParams: () => new URLSearchParams(redirectQuery),
}));

vi.mock('@/components/auth/PhoneOTPAuth', () => ({
  PhoneOTPAuth: () => <div>Phone auth form</div>,
}));

vi.mock('@/components/auth/GoogleAuth', () => ({
  GoogleAuth: () => <div>Google auth button</div>,
}));

const customerUser: User = {
  id: 'user-1',
  firebase_uid: 'firebase-1',
  role: 'customer',
  preferred_language: 'en',
  created_at: '',
  updated_at: '',
};

describe('auth pages refresh state', () => {
  afterEach(() => {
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
