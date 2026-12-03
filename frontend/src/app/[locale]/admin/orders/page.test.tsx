import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminOrdersPage from './page';
import { adminApi } from '@/lib/api';
import type { Order } from '@/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/api', () => ({ adminApi: { getOrders: vi.fn(), updateOrderStatus: vi.fn() } }));

const order: Order = {
  id: 'order-1', order_number: 'ORDER-1', status: 'pending', subtotal: 10000,
  discount: 0, delivery_charge: 0, total: 10000, payment_method: 'pay_at_store',
  payment_status: 'pending', delivery_method: 'pickup', item_count: 3,
  customer_name: 'Order Contact', customer_phone: '9876543210',
  customer_email: 'contact@example.test', created_at: '2026-09-01T20:00:00Z',
};
const response = (page = 1, item = order) => ({
  success: true, data: { items: [item], pagination: { page, limit: 10, total: 11, total_pages: 2 } }, error: null,
});
async function showOrders() {
  await act(async () => { render(<AdminOrdersPage />); });
}
async function selectOption(trigger: HTMLElement, name: string) {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  await act(async () => { fireEvent.keyDown(screen.getByRole('option', { name }), { key: 'Enter' }); });
}

describe('admin orders', () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('shows a load failure instead of an empty list and retries', async () => {
    vi.mocked(adminApi.getOrders).mockResolvedValueOnce({ success: false, data: null, error: { code: 'DB_ERROR', message: 'Orders unavailable' } })
      .mockResolvedValueOnce(response());
    await showOrders();
    expect(screen.queryByText('No orders found')).toBeNull();
    expect(screen.getByText('Orders unavailable')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try Again' })); });
    expect(screen.getByText('ORDER-1')).toBeTruthy();
    expect(adminApi.getOrders).toHaveBeenCalledTimes(2);
  });

  it('shows the snapshot customer and quantity count from the list contract', async () => {
    vi.mocked(adminApi.getOrders).mockResolvedValue(response());
    await showOrders();
    expect(screen.getByText('Order Contact')).toBeTruthy();
    expect(screen.getByText('9876543210')).toBeTruthy();
    expect(screen.getByText('contact@example.test')).toBeTruthy();
    expect(screen.getByText('3 items')).toBeTruthy();
  });

  it('offers not collected for an unpaid order that waits for pickup, and not for a paid one', async () => {
    vi.mocked(adminApi.getOrders).mockResolvedValue(response(1, { ...order, status: 'ready' }));
    await showOrders();
    expect(screen.getByRole('button', { name: 'Mark not collected' })).toBeTruthy();
    cleanup();

    vi.mocked(adminApi.getOrders).mockResolvedValue(response(1, { ...order, status: 'ready', payment_status: 'paid' }));
    await showOrders();
    expect(screen.getByText('ORDER-1', { exact: false })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark not collected' })).toBeNull();
  });

  it('shows order dates in IST to match the date filters', async () => {
    vi.mocked(adminApi.getOrders).mockResolvedValue(response());
    await showOrders();
    expect(screen.getByText('02 Sep 2026')).toBeTruthy();
    expect(screen.getByText('01:30 AM IST')).toBeTruthy();
  });

  it('requires confirmation for quick cancellation and allows keeping the order', async () => {
    vi.mocked(adminApi.getOrders).mockResolvedValue(response());
    vi.mocked(adminApi.updateOrderStatus).mockResolvedValue({ success: true, data: null, error: null });
    await showOrders();
    fireEvent.click(screen.getByTitle('Cancel order'));
    expect(adminApi.updateOrderStatus).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Cancel this order?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep order' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(adminApi.updateOrderStatus).not.toHaveBeenCalled();
  });

  it('submits a quick status change once and displays failures without changing status', async () => {
    let resolve!: (value: { success: boolean; data: null; error: { code: string; message: string } }) => void;
    vi.mocked(adminApi.getOrders).mockResolvedValue(response());
    vi.mocked(adminApi.updateOrderStatus).mockReturnValue(new Promise((done) => { resolve = done; }));
    await showOrders();
    const confirm = screen.getByTitle('Confirm order');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(adminApi.updateOrderStatus).toHaveBeenCalledTimes(1);
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { resolve({ success: false, data: null, error: { code: 'DB_ERROR', message: 'Status unavailable' } }); });
    expect(screen.getByRole('alert').textContent).toContain('Status unavailable');
    expect(screen.getByTitle('Confirm order')).toBeTruthy();
  });

  it.each(['status', 'start', 'end'])('resets page two to page one when changing the %s filter', async (filter) => {
    vi.mocked(adminApi.getOrders).mockImplementation(async (params) => response(Number(params?.get('page'))));
    const view = render(<AdminOrdersPage />);
    expect(await screen.findByText('ORDER-1')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next' })); });
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    if (filter === 'status') await selectOption(screen.getAllByRole('combobox')[0], 'Confirmed');
    else await act(async () => { fireEvent.change(view.container.querySelectorAll('input[type="date"]')[filter === 'start' ? 0 : 1], { target: { value: '2026-09-01' } }); });
    expect(vi.mocked(adminApi.getOrders).mock.calls.at(-1)?.[0]?.get('page')).toBe('1');
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
  });

  it('ignores a late page response after changing filters', async () => {
    let resolve!: (value: ReturnType<typeof response>) => void;
    vi.mocked(adminApi.getOrders).mockResolvedValueOnce(response())
      .mockReturnValueOnce(new Promise((done) => { resolve = done; }))
      .mockResolvedValueOnce(response(1, { ...order, id: 'filtered', order_number: 'FILTERED' }));
    const view = render(<AdminOrdersPage />);
    expect(await screen.findByText('ORDER-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await act(async () => { fireEvent.change(view.container.querySelector('input[type="date"]')!, { target: { value: '2026-09-01' } }); });
    await act(async () => { resolve(response(2, { ...order, order_number: 'OLD-PAGE' })); });
    expect(screen.getByText('FILTERED')).toBeTruthy();
    expect(screen.queryByText('OLD-PAGE')).toBeNull();
  });
});
