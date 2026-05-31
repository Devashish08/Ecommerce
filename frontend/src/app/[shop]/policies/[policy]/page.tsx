import { notFound } from 'next/navigation';

interface PolicyPageProps {
  params: Promise<{ shop: string; policy: string }>;
}

const policyContent = {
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

export default async function PolicyPage({ params }: PolicyPageProps) {
  const { shop, policy } = await params;
  const content = policyContent[policy as keyof typeof policyContent];

  if (!content) {
    notFound();
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">/{shop}</p>
        <h1 className="text-3xl font-bold tracking-tight">{content.title}</h1>
        <p className="text-sm text-muted-foreground">Last updated: {content.updated}</p>
      </div>

      <div className="mt-8 space-y-8">
        {content.sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h2 className="text-xl font-semibold">{section.heading}</h2>
            <p className="leading-7 text-muted-foreground">{section.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
