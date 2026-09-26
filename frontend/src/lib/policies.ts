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
    updated: 'September 26, 2026',
    sections: [
      {
        heading: 'Orders',
        body: 'Placing an order sends it to the shop for confirmation. Check the order page for its current status. Available products, prices, delivery areas, and pickup options are shown during checkout.',
      },
      {
        heading: 'Payments',
        body: 'Choose an available payment method at checkout. Cash on delivery is for delivery orders; pay-at-store is for pickup orders. The order page shows the amount due and payment status.',
      },
      {
        heading: 'Cancellations',
        body: 'Unpaid orders can be cancelled while pending, confirmed, or processing. Orders marked paid, ready for pickup, shipped, out for delivery, or delivered cannot be cancelled in the app. Use the Cancel Order button where available, or contact the shop for help.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: 'September 26, 2026',
    sections: [
      {
        heading: 'Data We Collect',
        body: 'The service stores account and sign-in details, phone or email contact details, saved addresses, cart and wishlist items, orders, payment method and status, order notes, and support inquiries. Technical records such as network addresses, browser information, and error reports help operate and protect the service.',
      },
      {
        heading: 'How Data Is Used',
        body: 'Information is used to sign you in, process orders, arrange pickup or delivery, respond to questions, and maintain order and payment records. Your browser stores shopping session information and access keys for guest orders. Keep access to the browser you used to place a guest order.',
      },
      {
        heading: 'Data Sharing',
        body: 'Shop staff access customer and order information to handle orders and support requests. Platform administrators and service providers process information to run the service, including sign-in, hosting, and storage. The sign-in provider also processes phone numbers for spam and abuse prevention.',
      },
      {
        heading: 'Questions and Corrections',
        body: 'You can edit your profile and saved addresses in your account. Contact the shop with questions about stored information or to request a correction or deletion. Removing a saved address does not change the details of an order already placed.',
      },
    ],
  },
  refund: {
    title: 'Refund and Return Policy',
    updated: 'September 26, 2026',
    sections: [
      {
        heading: 'Returns',
        body: 'Contact the shop before returning an item. Ask the shop about eligibility and the next steps for your product; return terms may differ by product and shop.',
      },
      {
        heading: 'Refunds',
        body: 'Refund requests are handled directly by the shop. Contact the shop to discuss a paid order, any agreed refund, and how it will be returned. The app does not issue refunds automatically.',
      },
      {
        heading: 'Support',
        body: 'Contact the shop with your order number and the reason for your return or refund request.',
      },
    ],
  },
};

export function isPolicyKey(value: string): value is PolicyKey {
  return value === 'terms' || value === 'privacy' || value === 'refund';
}
