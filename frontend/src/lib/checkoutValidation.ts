import { isValidIndianPhone, isValidPincode, normalizeIndianPincode6 } from './utils';
import type { DeliveryMethod } from '@/types';

export interface CheckoutShippingAddress {
  name: string;
  phone: string;
  address_line1: string;
  address_line2: string;
  city: string;
  state: string;
  pincode: string;
}

export interface CheckoutFormErrors {
  name?: string;
  phone?: string;
  address_line1?: string;
  city?: string;
  state?: string;
  pincode?: string;
  guestName?: string;
  guestPhone?: string;
  contactName?: string;
  contactPhone?: string;
}

export interface CheckoutValidationInput {
  isAuthenticated: boolean;
  continueAsGuest: boolean;
  orderType: DeliveryMethod;
  guestName: string;
  guestPhone: string;
  contactName?: string;
  contactPhone?: string;
  shippingAddress: CheckoutShippingAddress;
  serviceablePincodes: string[];
}

export function validateCheckoutForm(input: CheckoutValidationInput): CheckoutFormErrors {
  const errors: CheckoutFormErrors = {};

  if (input.isAuthenticated) {
    if (!input.contactName?.trim()) {
      errors.contactName = 'Name is required';
    }
    if (!input.contactPhone?.trim()) {
      errors.contactPhone = 'Phone number is required';
    } else if (!isValidIndianPhone(input.contactPhone)) {
      errors.contactPhone = 'Enter a valid 10-digit phone number';
    }
  } else if (input.continueAsGuest) {
    if (!input.guestName.trim()) {
      errors.guestName = 'Name is required';
    }
    if (!input.guestPhone.trim()) {
      errors.guestPhone = 'Phone number is required';
    } else if (!isValidIndianPhone(input.guestPhone)) {
      errors.guestPhone = 'Enter a valid 10-digit phone number';
    }
  }

  if (input.orderType === 'delivery') {
    if (!input.shippingAddress.name.trim()) {
      errors.name = 'Full name is required';
    }
    if (!input.shippingAddress.phone.trim()) {
      errors.phone = 'Phone number is required';
    } else if (!isValidIndianPhone(input.shippingAddress.phone)) {
      errors.phone = 'Enter a valid 10-digit phone number';
    }
    if (!input.shippingAddress.address_line1.trim()) {
      errors.address_line1 = 'Address is required';
    }
    if (!input.shippingAddress.city.trim()) {
      errors.city = 'City is required';
    }
    if (!input.shippingAddress.state.trim()) {
      errors.state = 'State is required';
    }
    if (!input.shippingAddress.pincode.trim()) {
      errors.pincode = 'Pincode is required';
    } else if (!isValidPincode(input.shippingAddress.pincode)) {
      errors.pincode = 'Enter a valid 6-digit pincode';
    }

    if (!errors.pincode &&
        !input.serviceablePincodes.some((pincode) => normalizeIndianPincode6(pincode) === normalizeIndianPincode6(input.shippingAddress.pincode))) {
      errors.pincode = 'Delivery not available in this area';
    }
  }

  return errors;
}
