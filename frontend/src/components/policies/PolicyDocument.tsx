import { useTranslations } from 'next-intl';
import type { PolicyContent } from '@/lib/policies';

interface PolicyDocumentProps {
  content: PolicyContent;
  scopeLabel?: string;
  // What one shop adds to the general policy, in the shop's own words.
  shopNote?: { shop: string; text: string };
}

export function PolicyDocument({ content, scopeLabel, shopNote }: PolicyDocumentProps) {
  const t = useTranslations('Policies');

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10">
      <div className="space-y-2">
        {scopeLabel && <p className="text-sm text-muted-foreground">{scopeLabel}</p>}
        <h1 className="text-3xl font-bold tracking-tight">{content.title}</h1>
        <p className="text-sm text-muted-foreground">{t('lastUpdated', { date: content.updated })}</p>
      </div>

      {shopNote && (
        <section className="mt-8 space-y-2 rounded-lg border border-info/25 bg-info-soft p-4">
          <h2 className="text-lg font-semibold">{t('shopNoteHeading', { shop: shopNote.shop })}</h2>
          <p className="whitespace-pre-line leading-7">{shopNote.text}</p>
        </section>
      )}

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
