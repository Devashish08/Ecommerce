import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminDashboardPage from './page';
import { adminApi } from '@/lib/api';
import type { DashboardStats } from '@/types';

vi.mock('@/lib/api', () => ({
  adminApi: {
    getDashboard: vi.fn(),
  },
}));

const stats: DashboardStats = {
  orders_today: 3,
  revenue_today: 150000,
  pending_orders: 1,
  low_stock_count: 2,
  orders_this_week: 7,
  orders_this_month: 25,
  revenue_this_week: 450000,
  revenue_this_month: 1250000,
  total_products: 42,
  total_customers: 18,
  recent_orders: [{
    id: 'order-1', order_number: '000001', status: 'pending', subtotal: 1000,
    discount: 0, delivery_charge: 0, total: 1000, payment_method: 'cod',
    payment_status: 'pending', delivery_method: 'pickup',
    customer_name: 'Order Contact', customer_phone: '9876543210',
    customer_email: 'contact@example.test', created_at: '2026-09-25T20:00:00Z',
  }],
  low_stock_products: [],
  shop_id: '20000000-0000-0000-0000-000000000001',
  generated_at_utc: '2026-05-31T00:00:00Z',
  operational: {
    started_at_utc: '2026-05-31T00:00:00Z',
    total_requests: 100,
    error_requests: 0,
    server_error_requests: 0,
    error_rate_percent: 0,
    availability_percent: 100,
    order_creation_successes: 3,
    order_creation_failures: 0,
    checkout_validation_errors: 0,
    admin_order_update_failures: 0,
    upload_failures: 0,
    frontend_error_reports: 0,
  },
};

describe('admin dashboard', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('retries failed dashboard loads without reloading the browser', async () => {
    vi.mocked(adminApi.getDashboard)
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'DB_ERROR', message: 'Failed to load dashboard data' },
      })
      .mockResolvedValueOnce({
        success: true,
        data: stats,
        error: null,
      });

    render(<AdminDashboardPage />);

    expect(await screen.findByRole('heading', { name: 'Error Loading Dashboard' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy();
    expect(screen.getByText('Orders Today')).toBeTruthy();
    expect(adminApi.getDashboard).toHaveBeenCalledTimes(2);
  });

  it('shows recent-order customer contact fields', async () => {
    vi.mocked(adminApi.getDashboard).mockResolvedValue({ success: true, data: stats, error: null });
    render(<AdminDashboardPage />);
    expect(await screen.findByText('Order Contact')).toBeTruthy();
    expect(screen.getByText('9876543210')).toBeTruthy();
    expect(screen.getByText('contact@example.test')).toBeTruthy();
  });
});
