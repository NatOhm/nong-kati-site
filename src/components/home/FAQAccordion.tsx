'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/utils/cn';
import { HomeArt } from '@/components/brand/HomeArt';
import { HomeThemeLettering } from '@/components/brand/HomeScene';
import { BrandImage } from '@/components/brand/BrandImage';
import { sanitizeFaqHtml } from '@/lib/faqRichText';
import type { FaqItem } from '@/lib/faqSettings';

/**
 * Public FAQ accordion — the left column of the farewell band in the NK 2.0
 * reference composition.
 *
 * Rows are fetched server-side by the force-dynamic homepage (getFaqSettings)
 * and passed in as props, so visitors never call the permission-gated admin
 * endpoint. Answers are sanitized rich text (bold/links) rendered through
 * dangerouslySetInnerHTML after allowlisting.
 *
 * The heading is the approved GT-09 lettering with its own gold crown; the Thai
 * words stay as a hidden `<h2>` so the section keeps a real heading for search
 * engines, screen readers and the accordion's document outline.
 */
function FaqHeading(): React.JSX.Element {
  return (
    <div className="mb-3 flex items-center gap-1.5 md:mb-4">
      <HomeArt asset="section-gold-crown" className="h-5 w-5 shrink-0 md:h-7 md:w-7" />
      <HomeThemeLettering light="gt-09-faq" dark="gt-09-faq-night-cream" className="h-6 md:h-8" />
      <h2 className="sr-only">คำถามที่พบบ่อย</h2>
    </div>
  );
}

export function FAQAccordion({ items }: { items: FaqItem[] }): React.JSX.Element {
  if (items.length === 0) {
    return (
      <div>
        <FaqHeading />
        {/* Empty state: the resting pose belongs where there is nothing to
            read, and the acorn keeps the brand language on a blank card. */}
        <div className="clay-card flex max-w-2xl flex-col items-center gap-3 rounded-2xl border border-line-subtle bg-surface p-6 text-center text-sm text-fg-placeholder">
          <BrandImage asset="sleep" className="h-24 w-auto sm:h-28" sizes="(min-width: 640px) 112px, 96px" />
          <span className="flex items-center gap-1.5">
            <BrandImage asset="decor-vol2-01" className="h-5 w-5" sizes="20px" />
            ยังไม่มีคำถาม
          </span>
        </div>
      </div>
    );
  }

  return (
    <div>
      <FaqHeading />
      <div className="nk-faq-card clay-card overflow-hidden rounded-2xl border border-line-subtle bg-surface">
        {items.map((item, i) => (
          <FAQItem
            key={`${item.question}-${i}`}
            id={`faq-${i + 1}`}
            q={item.question}
            a={item.answer}
          />
        ))}
      </div>
    </div>
  );
}

function FAQItem({ q, a, id }: { q: string; a: string; id: string }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="border-b border-line-subtle last:border-b-0">
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-controls={`${id}-answer`}
        className="flex min-h-[44px] w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-surface"
      >
        <span className="nk-t-faq pr-4 text-sm font-medium text-fg-secondary">{q}</span>
        {isOpen ? (
          <ChevronUp size={18} className="shrink-0 text-fg-brand" />
        ) : (
          <ChevronDown size={18} className="shrink-0 text-fg-placeholder" />
        )}
      </button>
      {/* Hidden answers stay out of the accessibility tree (audit #10). */}
      <div
        id={`${id}-answer`}
        hidden={!isOpen}
        className={cn(
          'transition-smart overflow-hidden duration-300',
          isOpen ? 'max-h-96' : 'max-h-0',
        )}
      >
        <div
          className="nk-t-body prose prose-sm max-w-none px-4 pb-4 leading-relaxed text-fg-muted"
          dangerouslySetInnerHTML={{ __html: sanitizeFaqHtml(a) }}
        />
      </div>
    </div>
  );
}
