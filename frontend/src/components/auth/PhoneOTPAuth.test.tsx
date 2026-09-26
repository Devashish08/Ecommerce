import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PhoneOTPAuth } from './PhoneOTPAuth';
import { sendOTP, setupRecaptcha } from '@/lib/firebase';

vi.mock('@/lib/firebase', () => ({ setupRecaptcha: vi.fn(), sendOTP: vi.fn() }));
const clear = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(setupRecaptcha).mockImplementation((id) => {
    const container = document.getElementById(id)!;
    // Invisible reCAPTCHA leaves its rendered child in place when cleared.
    if (container.childNodes.length) throw new Error('reCAPTCHA already rendered');
    container.appendChild(document.createElement('iframe'));
    return { clear } as never;
  });
  vi.mocked(sendOTP).mockResolvedValue({ confirm: vi.fn() } as never);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function send(number = '9876543210') {
  fireEvent.change(screen.getByLabelText('Phone Number'), { target: { value: number } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send OTP' })); });
}

it('reuses the rendered verifier for resend and number changes, then clears on unmount', async () => {
  const view = render(<PhoneOTPAuth onSuccess={vi.fn()} />);
  await send();
  for (let second = 0; second < 30; second++) {
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  }
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Resend OTP' })); });
  expect(sendOTP).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', { name: 'Change number' }));
  await send('8765432109');
  expect(sendOTP).toHaveBeenCalledTimes(3);
  expect(setupRecaptcha).toHaveBeenCalledTimes(1);
  expect(clear).not.toHaveBeenCalled();
  view.unmount();
  expect(clear).toHaveBeenCalledTimes(1);
});

it('can retry a failed send with the same verifier', async () => {
  vi.mocked(sendOTP).mockRejectedValueOnce(new Error('SMS unavailable'));
  render(<PhoneOTPAuth onSuccess={vi.fn()} />);
  await send();
  expect(screen.getByText('SMS unavailable')).toBeTruthy();
  await send();
  expect(sendOTP).toHaveBeenCalledTimes(2);
  expect(setupRecaptcha).toHaveBeenCalledTimes(1);
  expect(screen.getByText('OTP sent to +91 9876543210')).toBeTruthy();
});

it('normalizes a pasted Indian mobile number before sending', async () => {
  render(<PhoneOTPAuth onSuccess={vi.fn()} />);
  await send('+91 98765-43210');
  expect(sendOTP).toHaveBeenCalledWith('+919876543210', expect.anything());
});
