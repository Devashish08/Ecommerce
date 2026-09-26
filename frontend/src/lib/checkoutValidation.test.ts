import { describe, expect, it } from 'vitest';
import { validateCheckoutForm, type CheckoutValidationInput } from './checkoutValidation';

const validInput: CheckoutValidationInput = {
  isAuthenticated: false,
  continueAsGuest: true,
  orderType: 'delivery',
  guestName: 'Guest User',
  guestPhone: '9876543210',
  shippingAddress: {
    name: 'Guest User',
    phone: '9876543210',
    address_line1: 'Street 1',
    address_line2: '',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560001',
  },
  serviceablePincodes: ['560001'],
};

describe('validateCheckoutForm', () => {
  it('accepts a valid guest delivery checkout', () => {
    expect(validateCheckoutForm(validInput)).toEqual({});
  });

  it('normalizes formatted phones and pincodes before serviceability checks', () => {
    expect(validateCheckoutForm({ ...validInput, guestPhone: '+91 98765 43210',
      shippingAddress: { ...validInput.shippingAddress, phone: '09876543210', pincode: ' 560 001 ' },
    })).toEqual({});
  });

  it('requires guest contact details for guest checkout', () => {
    expect(validateCheckoutForm({
      ...validInput,
      guestName: '',
      guestPhone: '123',
    })).toEqual(expect.objectContaining({
      guestName: 'Name is required',
      guestPhone: 'Enter a valid 10-digit phone number',
    }));
  });

  it('requires authenticated pickup contact details', () => {
    expect(validateCheckoutForm({
      ...validInput,
      isAuthenticated: true,
      orderType: 'pickup',
      guestName: '',
      guestPhone: '',
      contactName: '',
      contactPhone: '123',
    })).toEqual(expect.objectContaining({
      contactName: 'Name is required',
      contactPhone: 'Enter a valid 10-digit phone number',
    }));
  });

  it('rejects unserviceable delivery pincodes', () => {
    expect(validateCheckoutForm({
      ...validInput,
      shippingAddress: {
        ...validInput.shippingAddress,
        pincode: '560002',
      },
    })).toEqual(expect.objectContaining({
      pincode: 'Delivery not available in this area',
    }));
  });

  it('rejects delivery when no serviceable areas are configured', () => {
    expect(validateCheckoutForm({ ...validInput, serviceablePincodes: [] })).toEqual(
      expect.objectContaining({ pincode: 'Delivery not available in this area' })
    );
  });
});
