export type PolicyKey = 'terms' | 'privacy' | 'refund';

export interface PolicySection {
  heading: string;
  body: string;
}

export interface PolicyContent {
  title: string;
  updated: string;
  sections: PolicySection[];
}

export const policyContent: Record<PolicyKey, PolicyContent> = {
  terms: {
    title: 'Terms of Service',
    updated: 'May 31, 2026',
    sections: [
      {
        heading: 'Orders',
        body: 'Orders are accepted subject to product availability, serviceable delivery area, and shop confirmation. Prices and availability may change before an order is confirmed.',
      },
      {
        heading: 'Payments',
        body: 'Cash on delivery is available for delivery orders where enabled. Pay-at-store is available only for pickup orders. Online payment methods are not part of this MVP.',
      },
      {
        heading: 'Cancellations',
        body: 'Customers can cancel eligible orders before fulfillment reaches ready, shipped, out-for-delivery, delivered, or cancelled status. Paid orders require shop support before cancellation.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: 'May 31, 2026',
    sections: [
      {
        heading: 'Data We Collect',
        body: 'We collect account profile details, Firebase authentication identifiers, phone or email contact details, delivery addresses, cart contents, order details, payment method choice, support inquiries, and uploaded product image references where needed to operate the shop.',
      },
      {
        heading: 'How Data Is Used',
        body: 'Customer data is used for authentication, checkout, order fulfillment, customer support, fraud prevention, stock and payment reconciliation, and required operational records. Guest order access tokens are stored in the browser only for viewing or cancelling the matching guest order.',
      },
      {
        heading: 'Data Sharing',
        body: 'Customer data is scoped to the shop handling the order and is not sold. Service providers may process data only where required for hosting, PostgreSQL storage, Firebase authentication, image hosting, communication, or fulfillment.',
      },
      {
        heading: 'Retention and Deletion',
        body: 'Order records are retained for operational, accounting, and legal needs. Guest order access token hashes, abandoned carts, closed inquiries, and audit logs are retained according to the production retention policy. Customers may contact the shop to request correction, deactivation, or deletion where legally permitted.',
      },
    ],
  },
  refund: {
    title: 'Refund and Return Policy',
    updated: 'May 31, 2026',
    sections: [
      {
        heading: 'Returns',
        body: 'Return eligibility depends on the product type, product condition, and shop policy. Products should be unused and in original packaging unless the shop confirms otherwise.',
      },
      {
        heading: 'Refunds',
        body: 'Manual payment refunds are handled directly by the shop after review. Payment gateway refunds will be added when online payments are enabled.',
      },
      {
        heading: 'Support',
        body: 'Contact the shop with the order number, phone number, and reason for return or refund request.',
      },
    ],
  },
};

export function isPolicyKey(value: string): value is PolicyKey {
  return value === 'terms' || value === 'privacy' || value === 'refund';
}
