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

// Each reason a field is rejected has a stable code. The English sentence is what
// callers without a translator show; the checkout page words the code in the
// customer's language from the message files.
export const CHECKOUT_ERROR_TEXT = {
  nameRequired: 'Name is required',
  phoneRequired: 'Phone number is required',
  phoneInvalid: 'Enter a valid 10-digit phone number',
  fullNameRequired: 'Full name is required',
  addressRequired: 'Address is required',
  cityRequired: 'City is required',
  stateRequired: 'State is required',
  pincodeRequired: 'Pincode is required',
  pincodeInvalid: 'Enter a valid 6-digit pincode',
  pincodeNotServiceable: 'Delivery not available in this area',
} as const;

export type CheckoutErrorCode = keyof typeof CHECKOUT_ERROR_TEXT;

export type CheckoutFormErrorCodes = { [Field in keyof CheckoutFormErrors]?: CheckoutErrorCode };

export function checkoutErrorCodes(input: CheckoutValidationInput): CheckoutFormErrorCodes {
  const errors: CheckoutFormErrorCodes = {};

  if (input.isAuthenticated) {
    if (!input.contactName?.trim()) {
      errors.contactName = 'nameRequired';
    }
    if (!input.contactPhone?.trim()) {
      errors.contactPhone = 'phoneRequired';
    } else if (!isValidIndianPhone(input.contactPhone)) {
      errors.contactPhone = 'phoneInvalid';
    }
  } else if (input.continueAsGuest) {
    if (!input.guestName.trim()) {
      errors.guestName = 'nameRequired';
    }
    if (!input.guestPhone.trim()) {
      errors.guestPhone = 'phoneRequired';
    } else if (!isValidIndianPhone(input.guestPhone)) {
      errors.guestPhone = 'phoneInvalid';
    }
  }

  if (input.orderType === 'delivery') {
    if (!input.shippingAddress.name.trim()) {
      errors.name = 'fullNameRequired';
    }
    if (!input.shippingAddress.phone.trim()) {
      errors.phone = 'phoneRequired';
    } else if (!isValidIndianPhone(input.shippingAddress.phone)) {
      errors.phone = 'phoneInvalid';
    }
    if (!input.shippingAddress.address_line1.trim()) {
      errors.address_line1 = 'addressRequired';
    }
    if (!input.shippingAddress.city.trim()) {
      errors.city = 'cityRequired';
    }
    if (!input.shippingAddress.state.trim()) {
      errors.state = 'stateRequired';
    }
    if (!input.shippingAddress.pincode.trim()) {
      errors.pincode = 'pincodeRequired';
    } else if (!isValidPincode(input.shippingAddress.pincode)) {
      errors.pincode = 'pincodeInvalid';
    }

    if (!errors.pincode &&
        !input.serviceablePincodes.some((pincode) => normalizeIndianPincode6(pincode) === normalizeIndianPincode6(input.shippingAddress.pincode))) {
      errors.pincode = 'pincodeNotServiceable';
    }
  }

  return errors;
}

export function validateCheckoutForm(input: CheckoutValidationInput): CheckoutFormErrors {
  const errors: CheckoutFormErrors = {};
  for (const [field, code] of Object.entries(checkoutErrorCodes(input)) as [keyof CheckoutFormErrors, CheckoutErrorCode][]) {
    errors[field] = CHECKOUT_ERROR_TEXT[code];
  }
  return errors;
}
