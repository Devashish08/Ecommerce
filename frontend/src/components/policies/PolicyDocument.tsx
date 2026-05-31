import type { PolicyContent } from '@/lib/policies';

interface PolicyDocumentProps {
  content: PolicyContent;
  scopeLabel?: string;
}

export function PolicyDocument({ content, scopeLabel }: PolicyDocumentProps) {
  return (
    <div className="container mx-auto max-w-3xl px-4 py-10">
      <div className="space-y-2">
        {scopeLabel && <p className="text-sm text-muted-foreground">{scopeLabel}</p>}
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
