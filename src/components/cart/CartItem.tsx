'use client';

import { Trash2, AlertTriangle } from 'lucide-react';
import { cn } from '@/utils/cn';
import { formatThb } from '@/lib/pricing';
import { QuantitySelector } from './QuantitySelector';
import { ProductArt } from '@/components/product/ProductArt';

export interface CartItemProps {
  item: {
    id: string;
    variantId: string;
    productNameTh: string;
    variantLabel?: string;
    denominationThb: number;
    thumbnailUrl: string | null;
    unitPriceThb: number;
    originalUnitPriceThb?: number;
    promotionName?: string;
    quantity: number;
    inStock: boolean;
    maxQuantity: number;
  };
  onUpdateQty: (qty: number) => void;
  onRemove: () => void;
}

/**
 * 05-components.md §4.3 — Cart Item.
 * Shows thumbnail, name, price, quantity controls, and remove button.
 */
export function CartItem({ item, onUpdateQty, onRemove }: CartItemProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex gap-3 rounded-md border p-3 transition-colors',
        item.inStock
          ? 'border-line-subtle bg-surface-elevated'
          : 'border-crimson-700/50 bg-crimson-900/10',
      )}
    >
      {/* Thumbnail */}
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded bg-surface">
        {item.thumbnailUrl ? (
// eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images or inline QR; next/image optimizer has no remote pattern for these hosts
          <img
            src={item.thumbnailUrl}
            alt={item.productNameTh}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <ProductArt name={item.productNameTh} className="h-3/4 w-3/4" sizes="48px" />
        )}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-fg">{item.productNameTh}</p>
            {/* The package the customer actually picked. Without it a cart
                holding three variants of one product read as three identical
                rows (client feedback 2026-11-13). */}
            {item.variantLabel && (
              <p className="truncate text-xs text-fg-muted">{item.variantLabel}</p>
            )}
            <p className="text-xs text-fg-placeholder">
              {item.originalUnitPriceThb && item.originalUnitPriceThb > item.unitPriceThb && (
                <del className="mr-1">{formatThb(item.originalUnitPriceThb)}</del>
              )}
              {formatThb(item.unitPriceThb)}
            </p>
            {item.promotionName && <p className="text-[10px] font-semibold text-fg-brand-strong">โปรโมชั่น: {item.promotionName}</p>}
          </div>
          <button
            onClick={onRemove}
            className="hover:bg-error flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-placeholder transition-colors hover:text-fg-error"
            aria-label={`ลบ ${item.productNameTh}`}
          >
            <Trash2 size={16} strokeWidth={1.5} />
          </button>
        </div>

        {/* Out of stock warning */}
        {!item.inStock && (
          <div className="mt-1 flex items-center gap-1 text-xs text-fg-error">
            <AlertTriangle size={12} />
            <span>สินค้าหมดแล้ว</span>
          </div>
        )}

        {/* Quantity + Line total */}
        <div className="mt-2 flex items-center justify-between">
          <QuantitySelector
            value={item.quantity}
            min={1}
            max={item.maxQuantity}
            onChange={onUpdateQty}
            disabled={!item.inStock}
          />
          <span className="text-sm font-semibold text-fg-brand">
            {formatThb(item.unitPriceThb * item.quantity)}
          </span>
        </div>
      </div>
    </div>
  );
}
