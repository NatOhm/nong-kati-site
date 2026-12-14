import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { serializeJsonLd } from '@/components/data-display/StructuredData';
import { cn } from '@/utils/cn';
import { publicOrigin } from '@/lib/siteConfig';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

/**
 * 05-components.md §10.4 — Breadcrumb navigation with JSON-LD structured data.
 * Per 14-seo.md §5, includes BreadcrumbList schema.
 */
export function Breadcrumb({ items, className }: BreadcrumbProps): React.JSX.Element {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      ...(item.href ? { item: `${publicOrigin()}${item.href}` } : {}),
    })),
  };

  // Package C kept the shipped accessible name: `Schema.org breadcrumb` is what
  // a screen reader announces AND what e2e/touch-targets.spec.ts measures, so
  // the <li>/aria-hidden fix below changes the structure, not the name.
  return (
    <nav aria-label="Schema.org breadcrumb" className={className}>
      {/* CRITICAL-1 (production review): every inline JSON-LD block MUST go
          through serializeJsonLd — a bare JSON.stringify lets a stored
          `</script>` in category/label names terminate the element and
          execute on the public origin. See StructuredData.tsx. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <ol className="flex items-center gap-1 text-sm">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          {/* Package C: the separator used to be a direct child of <ol> (a
              bare <svg> between the <li>s), which made the list invalid HTML
              and let screen readers announce items out of order. Each crumb and
              its leading chevron now live in ONE <li>, so the list is a real
              ordered list of crumbs — the visual order is unchanged. */}
          return (
            <li key={index} className="flex items-center gap-1">
              {index > 0 && (
                <ChevronRight
                  size={14}
                  className="shrink-0 text-fg-placeholder"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              )}
              {/* The last crumb stays plain text with NO `aria-current`:
                  the page's own navigation already announces "you are here"
                  (the active category chip / nav item), and two current
                  markers on one page is the ambiguity the a11y gate forbids. */}
              {isLast || !item.href ? (
                <span className="text-fg-muted">{item.label}</span>
              ) : (
                <Link
                  href={item.href}
                  className="-my-3 inline-flex min-h-[44px] items-center px-0.5 text-fg-placeholder transition-colors hover:text-fg-brand"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
