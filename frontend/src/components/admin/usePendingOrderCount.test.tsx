import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminApi } from '@/lib/api';
import { usePendingOrderCount } from './usePendingOrderCount';

vi.mock('@/lib/api', () => ({ adminApi: { getOrders: vi.fn() } }));

const answer = (total: number) => ({
  success: true as const,
  data: { items: [], pagination: { page: 1, limit: 1, total, total_pages: total } },
  error: null,
});

function Probe({ onNewOrder }: { onNewOrder: (count: number) => void }) {
  const count = usePendingOrderCount(onNewOrder);
  return <p>count: {count === null ? 'unknown' : count}</p>;
}

describe('usePendingOrderCount', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); });

  it('asks for pending orders only and is silent about orders that waited before the page opened', async () => {
    vi.mocked(adminApi.getOrders).mockResolvedValue(answer(3));
    const onNewOrder = vi.fn();
    render(<Probe onNewOrder={onNewOrder} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    expect(screen.getByText('count: 3')).toBeTruthy();
    expect(vi.mocked(adminApi.getOrders).mock.calls[0][0]?.get('status')).toBe('pending');
    expect(onNewOrder).not.toHaveBeenCalled();
  });

  it('announces once when the number goes up and not when it goes down', async () => {
    vi.mocked(adminApi.getOrders)
      .mockResolvedValueOnce(answer(1))
      .mockResolvedValueOnce(answer(2))
      .mockResolvedValueOnce(answer(1))
      .mockResolvedValue(answer(1));
    const onNewOrder = vi.fn();
    render(<Probe onNewOrder={onNewOrder} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(screen.getByText('count: 2')).toBeTruthy();
    expect(onNewOrder).toHaveBeenCalledTimes(1);
    expect(onNewOrder).toHaveBeenCalledWith(2);

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(screen.getByText('count: 1')).toBeTruthy();
    expect(onNewOrder).toHaveBeenCalledTimes(1);
  });

  it('keeps the last number when a read fails and stops reading after the page closes', async () => {
    vi.mocked(adminApi.getOrders)
      .mockResolvedValueOnce(answer(4))
      .mockResolvedValueOnce({ success: false, data: null, error: { code: 'NETWORK', message: 'offline' } } as never)
      .mockRejectedValueOnce(new Error('offline'));
    const view = render(<Probe onNewOrder={vi.fn()} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByText('count: 4')).toBeTruthy();

    const calls = vi.mocked(adminApi.getOrders).mock.calls.length;
    view.unmount();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(vi.mocked(adminApi.getOrders).mock.calls.length).toBe(calls);
  });
});
