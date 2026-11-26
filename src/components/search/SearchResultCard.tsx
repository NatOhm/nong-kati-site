'use client';

import Link from 'next/link';
import { cn } from '@/utils/cn';
import { ProductArt } from '@/components/product/ProductArt';

export interface SearchResultCardProps {
  name: string;
  slug: string;
  categoryName: string;
  imageUrl?: string;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  className?: string;
}

/**
 * Individual search result item — links to product detail page.
 */
export function SearchResultCard({
  name,
  slug,
  categoryName,
  imageUrl,
  onClick,
  className,
}: SearchResultCardProps): React.JSX.Element {
  return (
    <Link
      href={`/product/${slug}`}
      {...(onClick ? { onClick } : {})}
      className={cn(
        'flex items-center gap-3 rounded-md px-3 py-2 transition-colors hover:bg-surface',
        className,
      )}
    >
      {/* Thumbnail */}
      <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-surface">
        {imageUrl ? (
// eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images or inline QR; next/image optimizer has no remote pattern for these hosts
          <img src={imageUrl} alt={name} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <ProductArt name={name} className="h-3/4 w-3/4" sizes="40px" />
        )}
      </div>

      {/* Text */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-fg">{name}</p>
        <p className="truncate text-xs text-fg-placeholder">{categoryName}</p>
      </div>
    </Link>
  );
}
