import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InquiryForm } from './InquiryForm';
import { inquiryApi } from '@/lib/api';

vi.mock('@/lib/api', () => ({ inquiryApi: { submitInquiry: vi.fn() } }));

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const send = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send message' })); });

describe('InquiryForm', () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('sends the trimmed name, the 10-digit phone and the message to the shop, then confirms', async () => {
    vi.mocked(inquiryApi.submitInquiry).mockResolvedValue({ success: true, data: null, error: null } as never);
    render(<InquiryForm shopSlug="main" />);
    fill('Your name', '  Asha  ');
    fill('Mobile number', '+91 98765 43210');
    fill('Message', ' Do you have ragi flour? ');

    await send();

    expect(inquiryApi.submitInquiry).toHaveBeenCalledWith('main', { name: 'Asha', phone: '9876543210', message: 'Do you have ragi flour?' });
    expect(screen.getByRole('status').textContent).toContain('Message sent');
    expect(screen.queryByRole('button', { name: 'Send message' })).toBeNull();
  });

  it('names each missing or wrong field and sends nothing', async () => {
    render(<InquiryForm shopSlug="main" />);
    fill('Mobile number', '12345');

    await send();

    expect(screen.getByText('Enter your name.')).toBeTruthy();
    expect(screen.getByText('Enter a valid 10-digit mobile number.')).toBeTruthy();
    expect(screen.getByText('Write your message.')).toBeTruthy();
    expect(inquiryApi.submitInquiry).not.toHaveBeenCalled();

    fill('Your name', 'Asha');
    expect(screen.queryByText('Enter your name.')).toBeNull();
    expect(screen.getByText('Write your message.')).toBeTruthy();
  });

  it('shows the server message, keeps what the customer typed and lets them try again', async () => {
    vi.mocked(inquiryApi.submitInquiry)
      .mockResolvedValueOnce({ success: false, data: null, error: { code: 'RATE_LIMITED', message: 'Too many requests' } } as never)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ success: true, data: null, error: null } as never);
    render(<InquiryForm shopSlug="main" defaultName="Asha" defaultPhone="9876543210" />);
    fill('Message', 'Is the shop open on Sunday?');

    await send();
    expect(screen.getByRole('alert').textContent).toBe('Too many requests');
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Is the shop open on Sunday?');

    await send();
    expect(screen.getByRole('alert').textContent).toBe('Could not send your message. Try again.');

    await send();
    expect(screen.getByRole('status')).toBeTruthy();
    expect(inquiryApi.submitInquiry).toHaveBeenCalledTimes(3);
  });

  it('does not send twice when the button is pressed again before the answer', async () => {
    let finish!: (value: never) => void;
    vi.mocked(inquiryApi.submitInquiry).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<InquiryForm shopSlug="main" defaultName="Asha" defaultPhone="9876543210" />);
    fill('Message', 'Hello');

    const button = screen.getByRole('button', { name: 'Send message' });
    fireEvent.click(button);
    fireEvent.submit(button.closest('form')!);
    expect(inquiryApi.submitInquiry).toHaveBeenCalledTimes(1);

    await act(async () => { finish({ success: true, data: null, error: null } as never); });
    expect(screen.getByRole('status')).toBeTruthy();
  });
});
