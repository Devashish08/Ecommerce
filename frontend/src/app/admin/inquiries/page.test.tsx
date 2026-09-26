import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import InquiriesPage from './page';
import { adminApi } from '@/lib/api';
import type { Inquiry } from '@/types';

vi.mock('@/lib/api', () => ({
  adminApi: {
    getInquiries: vi.fn(),
    updateInquiryStatus: vi.fn(),
  },
}));

vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, disabled }: { value: string; onValueChange: (value: string) => void; disabled?: boolean }) => (
    <select aria-label="Inquiry status" value={value} disabled={disabled} onChange={(event) => onValueChange(event.target.value)}>
      <option value="new">New</option>
      <option value="contacted">Contacted</option>
      <option value="closed">Resolved</option>
    </select>
  ),
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectValue: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div role="dialog">{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}));

const inquiry: Inquiry = {
  id: 'inquiry-1',
  shop_id: 'shop-1',
  name: 'Customer',
  phone: '9876543210',
  message: 'Can you call me?',
  status: 'new',
  created_at: '2026-09-26T10:00:00Z',
};

const secondInquiry: Inquiry = {
  ...inquiry,
  id: 'inquiry-2',
  name: 'Second customer',
};

describe('admin inquiries', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the detail status unchanged and shows a failed update inside the dialog', async () => {
    vi.mocked(adminApi.getInquiries).mockResolvedValue({ success: true, data: [inquiry], error: null });
    vi.mocked(adminApi.updateInquiryStatus).mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'DB_ERROR', message: 'Could not update inquiry' },
    }).mockResolvedValueOnce({
      success: false,
      data: null,
      error: { code: 'DB_ERROR', message: 'Could not update inquiry' },
    }).mockResolvedValueOnce({ success: true, data: { ...inquiry, status: 'contacted' }, error: null });

    render(<InquiriesPage />);

    await screen.findByText('Customer');
    fireEvent.click(screen.getByRole('button'));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Inquiry status'), { target: { value: 'contacted' } });

    expect((await within(dialog).findByRole('alert')).textContent).toContain('Could not update inquiry');
    expect((within(dialog).getByLabelText('Inquiry status') as HTMLSelectElement).value).toBe('new');

    fireEvent.change(within(dialog).getByLabelText('Inquiry status'), { target: { value: 'contacted' } });
    await waitFor(() => {
      expect((within(dialog).getByLabelText('Inquiry status') as HTMLSelectElement).value).toBe('contacted');
    });
    expect(adminApi.updateInquiryStatus).toHaveBeenCalledTimes(2);
  });

  it('does not overwrite a newly selected inquiry when an earlier update succeeds', async () => {
    let resolveUpdate: ((value: { success: true; data: Inquiry; error: null }) => void) | undefined;
    vi.mocked(adminApi.getInquiries).mockResolvedValue({ success: true, data: [inquiry, secondInquiry], error: null });
    vi.mocked(adminApi.updateInquiryStatus).mockImplementation(() => new Promise((resolve) => {
      resolveUpdate = resolve;
    }));

    render(<InquiriesPage />);

    await screen.findByText('Second customer');
    fireEvent.click(screen.getAllByRole('button')[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Inquiry status'), { target: { value: 'contacted' } });
    expect(within(dialog).getByLabelText('Inquiry status').hasAttribute('disabled')).toBe(true);
    expect(adminApi.updateInquiryStatus).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole('button')[1]);
    expect(within(dialog).getByText('Second customer')).toBeTruthy();
    resolveUpdate?.({ success: true, data: { ...inquiry, status: 'contacted' }, error: null });

    await waitFor(() => {
      expect((within(dialog).getByLabelText('Inquiry status') as HTMLSelectElement).value).toBe('new');
    });
    expect((screen.getAllByLabelText('Inquiry status')[0] as HTMLSelectElement).value).toBe('contacted');
  });

  it('keeps both rows updated when two different status requests finish out of order', async () => {
    const resolveUpdates = new Map<string, (value: { success: true; data: Inquiry; error: null }) => void>();
    vi.mocked(adminApi.getInquiries).mockResolvedValue({ success: true, data: [inquiry, secondInquiry], error: null });
    vi.mocked(adminApi.updateInquiryStatus).mockImplementation((id) => new Promise((resolve) => {
      resolveUpdates.set(id, resolve);
    }));

    render(<InquiriesPage />);

    await screen.findByText('Second customer');
    const statusInputs = screen.getAllByLabelText('Inquiry status') as HTMLSelectElement[];
    fireEvent.change(statusInputs[0], { target: { value: 'contacted' } });
    fireEvent.change(statusInputs[1], { target: { value: 'closed' } });
    expect(adminApi.updateInquiryStatus).toHaveBeenCalledTimes(2);

    resolveUpdates.get(inquiry.id)?.({ success: true, data: { ...inquiry, status: 'contacted' }, error: null });
    resolveUpdates.get(secondInquiry.id)?.({ success: true, data: { ...secondInquiry, status: 'closed' }, error: null });

    await waitFor(() => {
      const updatedInputs = screen.getAllByLabelText('Inquiry status') as HTMLSelectElement[];
      expect(updatedInputs[0].value).toBe('contacted');
      expect(updatedInputs[1].value).toBe('closed');
    });
  });

  it('updates an open detail dialog when its table status update succeeds', async () => {
    let resolveUpdate: ((value: { success: true; data: Inquiry; error: null }) => void) | undefined;
    vi.mocked(adminApi.getInquiries).mockResolvedValue({ success: true, data: [inquiry], error: null });
    vi.mocked(adminApi.updateInquiryStatus).mockImplementation(() => new Promise((resolve) => {
      resolveUpdate = resolve;
    }));

    render(<InquiriesPage />);

    await screen.findByText('Customer');
    fireEvent.change(screen.getByLabelText('Inquiry status'), { target: { value: 'contacted' } });
    fireEvent.click(screen.getByRole('button'));
    const dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText('Inquiry status') as HTMLSelectElement).value).toBe('new');

    resolveUpdate?.({ success: true, data: { ...inquiry, status: 'contacted' }, error: null });
    await waitFor(() => {
      expect((within(dialog).getByLabelText('Inquiry status') as HTMLSelectElement).value).toBe('contacted');
    });
  });
});
