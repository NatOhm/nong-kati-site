'use client';

import { cn } from '@/utils/cn';

export interface ProductGridProps {
  children: React.ReactNode;
  columns?: 2 | 3 | 4 | 5;
  className?: string;
}

/**
 * Responsive product grid container.
 * Mobile: 2 columns. Tablet: 3 columns. Desktop: configurable (default 4).
 *
 * NK 2.0 adds `5`: the reference's featured row is five cards at 1200px+, so
 * the homepage asks for it while every other surface keeps its 4-up grid. The
 * 5-up step starts at `xl` (1280) because five 190px cards plus gutters need
 * the full 1200px content width; `lg` keeps 4 and `md` 3, so nothing pinches.
 */
export function ProductGrid({
  children,
  columns = 4,
  className,
}: ProductGridProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'grid gap-3',
        'grid-cols-2',
        columns >= 3 && 'md:grid-cols-3',
        columns >= 4 && 'lg:grid-cols-4',
        columns >= 5 && 'xl:grid-cols-5',
        className,
      )}
    >
      {children}
    </div>
  );
}
