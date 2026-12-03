'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Check, Minus, Plus, X } from 'lucide-react';
import { cn } from '@/utils/cn';
import { formatThb } from '@/utils/format';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useScrollLock } from '@/hooks/useMobileOverlay';
import { useCart } from '@/hooks/useCart';
import { useToast } from '@/hooks/useToast';
import { useVatConfig } from '@/hooks/useVatConfig';
import { calculateVatFromInclusive } from '@/lib/pricing';
import { ProductArt } from '@/components/product/ProductArt';

export interface QuickViewVariant {
  id: string;
  label: string;
  price: number;
  /** Tier-resolved price (server) — what this customer actually pays. */
  effectivePrice: number;
  stock: number;
  promotion?: { name: string; originalPriceThb: number; discountedPriceThb: number; expiresAt: string | null } | undefined;
}

export interface QuickViewProduct {
  name: string;
  slug: string;
  imageUrl?: string | null | undefined;
  categoryName: string;
  variants: QuickViewVariant[];
}

type AddState = 'idle' | 'pending' | 'added';

export interface QuickViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: QuickViewProduct;
}

/**
 * Quick view: pick a denomination and quantity without leaving the grid.
 * Clay modal — focus-trapped, Escape/backdrop close, reduced-motion respected.
 * Add-to-cart payload mirrors ProductDetailClient so items merge cleanly.
 */
export function QuickViewModal({
  isOpen,
  onClose,
  product,
}: QuickViewModalProps): React.JSX.Element {
  const { addItem } = useCart();
  const vatConfig = useVatConfig();
  const { toast } = useToast();
  const modalRef = useFocusTrap(isOpen);
  // iOS ignores body overflow: pin the page behind the modal instead, so a
  // drag on the dimmed area cannot rubber-band the catalogue away.
  useScrollLock(isOpen);
  const available = product.variants.filter((v) => v.stock > 0);
  const [selectedId, setSelectedId] = useState<string | null>(available[0]?.id ?? null);
  const [quantity, setQuantity] = useState(1);
  const [addState, setAddState] = useState<AddState>('idle');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Reset selection when a different product opens
  useEffect(() => {
    if (isOpen) {
      setSelectedId(product.variants.find((v) => v.stock > 0)?.id ?? null);
      setQuantity(1);
      setAddState('idle');
    }
  }, [isOpen, product.slug, product.variants]);

  // Escape closes + body scroll lock (through the 250ms fade-out)
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (isOpen) setClosing(false);
  }, [isOpen]);

  const requestClose = useCallback((): void => {
    setClosing((was) => {
      if (was) return was;
      setTimeout(onClose, 250);
      return true;
    });
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, requestClose]);

  // Clear pending timers on unmount
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  const selected = product.variants.find((v) => v.id === selectedId) ?? null;
  const maxQty = selected ? Math.min(10, selected.stock) : 1;

  const handleAdd = useCallback(() => {
    if (!selected || addState !== 'idle') return;
    setAddState('pending');
    timers.current.push(
      setTimeout(() => {
        addItem(
          {
            id: `cart-${selected.id}-${Date.now()}`,
            variantId: selected.id,
            skuCode: `${product.slug}-${selected.id}`,
            productNameTh: product.name,
            productNameEn: product.name,
            productSlug: product.slug,
            variantLabel: selected.label !== 'default' ? selected.label : 'แพ็กเกจมาตรฐาน',
            thumbnailUrl: product.imageUrl ?? null,
            denominationThb: selected.effectivePrice,
            unitPriceThb: selected.promotion?.discountedPriceThb ?? selected.effectivePrice,
            ...(selected.promotion ? {
              originalUnitPriceThb: selected.promotion.originalPriceThb,
              promotionName: selected.promotion.name,
              promotionExpiresAt: selected.promotion.expiresAt,
            } : {}),
            vatAmountThb: calculateVatFromInclusive(selected.promotion?.discountedPriceThb ?? selected.effectivePrice, vatConfig),
            inStock: true,
            availableQuantity: selected.stock,
            maxQuantity: Math.min(10, selected.stock),
          },
          quantity,
        );
        setAddState('added');
        toast.success('เพิ่มลงตะกร้าแล้ว', {
          message: `${product.name} × ${quantity}`,
          duration: 2600,
          variant: 'cart',
        });
        timers.current.push(setTimeout(requestClose, 900));
      }, 450),
    );
  }, [selected, addState, addItem, product, quantity, requestClose, toast, vatConfig]);

  if (!isOpen) return <></>;

  // Portal out of the card grid: ancestors like ScrollReveal keep a
  // transform/will-change that would otherwise trap these `fixed` layers
  // inside the section box instead of the viewport. isOpen is only ever
  // true after client interaction, so document.body always exists here.
  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className={cn(
          'fixed inset-0 z-[80] bg-clay-950/50 backdrop-blur-sm',
          closing ? 'animate-toast-exit' : 'drawer-fade-in-once',
        )}
        onClick={requestClose}
        aria-hidden="true"
      />

      {/* Modal */}
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label={`เลือกราคา ${product.name}`}
        className="fixed left-1/2 top-1/2 z-[90] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2"
      >
        <div
          className={cn(
            // Tall variant lists must scroll inside the sheet: centred in the
            // viewport with no cap, the add button could sit off-screen on a
            // short phone once a product had many denominations.
            'clay-card nk-scroll max-h-[85dvh] overflow-y-auto overscroll-contain rounded-2xl p-5',
            closing ? 'animate-modal-exit' : 'animate-modal-enter',
          )}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="shadow-inset-sm flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-sunken">
                {product.imageUrl ? (
// eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images or inline QR; next/image optimizer has no remote pattern for these hosts
                  <img src={product.imageUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <ProductArt name={product.name} className="h-3/4 w-3/4" sizes="56px" />
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-fg-brand">{product.categoryName}</p>
                <h2 className="text-sm font-semibold text-fg">{product.name}</h2>
              </div>
            </div>
            <button
              onClick={requestClose}
              className="clay-btn transition-smart flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-muted duration-fast hover:bg-surface-sunken hover:text-fg-secondary active:scale-95"
              aria-label="ปิดหน้าต่างเลือกราคา"
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>

          {/* Variant picker */}
          <div className="mt-4">
            <h3 className="mb-2 text-xs font-semibold text-fg-secondary">เลือกราคา</h3>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((variant) => {
                const isSelected = variant.id === selectedId;
                const isOut = variant.stock === 0;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={isOut || addState !== 'idle'}
                    onClick={() => {
                      setSelectedId(variant.id);
                      setQuantity(1);
                    }}
                    aria-pressed={isSelected}
                    className={cn(
                      'clay-btn transition-smart inline-flex min-h-[44px] items-center rounded-full px-3.5 py-2 text-xs font-semibold duration-fast ease-ease-out',
                      isSelected
                        ? 'bg-surface-brand text-fg-inverse shadow-clay-brand'
                        : 'bg-surface-elevated text-fg-secondary shadow-clay-xs hover:-translate-y-0.5 hover:text-fg-brand active:scale-95',
                      isOut && 'cursor-not-allowed line-through opacity-45',
                    )}
                  >
                    {variant.label || formatThb(variant.effectivePrice)}
                    {variant.promotion ? (
                      <span className="ml-1.5 opacity-80">
                        <del>{formatThb(variant.promotion.originalPriceThb)}</del> {formatThb(variant.promotion.discountedPriceThb)}
                      </span>
                    ) : <span className="ml-1.5 opacity-80">{formatThb(variant.effectivePrice)}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {selected?.promotion && (
            <p className="mt-2 text-xs font-semibold text-fg-brand-strong">
              โปรโมชั่น: {selected.promotion.name}
              {selected.promotion.expiresAt ? ` · ถึง ${new Date(selected.promotion.expiresAt).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok' })}` : ''}
            </p>
          )}

          {/* Quantity stepper */}
          <div className="mt-4 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-fg-secondary">จำนวน</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1 || addState !== 'idle'}
                className="clay-btn transition-smart flex h-11 w-11 items-center justify-center rounded-full bg-surface-elevated text-fg-secondary shadow-clay-xs hover:text-fg-brand active:scale-90 disabled:opacity-40"
                aria-label="ลดจำนวน"
              >
                <Minus size={14} />
              </button>
              <span className="w-8 text-center text-sm font-bold text-fg" aria-live="polite">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                disabled={quantity >= maxQty || addState !== 'idle'}
                className="clay-btn transition-smart flex h-11 w-11 items-center justify-center rounded-full bg-surface-elevated text-fg-secondary shadow-clay-xs hover:text-fg-brand active:scale-90 disabled:opacity-40"
                aria-label="เพิ่มจำนวน"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {/* Total + add button */}
          <div className="mt-5 flex items-center justify-between gap-3 border-t border-line-subtle pt-4">
            <div>
              <span className="text-[11px] text-fg-muted">รวม</span>
              <p className="text-lg font-bold text-fg-brand">
                {selected ? formatThb((selected.promotion?.discountedPriceThb ?? selected.effectivePrice) * quantity) : '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleAdd}
              disabled={!selected || addState !== 'idle'}
              className={cn(
                'clay-btn transition-smart inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-semibold duration-interactive ease-ease-out',
                addState === 'added'
                  ? 'bg-jade-500 text-white shadow-clay-sm'
                  : 'bg-surface-brand text-fg-inverse shadow-clay-brand hover:scale-[1.03] hover:shadow-clay-lg active:scale-[0.96] active:shadow-clay-press',
                addState === 'pending' && 'cursor-wait opacity-90',
              )}
            >
              {addState === 'pending' ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  กำลังเพิ่ม…
                </>
              ) : addState === 'added' ? (
                <>
                  <Check size={16} strokeWidth={2.5} />
                  เพิ่มแล้ว
                </>
              ) : (
                'ใส่ตะกร้า'
              )}
            </button>
          </div>

          {/* Detail-page link */}
          <Link
            href={`/product/${product.slug}`}
            onClick={requestClose}
            className="mt-3 block text-center text-xs font-medium text-fg-muted underline-offset-2 hover:text-fg-brand hover:underline"
          >
            ดูรายละเอียดสินค้าเต็ม →
          </Link>
        </div>
      </div>
    </>,
    document.body,
  );
}
