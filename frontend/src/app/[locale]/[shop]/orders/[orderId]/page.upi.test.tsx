import { Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OrderPage from './page';
import { orderApi } from '@/lib/api';
import { toast } from 'sonner';
import type { Order, Shop } from '@/types';

const shop: Shop = { id: 'shop-1', name: 'Green Grocery', slug: 'main', is_active: true,
  settings: { upi_id: 'greenshop@okbank', upi_payee_name: 'Green Grocery & Sons' } };
let currentShop: Shop | null = shop;

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/store', () => ({
  useAuthStore: () => ({ isLoading: false }),
  useShopStore: () => ({ currentShop, categories: [] }),
}));
vi.mock('@/lib/api', () => ({ orderApi: { getOrder: vi.fn() } }));

const order: Order = {
  id: 'order-1', order_number: '000042', status: 'pending', subtotal: 6500,
  discount: 0, delivery_charge: 0, total: 6500, payment_method: 'upi',
  payment_status: 'pending', delivery_method: 'pickup', items: [], cancel_reason: null,
  created_at: '2026-01-01T00:00:00Z',
};

async function show(overrides: Partial<Order> = {}) {
  vi.mocked(orderApi.getOrder).mockResolvedValue({ success: true, data: { ...order, ...overrides }, error: null });
  await act(async () => { render(<Suspense fallback={null}><OrderPage params={Promise.resolve({ shop: 'main', orderId: order.id })} /></Suspense>); });
  await screen.findByText('Order #000042');
}
const card = () => screen.queryByRole('region', { name: 'Pay by UPI' });

beforeEach(() => { currentShop = shop; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('pay by UPI card', () => {
  it('shows the amount, the UPI ID, the payee and a link that opens the UPI app', async () => {
    await show();
    const pay = within(card()!);
    expect(pay.getByText('₹65')).toBeTruthy();
    expect(pay.getByText('greenshop@okbank')).toBeTruthy();
    expect(pay.getByText('Green Grocery & Sons')).toBeTruthy();
    expect(pay.getByRole('link', { name: 'Open UPI app' }).getAttribute('href')).toBe(
      'upi://pay?pa=greenshop%40okbank&pn=Green%20Grocery%20%26%20Sons&am=65.00&cu=INR&tn=Order%20000042');
    expect(pay.getByText('The shop confirms your payment after it receives the money.')).toBeTruthy();
    expect(pay.queryByRole('img')).toBeNull();
  });

  it('uses the shop name when the shop gave no payee name', async () => {
    currentShop = { ...shop, settings: { upi_id: 'greenshop@okbank' } };
    await show();
    expect(within(card()!).getByRole('link', { name: 'Open UPI app' }).getAttribute('href')).toContain('pn=Green%20Grocery&');
  });

  it('copies the UPI ID', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await show();
    await act(async () => { fireEvent.click(within(card()!).getByRole('button', { name: 'Copy UPI ID' })); });
    expect(writeText).toHaveBeenCalledWith('greenshop@okbank');
    expect(toast.success).toHaveBeenCalledWith('UPI ID copied');
  });

  it('says so when the UPI ID cannot be copied', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    await show();
    await act(async () => { fireEvent.click(within(card()!).getByRole('button', { name: 'Copy UPI ID' })); });
    expect(toast.error).toHaveBeenCalledWith('Could not copy. Select the UPI ID and copy it.');
  });

  it.each(['pending', 'confirmed', 'processing', 'ready', 'out_for_delivery'] as const)('is shown for a %s order', async (status) => {
    await show({ status });
    expect(card()).toBeTruthy();
  });

  it.each([
    ['a paid order', { payment_status: 'paid' }],
    ['a cash order', { payment_method: 'cod' }],
    ['a pay at store order', { payment_method: 'pay_at_store' }],
    ['a cancelled order', { status: 'cancelled' }],
    ['a not collected order', { status: 'not_collected' }],
  ] as [string, Partial<Order>][])('is not shown for %s', async (_name, overrides) => {
    await show(overrides);
    expect(card()).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open UPI app' })).toBeNull();
  });

  it('is not shown when the shop has no UPI ID any more', async () => {
    currentShop = { ...shop, settings: {} };
    await show();
    expect(card()).toBeNull();
  });
});

describe('payment method and cancel reason', () => {
  it('names the UPI method in the order summary', async () => {
    await show({ payment_status: 'paid' });
    expect(screen.getByText('Pay by UPI')).toBeTruthy();
  });

  it.each([
    ['customer', 'You cancelled this order.'],
    ['shop', 'The shop cancelled this order.'],
    ['expired', 'This order was cancelled automatically because the shop did not confirm it within 24 hours.'],
  ] as const)('tells who cancelled a cancelled order (%s)', async (reason, text) => {
    await show({ status: 'cancelled', cancel_reason: reason });
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('says nothing about a reason when the server has none', async () => {
    await show({ status: 'cancelled', cancel_reason: null });
    expect(screen.queryByText(/cancelled this order|cancelled automatically/)).toBeNull();
  });

  it('shows a reason only for a cancelled order', async () => {
    await show({ status: 'pending', cancel_reason: 'shop' });
    expect(screen.queryByText('The shop cancelled this order.')).toBeNull();
  });

  it('describes a not collected order without a progress timeline', async () => {
    await show({ status: 'not_collected' });
    expect(screen.getByRole('heading', { name: 'Order not collected' })).toBeTruthy();
    expect(screen.queryByText('Track Order')).toBeNull();
  });
});
