import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderStatusSelect } from './OrderStatusSelect';
import { adminApi } from '@/lib/api';
import type { DeliveryMethod, OrderStatus } from '@/types';

vi.mock('@/lib/api', () => ({ adminApi: { updateOrderStatus: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('order status actions', () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it.each([
    ['pickup', 'pending', 'confirmed', 'Confirm order'],
    ['pickup', 'confirmed', 'processing', 'Start processing'],
    ['pickup', 'processing', 'ready', 'Mark ready for pickup'],
    ['pickup', 'ready', 'delivered', 'Mark collected'],
    ['delivery', 'processing', 'shipped', 'Mark shipped'],
    ['delivery', 'shipped', 'out_for_delivery', 'Out for delivery'],
    ['delivery', 'out_for_delivery', 'delivered', 'Mark delivered'],
  ] as [DeliveryMethod, OrderStatus, OrderStatus, string][])('offers the next %s step from %s', async (method, status, next, label) => {
    const onStatusChange = vi.fn();
    vi.mocked(adminApi.updateOrderStatus).mockResolvedValue({ success: true, data: null, error: null });
    render(<OrderStatusSelect orderId="order-1" currentStatus={status} deliveryMethod={method} onStatusChange={onStatusChange} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: label })); });
    expect(adminApi.updateOrderStatus).toHaveBeenCalledExactlyOnceWith('order-1', next);
    expect(onStatusChange).toHaveBeenCalledWith(next);
  });

  it('requires confirmation for dropdown cancellation and retains the modal error on failure', async () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
    let resolve!: (value: { success: boolean; data: null; error: { code: string; message: string } }) => void;
    vi.mocked(adminApi.updateOrderStatus).mockReturnValue(new Promise((done) => { resolve = done; }));
    const onStatusChange = vi.fn();
    render(<OrderStatusSelect orderId="order-1" currentStatus="pending" deliveryMethod="pickup" onStatusChange={onStatusChange} />);
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('option', { name: 'Cancelled' }), { key: 'Enter' });
    expect(adminApi.updateOrderStatus).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Cancel this order?' });
    const confirm = within(dialog).getByRole('button', { name: 'Cancel order' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(adminApi.updateOrderStatus).toHaveBeenCalledTimes(1);
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { resolve({ success: false, data: null, error: { code: 'VALIDATION_ERROR', message: 'Paid orders need a refund' } }); });
    expect(within(dialog).getByRole('alert').textContent).toContain('Paid orders need a refund');
    expect(onStatusChange).not.toHaveBeenCalled();
  });

  it.each(['delivered', 'cancelled'] as OrderStatus[])('offers no action for terminal %s orders', (status) => {
    render(<OrderStatusSelect orderId="order-1" currentStatus={status} deliveryMethod="pickup" />);
    expect(screen.queryByTitle('Cancel order')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
