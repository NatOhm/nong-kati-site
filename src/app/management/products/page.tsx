'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  Search,
  Edit2,
  X,
  Loader2,
  Trash2,
  ImagePlus,
  Star,
  CheckCircle2,
  AlertTriangle,
  FileUp,
  BadgePercent,
  PackagePlus,
  Eye,
  EyeOff,
  Zap,
  Copy,
  Layers,
  History,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  CardState,
  DataTable,
  RowDensityToggle,
  TableRowState,
  useTableDensity,
} from '@/components/admin/DataTable';
import { RowActionMenu, type RowAction } from '@/components/admin/RowActionMenu';
import { useCompactViewport } from '@/components/admin/useCompactViewport';
import { useAdminIdentity } from '@/components/layout/useAdminIdentity';
import { ROLE_PERMISSIONS } from '@/types/auth';
import { ListToolbar } from '@/components/admin/ListToolbar';
import { ActiveToggle } from '@/components/admin/ActiveToggle';
import { DeleteConfirmDialog, useDeleteFlow } from '@/components/feedback/DeleteConfirmDialog';
import { adminFetch } from '@/lib/adminSession';
import { adminDeleteProductPermanent } from '@/api/adminCatalog';
import { PRODUCT_SHORT_DESCRIPTION_MAX } from '@/lib/ogShareSettings';
import { cn } from '@/utils/cn';
import { ImportDialog } from './ImportDialog';
import { BulkPricingDialog } from './BulkPricingDialog';
import { BulkStockDialog } from './BulkStockDialog';
import { VariantCodesDialog } from '../inventory/VariantCodesDialog';
import { safeJson } from '@/lib/json';
import { sumAvailability } from '@/lib/availability';
/**
 * Admin Products Management — real CRUD over the Prisma catalog.
 * List, search, create, edit (info + image + variants), archive,
 * bulk publish/unpublish, and per-product bulk stock paste.
 */

interface AdminVariant {
  id: string;
  label: string;
  price: number;
  cost: number | null;
  memberPrice: number | null;
  dealerPrice: number | null;
  /** Nominal stock — the number inline-edited below. */
  stock: number;
  /** PIX-I01 read-model (additive; see src/lib/availability.ts). */
  codesAvailable: number;
  nominalStock: number;
  readyInventory: number;
  baseSellable: number;
  pendingUnpaidDemand: number;
  estimatedAvailable: number;
  isActive: boolean;
  sortOrder: number;
  /** Last write time — Quick Edit sends it back as a compare-and-swap token. */
  updatedAt: string;
}

interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  /** Link-preview copy — og:description when someone shares the product link. */
  shortDescription: string | null;
  imageUrl: string | null;
  categoryId: string;
  categoryName: string;
  isActive: boolean;
  isFeatured: boolean;
  tags: { id: string; name: string; slug: string }[];
  variants: AdminVariant[];
  createdAt: string;
}

interface CategoryOption {
  id: string;
  name: string;
}

interface TagOption {
  id: string;
  name: string;
}

interface DraftVariant {
  key: number;
  /** Row id for variants that already exist — PUT reconciles by id, so
   *  saving never re-creates (and multiplies) existing options. */
  id?: string;
  label: string;
  price: string;
  cost: string;
  memberPrice: string;
  dealerPrice: string;
  stock: string;
  isActive: boolean;
}

/** Server save-error codes → Thai (client feedback 19 Oct: raw "HTTP 500"). */
const SAVE_ERR_TH: Record<string, string> = {
  UNAUTHENTICATED: 'เซสชันหมดอายุ — กรุณาล็อกอินใหม่อีกครั้ง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์แก้ไขสินค้า',
  NAME_REQUIRED: 'กรุณากรอกชื่อสินค้า',
  CATEGORY_REQUIRED: 'กรุณาเลือกหมวดหมู่',
  CATEGORY_NOT_FOUND: 'หมวดหมู่ที่เลือกไม่มีอยู่แล้ว — รีเฟรชหน้าแล้วลองใหม่',
  VARIANTS_REQUIRED: 'ต้องมีตัวเลือกอย่างน้อย 1 รายการ',
  INVALID_VARIANT: 'ข้อมูลตัวเลือกไม่ถูกต้อง — ตรวจชื่อ ราคา และสต๊อก',
  VARIANT_NOT_FOUND:
    'ตัวเลือกบางรายการถูกเปลี่ยนไปแล้ว — ปิดหน้านี้แล้วเปิดใหม่เพื่อดึงข้อมูลล่าสุด',
  VARIANT_UPDATE_FAILED: 'บันทึกตัวเลือกไม่สำเร็จ — ลองอีกครั้ง หรือติดต่อฝ่ายสนับสนุน',
  TAG_NOT_FOUND: 'แท็กที่เลือกถูกลบไปแล้ว — ลองใหม่อีกครั้ง',
  SKU_TAKEN: 'รหัส SKU นี้ถูกใช้ไปแล้ว',
  INVALID_SKU: 'รหัส SKU ต้องไม่ยาวเกิน 100 ตัวอักษร',
  TOO_MANY_VARIANTS: 'แพ็กเกจต้องไม่เกิน 50 รายการต่อสินค้า',
  STALE_VARIANT: 'แพ็กเกจนี้ถูกแก้ไขจากที่อื่นแล้ว — โหลดใหม่ก่อนบันทึก',
  NOTHING_TO_UPDATE: 'ยังไม่มีการเปลี่ยนแปลงให้บันทึก',
  SLUG_TAKEN: 'ชื่อลิงก์ (slug) ซ้ำ — ลองเปลี่ยนชื่อสินค้าเล็กน้อยแล้วบันทึกอีกครั้ง',
  SLUG_CONFLICT: 'คัดลอกไม่สำเร็จ — มีสินค้าชื่อลิงก์เดียวกันอยู่แล้ว ลองเปลี่ยนชื่อต้นฉบับก่อน',
  UPDATE_FAILED: 'บันทึกไม่สำเร็จ — ลองอีกครั้ง หรือติดต่อฝ่ายสนับสนุน',
  DUPLICATE_FAILED: 'คัดลอกสินค้าไม่สำเร็จ — ลองอีกครั้ง',
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Exact counts for the permanent-delete dialog body: variants + unsold codes. */
function deleteDialogDescription(product: AdminProduct): string {
  // Available codes, not nominal stock: the dialog is about deleting
  // deliverable accounts, and the typed stock number was never that count.
  const codes = product.variants.reduce((sum, v) => sum + v.codesAvailable, 0);
  const counts = [
    product.variants.length > 0 ? `ตัวเลือก ${product.variants.length} รายการ` : null,
    codes > 0 ? `รหัสที่ยังไม่ได้ขาย ${codes} รหัส` : null,
  ]
    .filter(Boolean)
    .join(' และ');
  const scope = counts ? `${counts} ` : 'สินค้าและรหัสที่ยังไม่ได้ขาย ';
  return `${scope}จะถูกลบอย่างถาวร ไม่สามารถกู้คืนได้ — แต่ประวัติออเดอร์และยอดขายจะถูกเก็บไว้ครบ`;
}

let draftKey = 1;
function newDraftVariant(): DraftVariant {
  draftKey += 1;
  return {
    key: draftKey,
    label: '',
    price: '',
    cost: '',
    memberPrice: '',
    dealerPrice: '',
    stock: '0',
    isActive: true,
  };
}

export default function AdminProductsPage(): React.JSX.Element {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [allTags, setAllTags] = useState<TagOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { density, toggle: toggleDensity } = useTableDensity();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<string>('all');

  const [editing, setEditing] = useState<AdminProduct | 'new' | null>(null);
  /** Quick Add — name + repeatable package rows, nothing else. */
  const [quickAdd, setQuickAdd] = useState(false);
  /** Quick Edit — one product's packages, PATCH, never destructive. */
  const [quickEdit, setQuickEdit] = useState<AdminProduct | null>(null);
  const [duplicating, setDuplicating] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [bulkPricing, setBulkPricing] = useState(false);
  const [stockTarget, setStockTarget] = useState<AdminProduct | null>(null);
  /**
   * Which stored-account list the eye opened. The products page is where staff
   * actually work — they press buttons here, not on the inventory page — so
   * the reveal has to be reachable from HERE or it does not exist for them
   * (client report 2026-10-05: "where do i press to see it").
   */
  const [codesTarget, setCodesTarget] = useState<{
    variantId: string;
    variantLabel: string;
    productName: string;
  } | null>(null);

  /** Cap the admin-table variant-chip wall for very long variant lists.
   *  The raw list is still fully available in the detail/edit screen and the
   *  stored-account reveal; this only changes the compact in-row presentation
   *  so the table stays scannable. */
  const VARIANT_CHIP_PREVIEW = 4;
  function variantChipsFor(product: AdminProduct): React.ReactNode {
    // Browsing stored accounts is inventory:read; the per-package chips are a
    // shortcut into that browser, so they must follow the same permission.
    if (!canReadInventory) return null;
    const v = product.variants;
    if (v.length === 0) return null;
    if (v.length <= VARIANT_CHIP_PREVIEW) {
      return (
        <div className="mt-1 flex flex-wrap gap-1">
          {v.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() =>
                setCodesTarget({
                  variantId: x.id,
                  variantLabel: x.label || 'ตัวเลือกหลัก',
                  productName: product.name,
                })
              }
              aria-label={`ดูบัญชีที่เก็บไว้ ${product.name} ${x.label}`}
              title={`ดูบัญชีที่เก็บไว้ — ${x.label} (กรอก ${x.nominalStock} · พร้อม ${x.readyInventory} · รอชำระ ${x.pendingUnpaidDemand} · ประมาณ ${x.estimatedAvailable})`}
              className="inline-flex min-h-[24px] items-center gap-1 rounded-md border border-line-subtle bg-surface px-1.5 py-0.5 text-[11px] text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand"
            >
              <Eye size={12} />
              <span className="max-w-[9rem] truncate">{x.label || 'บัญชี'}</span>
              <span className="font-mono text-fg-placeholder">≈{x.estimatedAvailable}</span>
            </button>
          ))}
        </div>
      );
    }
    const shown = v.slice(0, VARIANT_CHIP_PREVIEW);
    const last = shown[shown.length - 1];
    const remaining = v.length - shown.length;
    return (
      <div className="mt-1 flex flex-wrap items-baseline gap-1">
        {shown.map((x, i) => (
          <button
            key={x.id}
            type="button"
            onClick={() =>
              setCodesTarget({
                variantId: x.id,
                variantLabel: x.label || 'ตัวเลือกหลัก',
                productName: product.name,
              })
            }
            aria-label={`ดูบัญชีที่เก็บไว้ ${product.name} ${x.label}`}
            title={`ดูบัญชีที่เก็บไว้ — ${x.label} (กรอก ${x.nominalStock} · พร้อม ${x.readyInventory} · รอชำระ ${x.pendingUnpaidDemand} · ประมาณ ${x.estimatedAvailable})`}
            className="inline-flex min-h-[24px] items-center gap-1 rounded-md border border-line-subtle bg-surface px-1.5 py-0.5 text-[11px] text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand"
          >
            <Eye size={12} />
            <span className="max-w-[9rem] truncate">{x.label || 'บัญชี'}</span>
            <span className="font-mono text-fg-placeholder">≈{x.estimatedAvailable}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            if (product.variants.length <= 1) openCodesFor(product);
            else setCodesPicker(product);
          }}
          aria-label={`ดูบัญชีที่เก็บไว้ทั้งหมด ${product.name} — เหลือ ${remaining} ตัวเลือก`}
          title={`ดูบัญชีที่เก็บไว้ทั้งหมด — เหลือ ${remaining} ตัวเลือก`}
          className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-fg-brand transition-colors hover:bg-surface-elevated"
        >
          <Eye size={12} />+{remaining}
        </button>
      </div>
    );
  }
  /**
   * A product can have several packs, and the accounts live per pack. Rather
   * than guessing which one the admin meant, ask — a chooser is one click and
   * far cheaper than opening the wrong customer's account.
   */
  const [codesPicker, setCodesPicker] = useState<AdminProduct | null>(null);

  const openCodesFor = (product: AdminProduct, variantId?: string): void => {
    const v =
      variantId !== undefined
        ? product.variants.find((x) => x.id === variantId)
        : product.variants[0];
    if (!v) return;
    setCodesPicker(null);
    setCodesTarget({
      variantId: v.id,
      variantLabel: v.label || 'ตัวเลือกหลัก',
      productName: product.name,
    });
  };
  const [bulkBusy, setBulkBusy] = useState(false);
  const [inlineBusy, setInlineBusy] = useState<string | null>(null);
  /** Phones and tablets get cards; `lg` and up keep the table (one tree). */
  const compact = useCompactViewport();
  // Client-side gating mirrors ROLE_PERMISSIONS so staff never see a control
  // that would 403. While identity loads: show everything — the server still
  // enforces every route.
  const { identity } = useAdminIdentity();
  const perms = identity ? (ROLE_PERMISSIONS[identity.role] ?? []) : null;
  const canWrite = perms ? perms.includes('products:write') : true;
  const canPublish = perms ? perms.includes('products:publish') : true;
  const canDelete = perms ? perms.includes('products:delete') : true;
  const canUpload = perms ? perms.includes('inventory:upload') : true;
  const canReadInventory = perms ? perms.includes('inventory:read') : true;
  const canReveal = perms ? perms.includes('inventory:reveal') : true;
  const canVoid = perms ? perms.includes('inventory:void') : true;
  /** One-shot notice from the last product save (e.g. variant cleanup). */
  const [notice, setNotice] = useState<string | null>(null);
  /**
   * Permanent delete: one shared flow (single-flight guard, refusal with the
   * blocking order numbers as links) — see DeleteConfirmDialog.
   */
  const productDelete = useDeleteFlow<AdminProduct>(
    (product) => adminDeleteProductPermanent(product.id),
    () => {
      void load();
    },
  );
  const deletingProduct = productDelete.busy ? productDelete.target : null;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [productsRes, catsRes, tagsRes] = await Promise.all([
        adminFetch('/api/v1/admin/products', { cache: 'no-store' }),
        adminFetch('/api/v1/admin/categories', { cache: 'no-store' }),
        adminFetch('/api/v1/admin/tags', { cache: 'no-store' }),
      ]);
      if (!productsRes.ok) {
        const data = await safeJson<{ error?: string }>(productsRes);
        throw new Error(data.error ?? `HTTP ${productsRes.status}`);
      }
      const list = (await productsRes.json()) as AdminProduct[];
      setProducts(list);
      if (catsRes.ok) {
        const cats = (await catsRes.json()) as { categories: CategoryOption[] };
        setCategories(cats.categories);
      }
      if (tagsRes.ok) {
        const t = (await tagsRes.json()) as { tags: TagOption[] };
        setAllTags(t.tags);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'โหลดสินค้าไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return products.filter((p) => {
      const matchesSearch =
        !q || p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && p.isActive) ||
        (statusFilter === 'archived' && !p.isActive);
      const matchesCategory = categoryFilter === 'all' || p.categoryId === categoryFilter;
      const matchesTag =
        tagFilter === 'all' || p.tags.some((t) => t.id === tagFilter);
      const total = sumAvailability(p.variants);
      const matchesStock =
        stockFilter === 'all' ||
        (stockFilter === 'low' && total.readyInventory < 5) ||
        (stockFilter === 'out' && total.readyInventory === 0) ||
        (stockFilter === 'unknown' && p.variants.some((v) => v.cost === null));
      return matchesSearch && matchesStatus && matchesCategory && matchesTag && matchesStock;
    });
  }, [products, searchQuery, statusFilter, categoryFilter, tagFilter, stockFilter]);

  function handleSaved(savedNotice?: string | null) {
    setEditing(null);
    setNotice(savedNotice ?? null);
    void load();
  }

  async function bulkPublish(value: boolean): Promise<void> {
    if (
      !confirm(
        value
          ? 'เผยแพร่สินค้าทุกชิ้นที่ถูกซ่อนอยู่?'
          : 'ซ่อนสินค้าทุกชิ้นจากหน้าเว็บ? ลูกค้าจะไม่เห็นสินค้าใด ๆ จนกว่าจะเผยแพร่อีกครั้ง',
      )
    )
      return;
    setBulkBusy(true);
    try {
      const res = await adminFetch('/api/v1/admin/products/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      });
      if (res.ok) void load();
    } finally {
      setBulkBusy(false);
    }
  }

  async function togglePublish(p: AdminProduct): Promise<void> {
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, isActive: !p.isActive } : x)));
    const res = await adminFetch(`/api/v1/admin/products/${p.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !p.isActive }),
    });
    if (!res.ok) void load();
  }

  /**
   * Copy a product as a draft with ZERO inventory. The server copies catalogue
   * structure only (no codes, batches, stock moves or history), so this only
   * has to report what came back.
   */
  async function duplicateProduct(p: AdminProduct): Promise<void> {
    setDuplicating(p.id);
    setNotice(null);
    try {
      const res = await adminFetch(`/api/v1/admin/products/${p.id}/duplicate`, {
        method: 'POST',
      });
      const data = await safeJson<{
        variants?: unknown[];
        error?: string;
      }>(res);
      if (!res.ok) {
        setNotice(SAVE_ERR_TH[data.error ?? ''] ?? `คัดลอกไม่สำเร็จ (${data.error ?? res.status})`);
        return;
      }
      setNotice(
        `คัดลอก “${p.name}” เป็นฉบับร่างแล้ว — ${data.variants?.length ?? 0} แพ็กเกจ · สต๊อกเริ่มที่ 0 · ยังไม่แสดงบนหน้าเว็บ`,
      );
      void load();
    } finally {
      setDuplicating(null);
    }
  }

  /** Inline cell edit — commits to PATCH /api/v1/admin/variants/[id] on blur/Enter. */
  async function inlineEdit(
    product: AdminProduct,
    variantId: string,
    field: 'price' | 'cost' | 'stock' | 'memberPrice' | 'dealerPrice',
    raw: string,
  ): Promise<void> {
    const v = product.variants.find((x) => x.id === variantId);
    if (!v) return;
    const current =
      field === 'cost'
        ? v.cost
        : field === 'memberPrice'
          ? v.memberPrice
          : field === 'dealerPrice'
            ? v.dealerPrice
            : v[field];
    const parsed = raw.trim() === '' ? null : Number(raw);
    if (raw.trim() !== '' && !Number.isFinite(parsed)) return;
    if (parsed === current) return;
    const key = `${variantId}:${field}`;
    setInlineBusy(key);
    try {
      const res = await adminFetch(`/api/v1/admin/variants/${variantId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: parsed }),
      });
      if (res.ok) {
        const updated = (await res.json()) as Partial<AdminVariant>;
        setProducts((prev) =>
          prev.map((p) =>
            p.id !== product.id
              ? p
              : {
                  ...p,
                  variants: p.variants.map((x) => (x.id === variantId ? { ...x, ...updated } : x)),
                },
          ),
        );
      } else {
        void load();
      }
    } finally {
      setInlineBusy(null);
    }
  }

  /**
   * Row actions, shared by the table and the phone card (PIX-I04 §C).
   *
   * Everyday operations (restock, quick edit) stay visible; the account
   * browser, inventory history, full edit, duplication, publication and the
   * permanent delete live in a permission-filtered More menu. Destructive
   * actions are separated and only rendered for `products:delete`.
   */
  const rowActions = (product: AdminProduct, layout: 'table' | 'card' = 'table') => {
    const asCard = layout === 'card';
    const action = asCard
      ? 'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line-subtle px-2.5 text-xs font-medium text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand disabled:opacity-50'
      : 'rounded p-1.5 text-fg-placeholder hover:bg-surface hover:text-fg-brand disabled:opacity-50';
    const openAccounts = (): void => {
      if (product.variants.length <= 1) openCodesFor(product);
      else setCodesPicker(product);
    };

    const items: RowAction[] = [];
    if (canReadInventory) {
      items.push({
        key: 'accounts',
        label: 'ดูบัญชีที่เก็บไว้',
        icon: <Eye size={14} />,
        onSelect: openAccounts,
      });
    }
    if (asCard && canWrite) {
      items.push({
        key: 'edit-all',
        label: 'จัดการแพ็กเกจ',
        hint: 'รายละเอียด รูป แท็ก และแพ็กเกจ',
        icon: <Edit2 size={14} />,
        onSelect: () => setEditing(product),
      });
      items.push({
        key: 'duplicate',
        label: 'คัดลอกเป็นฉบับร่าง',
        hint: 'ไม่คัดลอกรหัสหรือสต๊อก',
        icon: <Copy size={14} />,
        disabled: duplicating === product.id,
        onSelect: () => void duplicateProduct(product),
      });
    }
    if (asCard && canPublish) {
      items.push({
        key: 'publish',
        label: product.isActive ? 'ซ่อนจากหน้าเว็บ' : 'เผยแพร่',
        icon: product.isActive ? <EyeOff size={14} /> : <Eye size={14} />,
        dividerBefore: true,
        onSelect: () => void togglePublish(product),
      });
    }
    items.push({
      key: 'history',
      label: 'ประวัติการจัดสต๊อก',
      icon: <History size={14} />,
      ...(asCard ? {} : { dividerBefore: true }),
      href: '/management/inventory',
    });
    if (canDelete) {
      items.push({
        key: 'delete',
        label: `ลบ ${product.name} ถาวร`,
        hint: 'ลบสินค้าและรหัสที่ยังไม่ขาย',
        icon: <Trash2 size={14} />,
        danger: true,
        dividerBefore: true,
        disabled: deletingProduct === product,
        onSelect: () => productDelete.open(product),
      });
    }

    return (
      <div className={cn('flex items-center gap-1', asCard ? 'flex-wrap' : 'justify-end')}>
        {canUpload && (
          <button
            onClick={() => setStockTarget(product)}
            className={action}
            aria-label={`จัดการสต๊อก ${product.name}`}
            title="เติมสต๊อกบัญชี"
          >
            <PackagePlus size={14} />
            {asCard && <span>เติมบัญชี</span>}
          </button>
        )}
        {canWrite && (
          <button
            onClick={() => setQuickEdit(product)}
            className={action}
            aria-label={`แก้ไขด่วน ${product.name}`}
            title="แก้ไขด่วน — แก้ราคา/สต๊อกทีละแพ็กเกจ ไม่ลบแพ็กเกจอื่น"
          >
            <Zap size={14} />
            {asCard && <span>แก้ไขด่วน</span>}
          </button>
        )}
        {!asCard && canWrite && (
          <button
            onClick={() => void duplicateProduct(product)}
            disabled={duplicating === product.id}
            className={action}
            aria-label={`คัดลอก ${product.name}`}
            title="คัดลอกเป็นฉบับร่าง — ไม่คัดลอกรหัสหรือสต๊อก"
          >
            {duplicating === product.id ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Copy size={14} />
            )}
          </button>
        )}
        {!asCard && canWrite && (
          <button
            onClick={() => setEditing(product)}
            className={action}
            aria-label={`แก้ไข ${product.name}`}
            title="แก้ไขทั้งหมด (รายละเอียด รูป แท็ก แพ็กเกจ)"
          >
            <Edit2 size={14} />
          </button>
        )}
        <RowActionMenu label={`ตัวเลือกเพิ่มเติม ${product.name}`} items={items} />
      </div>
    );
  };

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'สินค้า' }]}>
      <div className="space-y-6">
        {/* Stacked until lg: at 820px the row squeezed "สินค้า" onto two
            lines because the action toolbar took the width (PIX-I04). */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <h1 className="shrink-0 whitespace-nowrap text-2xl font-bold text-fg">สินค้า</h1>
          <nav aria-label="พื้นที่สินค้าและคลัง" className="flex flex-wrap gap-2 text-sm">
            <Link href="/management/products" className="rounded-lg bg-peach-100 px-3 py-1.5 font-semibold text-peach-800">
              สินค้า
            </Link>
            <Link href="/management/inventory" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-fg-secondary hover:text-fg-brand">
              คลังสินค้า
            </Link>
            <Link href="/management/categories" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-fg-secondary hover:text-fg-brand">
              หมวดหมู่
            </Link>
            <Link href="/management/tags" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-fg-secondary hover:text-fg-brand">
              แท็กสินค้า
            </Link>
          </nav>
          {/* Wraps below sm: five controls in one unwrapped row ran 23px past
              the right edge of a 320px viewport. */}
          <div className="flex flex-wrap items-center gap-2">
            <RowDensityToggle density={density} onToggle={toggleDensity} />
            {canWrite && (
              <button
                onClick={() => setImporting(true)}
                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg transition-colors hover:border-peach-400 hover:text-fg-brand"
              >
                <FileUp size={16} />
                นำเข้า CSV
              </button>
            )}
            {canWrite && (
              <button
                onClick={() => setBulkPricing(true)}
                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg transition-colors hover:border-peach-400 hover:text-fg-brand"
              >
                <BadgePercent size={16} />
                ราคาสมาชิก/ตัวแทนทีเดียว
              </button>
            )}
            {canPublish && (
              <button
                onClick={() => void bulkPublish(true)}
                disabled={bulkBusy}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-fg transition-colors hover:border-jade-400 hover:text-jade-700 disabled:opacity-50"
                title="เผยแพร่สินค้าทั้งหมด"
              >
                เผยแพร่ทั้งหมด
              </button>
            )}
            {canPublish && (
              <button
                onClick={() => void bulkPublish(false)}
                disabled={bulkBusy}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-fg transition-colors hover:border-coral-400 hover:text-fg-error disabled:opacity-50"
                title="ซ่อนสินค้าทั้งหมด"
              >
                ซ่อนทั้งหมด
              </button>
            )}
            {canWrite && (
              <button
                onClick={() => setQuickAdd(true)}
                className="flex items-center gap-2 rounded-lg bg-peach-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.02] hover:bg-peach-400 active:scale-95"
                title="เพิ่มสินค้าด่วน — ชื่อ หมวดหมู่ และแพ็กเกจหลายแถวในหน้าต่างเดียว"
              >
                <Zap size={16} />
                เพิ่มด่วน
              </button>
            )}
            {canWrite && (
              <button
                onClick={() => setEditing('new')}
                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg transition-colors hover:border-peach-400 hover:text-fg-brand"
              >
                <Plus size={16} />
                เพิ่มสินค้า
              </button>
            )}
          </div>
        </div>

        {notice !== null && (
          <div className="flex items-start gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-secondary">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-peach-500" />
            <p className="flex-1">{notice}</p>
            <button
              onClick={() => setNotice(null)}
              className="rounded p-1 text-fg-placeholder hover:text-fg"
              aria-label="ปิดข้อความ"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Filters */}
        <ListToolbar label="ตัวกรองสินค้า">
          <div className="relative w-full sm:flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาสินค้าหรือ slug..."
              className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-9 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
            />
            {searchQuery !== '' && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-placeholder hover:text-fg"
                aria-label="ล้างการค้นหา"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg-secondary focus:ring-2 focus:ring-peach-500 sm:w-auto"
            aria-label="กรองตามหมวดหมู่"
          >
            <option value="all">ทุกหมวดหมู่</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg-secondary focus:ring-2 focus:ring-peach-500 sm:w-auto"
            aria-label="กรองตามสถานะ"
          >
            <option value="all">ทุกสถานะ</option>
            <option value="active">ใช้งาน</option>
            <option value="archived">ฉบับร่าง / ซ่อน</option>
          </select>
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg-secondary focus:ring-2 focus:ring-peach-500 sm:w-auto"
            aria-label="กรองตามแท็ก"
          >
            <option value="all">ทุกแท็ก</option>
            {allTags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg-secondary focus:ring-2 focus:ring-peach-500 sm:w-auto"
            aria-label="กรองตามสต๊อก"
          >
            <option value="all">ทุกสต๊อก</option>
            <option value="low">พร้อมส่งต่ำ</option>
            <option value="out">พร้อมส่งหมด</option>
            <option value="unknown">ยังไม่มีต้นทุน</option>
          </select>
        </ListToolbar>

        {/* ── Product list — cards below lg, the full table from lg up ── */}
        {compact ? (
          <div className="space-y-3">
            {loadError ? (
              <CardState
                kind="error"
                title={loadError}
                detail="รายการสินค้ายังอยู่ครบ — ลองโหลดใหม่ก่อนแก้ไข"
                onRetry={() => void load()}
              />
            ) : loading ? (
              <CardState kind="loading" title="กำลังโหลดสินค้า…" />
            ) : filteredProducts.length === 0 ? (
              <CardState
                kind="empty"
                title="ไม่พบสินค้า"
                detail={
                  searchQuery || categoryFilter !== 'all' || statusFilter !== 'all' || tagFilter !== 'all' || stockFilter !== 'all'
                    ? 'ลองล้างตัวกรองหรือเปลี่ยนคำค้น'
                    : 'ยังไม่มีสินค้า — เริ่มจาก “เพิ่มสินค้า”'
                }
              />
            ) : (
              filteredProducts.map((product) => {
                const primary = product.variants[0] ?? null;
                // Product summary = SUM of per-package numbers (PIX-I04 AC-01).
                // `primary.*` is the first package only; printing it here made a
                // 5+2 product say 5 and contradicted the breakdown below.
                const total = sumAvailability(product.variants);
                return (
                  <article
                    key={product.id}
                    aria-label={`การ์ดสินค้า ${product.name}`}
                    className="rounded-xl border border-line-subtle bg-surface p-4"
                  >
                    <div className="flex items-start gap-3">
                      {product.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.imageUrl}
                          alt=""
                          className="h-11 w-11 shrink-0 rounded-lg border border-line-subtle object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-[10px] text-fg-placeholder">
                          ไม่มี
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold leading-snug text-fg">
                          {product.name}
                        </p>
                        <p className="truncate font-mono text-[11px] text-fg-placeholder">
                          {product.slug}
                        </p>
                        <p className="mt-0.5 text-[11px] text-fg-muted">
                          {product.categoryName} · {product.variants.length} แพ็กเกจ
                        </p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                          product.isActive
                            ? 'bg-jade-500/15 text-jade-700'
                            : 'bg-surface-sunken text-fg-placeholder',
                        )}
                      >
                        {product.isActive ? 'เผยแพร่' : 'ฉบับร่าง'}
                      </span>
                    </div>

                    {primary ? (
                      <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-surface-sunken px-3 py-2 text-center">
                        <div>
                          <dt className="text-[10px] leading-tight text-fg-placeholder">
                            ราคา
                          </dt>
                          <dd className="tabular-nums text-sm font-semibold text-fg">
                            {`฿${primary.price.toFixed(2)}`}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] leading-tight text-fg-placeholder">
                            สต๊อกที่กรอก
                          </dt>
                          <dd className="tabular-nums text-sm font-semibold text-fg">
                            {total.nominalStock}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] leading-tight text-fg-placeholder">
                            พร้อมส่ง
                          </dt>
                          <dd className="tabular-nums text-sm font-semibold text-fg-secondary">
                            {total.readyInventory}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] leading-tight text-fg-placeholder">
                            คาดว่าจะขายได้
                          </dt>
                          <dd className="tabular-nums text-sm font-semibold text-fg">
                            {total.estimatedAvailable}
                          </dd>
                          <dd className="text-[10px] leading-tight text-fg-placeholder">
                            รอชำระ {total.pendingUnpaidDemand}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="mt-3 rounded-lg bg-surface-sunken px-3 py-2 text-xs text-fg-placeholder">
                        ยังไม่มีแพ็กเกจ
                      </p>
                    )}

                    {primary && product.variants.length > 1 && (
                      <p className="mt-1.5 text-[10px] text-fg-placeholder">
                        ตัวเลขด้านบนรวมทุกแพ็กเกจ · แยกตามแพ็กด้านล่าง
                      </p>
                    )}

                    {product.variants.length > 1 && (
                      <>
                        <p className="mt-3 text-[11px] font-medium text-fg-muted">รายแพ็กเกจ</p>
                        <ul className="mt-1 space-y-1">
                          {product.variants.map((v) => (
                            <li
                              key={v.id}
                              className="rounded-md border border-line-subtle px-2 py-1 text-[11px]"
                            >
                              <span className="block break-words text-fg-secondary">
                                {v.label || 'ตัวเลือกหลัก'}
                              </span>
                              <span className="block tabular-nums text-fg-placeholder">
                                กรอก {v.nominalStock} · พร้อม {v.readyInventory} · ประมาณ{' '}
                                {v.estimatedAvailable}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle pt-3">
                      {rowActions(product, 'card')}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        ) : (
        <DataTable
          label="รายการสินค้า"
          density={density}
          minWidth={1180}
          columns={[
            { key: 'product', label: 'สินค้า', width: 300 },
            { key: 'category', label: 'หมวดหมู่', width: 150 },
            {
              key: 'prices',
              label: 'ต้นทุน / ราคา / กำไรขั้นต้น / Margin',
              align: 'right',
              width: 230,
            },
            {
              key: 'stock',
              label: 'สต๊อกที่กรอก (แพ็กหลัก) / รวมทุกแพ็ก',
              align: 'center',
              width: 150,
            },
            { key: 'status', label: 'สถานะ', align: 'center', width: 110 },
            { key: 'featured', label: 'แนะนำ', align: 'center', width: 90 },
            { key: 'variants', label: 'ตัวเลือก', align: 'center', width: 96 },
            { key: 'actions', label: 'จัดการ', align: 'right', width: 230 },
          ]}
        >
          <tbody>
            {loadError ? (
              <TableRowState
                colSpan={8}
                kind="error"
                title={loadError}
                detail="รายการสินค้ายังอยู่ครบ — ลองโหลดใหม่ก่อนแก้ไข"
                onRetry={() => void load()}
              />
            ) : loading ? (
              <TableRowState colSpan={8} kind="loading" title="กำลังโหลดสินค้า…" />
            ) : filteredProducts.length === 0 ? (
              <TableRowState
                colSpan={8}
                kind="empty"
                title="ไม่พบสินค้า"
                detail={
                  searchQuery || categoryFilter !== 'all' || statusFilter !== 'all' || tagFilter !== 'all' || stockFilter !== 'all'
                    ? 'ลองล้างตัวกรองหรือเปลี่ยนคำค้น'
                    : 'ยังไม่มีสินค้า — เริ่มจาก “เพิ่มสินค้า”'
                }
              />
            ) : null}
            {!loading &&
              !loadError &&
              filteredProducts.map((product) => (
                <tr key={product.id} className="border-b border-line-subtle hover:bg-surface">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {product.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.imageUrl}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-xs text-fg-placeholder">
                          ไม่มี
                        </div>
                      )}
                      <div>
                        <p className="whitespace-nowrap font-medium text-fg">{product.name}</p>
                        <p className="font-mono text-xs text-fg-placeholder">{product.slug}</p>
                        {/* One eye PER VARIANT, sitting under the name where
                              staff are already looking. A single row-level eye
                              would be ambiguous the moment a product has more
                              than one pack — and which variant you are reading
                              is exactly what you must not guess. */}
                        {variantChipsFor(product)}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-fg-secondary">{product.categoryName}</td>
                  <td className="px-4 py-3">
                    {(() => {
                      const v = product.variants[0];
                      if (!v) return <span className="text-fg-placeholder">—</span>;
                      return (
                        <div className="space-y-1">
                          <InlineCell
                            label="ต้นทุน"
                            value={v.cost === null ? '' : String(v.cost)}
                            busy={inlineBusy === `${v.id}:cost`}
                            tone="cost"
                            onCommit={(raw) => void inlineEdit(product, v.id, 'cost', raw)}
                          />
                          <InlineCell
                            label="ราคา"
                            value={String(v.price)}
                            busy={inlineBusy === `${v.id}:price`}
                            tone="price"
                            onCommit={(raw) => void inlineEdit(product, v.id, 'price', raw)}
                          />
                          <InlineCell
                            label="สมาชิก"
                            value={v.memberPrice === null ? '' : String(v.memberPrice)}
                            busy={inlineBusy === `${v.id}:memberPrice`}
                            tone="tier"
                            onCommit={(raw) => void inlineEdit(product, v.id, 'memberPrice', raw)}
                          />
                          <InlineCell
                            label="ตัวแทน"
                            value={v.dealerPrice === null ? '' : String(v.dealerPrice)}
                            busy={inlineBusy === `${v.id}:dealerPrice`}
                            tone="tier2"
                            onCommit={(raw) => void inlineEdit(product, v.id, 'dealerPrice', raw)}
                          />
                          {/* Selling price, cost, gross profit and margin in
                              one glance — the cost field is authoritative for
                              the sellable unit. Unknown cost is stated, never
                              shown as 100% margin. */}
                          <p className="text-[11px] text-fg-placeholder">
                            {v.cost === null ? (
                              <span className="text-fg-warning">ยังไม่ทราบต้นทุน</span>
                            ) : v.price > 0 ? (
                              <>
                                กำไรขั้นต้น{' '}
                                <span className="font-semibold text-fg-success">
                                  {(v.price - v.cost).toFixed(2)} ฿
                                </span>{' '}
                                · Margin{' '}
                                <span className="font-semibold text-fg">
                                  {Math.round(((v.price - v.cost) / v.price) * 1000) / 10}%
                                </span>
                              </>
                            ) : (
                              '—'
                            )}
                          </p>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    {(() => {
                      const v = product.variants[0];
                      if (!v) return <span className="text-fg-placeholder">—</span>;
                      const total = sumAvailability(product.variants);
                      return (
                        <div>
                          <InlineCell
                            label=""
                            value={String(v.stock)}
                            busy={inlineBusy === `${v.id}:stock`}
                            tone="stock"
                            onCommit={(raw) => void inlineEdit(product, v.id, 'stock', raw)}
                          />
                          {/* The estimate, not a second editable number.
                              Multi-pack products show the aggregate here;
                              the editable cell above is the primary pack. */}
                          <p
                            className="mt-1 whitespace-nowrap text-[10px] text-fg-placeholder"
                            title={
                              product.variants.length > 1
                                ? 'รวมทุกแพ็กเกจ (ช่องด้านบนแก้แพ็กหลักเท่านั้น)'
                                : undefined
                            }
                          >
                            {product.variants.length > 1 ? 'รวม ' : ''}
                            พร้อม {total.readyInventory} · รอชำระ {total.pendingUnpaidDemand} · ประมาณ{' '}
                            {total.estimatedAvailable}
                          </p>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => void togglePublish(product)}
                      disabled={!canPublish}
                      className={cn(
                        'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                        product.isActive
                          ? 'bg-jade-500/15 text-jade-700 hover:bg-jade-500/25'
                          : 'bg-surface text-fg-placeholder hover:bg-surface-elevated',
                      )}
                      title={
                        canPublish
                          ? product.isActive
                            ? 'กดเพื่อซ่อนจากหน้าเว็บ'
                            : 'กดเพื่อเผยแพร่'
                          : 'บัญชีนี้ไม่มีสิทธิ์เปลี่ยนการเผยแพร่'
                      }
                    >
                      {product.isActive ? 'เผยแพร่' : 'ฉบับร่าง'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {product.isFeatured ? (
                      <Star size={14} className="mx-auto fill-peach-400 text-peach-400" />
                    ) : (
                      <span className="text-fg-placeholder">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center text-fg-placeholder">
                    {product.variants.length} ตัวเลือก
                  </td>
                  <td className="px-4 py-3 text-right">{rowActions(product)}</td>
                </tr>
              ))}
          </tbody>
        </DataTable>
        )}

        <p className="text-xs text-fg-placeholder">
          ทั้งหมด {products.length} รายการ · แสดงผล {filteredProducts.length} รายการ · เผยแพร่{' '}
          {products.filter((p) => p.isActive).length} รายการ
          {searchQuery !== '' && filteredProducts.length !== products.length && (
            <> · ค้นเจอ {filteredProducts.length} รายการ</>
          )}
        </p>
      </div>

      {importing && (
        <ImportDialog onClose={() => setImporting(false)} onImported={() => void load()} />
      )}

      {bulkPricing && (
        <BulkPricingDialog onClose={() => setBulkPricing(false)} onApplied={() => void load()} />
      )}

      {stockTarget && (
        <BulkStockDialog
          productId={stockTarget.id}
          productName={stockTarget.name}
          variants={stockTarget.variants
            .filter((v) => v.isActive)
            .map((v) => ({ id: v.id, label: v.label }))}
          onClose={() => setStockTarget(null)}
          onSaved={() => void load()}
        />
      )}

      {codesPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-line bg-surface-elevated">
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-base font-bold text-fg">เลือกแพ็กเกจ</h2>
              <p className="text-sm text-fg-muted">{codesPicker.name}</p>
            </div>
            <ul className="max-h-[60vh] overflow-y-auto p-2">
              {codesPicker.variants.map((v) => (
                <li key={v.id}>
                  <button
                    onClick={() => openCodesFor(codesPicker, v.id)}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-fg hover:bg-surface-sunken"
                  >
                    <Eye size={14} />
                    <span className="min-w-0 flex-1 truncate">{v.label || 'ตัวเลือกหลัก'}</span>
                    <span className="font-mono text-xs text-fg-muted">
                      พร้อม {v.readyInventory} · ประมาณ {v.estimatedAvailable}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="border-t border-line px-5 py-3 text-right">
              <button
                onClick={() => setCodesPicker(null)}
                className="rounded-md border border-line px-3 py-1.5 text-sm text-fg-secondary"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}

      {codesTarget && (
        <VariantCodesDialog
          variantId={codesTarget.variantId}
          variantLabel={codesTarget.variantLabel}
          productName={codesTarget.productName}
          canReveal={canReveal}
          canVoid={canVoid}
          onClose={() => setCodesTarget(null)}
          onChanged={() => void load()}
        />
      )}

      {quickAdd && (
        <QuickAddDialog
          categories={categories}
          onClose={() => setQuickAdd(false)}
          onSaved={(saved) => {
            setQuickAdd(false);
            handleSaved(saved);
          }}
        />
      )}

      {quickEdit && (
        <QuickEditDialog
          product={quickEdit}
          onClose={() => setQuickEdit(null)}
          onSaved={(saved) => {
            setQuickEdit(null);
            handleSaved(saved);
          }}
        />
      )}

      {editing !== null && (
        <ProductEditor
          product={editing === 'new' ? null : editing}
          categories={categories}
          allTags={allTags}
          onTagsChanged={() => void load()}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}

      <DeleteConfirmDialog
        flow={productDelete}
        title={(p) => `ลบ "${p.name}" ถาวร?`}
        description={deleteDialogDescription}
      />
    </AdminShell>
  );
}

// ─── Editor Drawer ────────────────────────────────────────

function ProductEditor({
  product,
  categories,
  allTags,
  onTagsChanged,
  onClose,
  onSaved,
}: {
  product: AdminProduct | null;
  categories: CategoryOption[];
  allTags: TagOption[];
  onTagsChanged: () => void;
  onClose: () => void;
  onSaved: (notice?: string | null) => void;
}) {
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [shortDescription, setShortDescription] = useState(product?.shortDescription ?? '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? categories[0]?.id ?? '');
  const [imageUrl, setImageUrl] = useState<string | null>(product?.imageUrl ?? null);
  const [isFeatured, setIsFeatured] = useState(product?.isFeatured ?? false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    product?.tags.map((t) => t.id) ?? [],
  );
  const [newTagName, setNewTagName] = useState('');
  const [creatingTag, setCreatingTag] = useState(false);
  const [variants, setVariants] = useState<DraftVariant[]>(
    product && product.variants.length > 0
      ? product.variants.map((v) => ({
          key: draftKey++,
          id: v.id,
          label: v.label,
          price: String(v.price),
          cost: v.cost === null ? '' : String(v.cost),
          memberPrice: v.memberPrice === null ? '' : String(v.memberPrice),
          dealerPrice: v.dealerPrice === null ? '' : String(v.dealerPrice),
          stock: String(v.stock),
          isActive: v.isActive,
        }))
      : [newDraftVariant()],
  );

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = useMemo(() => {
    if (!name.trim() || !categoryId) return false;
    return variants.every(
      (v) =>
        v.label.trim() !== '' && v.price !== '' && Number(v.price) >= 0 && Number(v.stock) >= 0,
    );
  }, [name, categoryId, variants]);

  async function handleUpload(file: File) {
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('รูปใหญ่เกิน 5MB — กรุณาย่อรูปก่อนอัปโหลด');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'));
        reader.readAsDataURL(file);
      });
      const res = await adminFetch('/api/v1/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, filename: file.name }),
      });
      if (!res.ok) {
        const data = await safeJson<{ error?: string; message?: string }>(res);
        throw new Error(data.message ?? data.error ?? `HTTP ${res.status}`);
      }
      const { path } = (await res.json()) as { path: string };
      setImageUrl(path);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'อัปโหลดไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }

  async function handleCreateTag() {
    if (newTagName.trim() === '') return;
    setCreatingTag(true);
    try {
      const res = await adminFetch('/api/v1/admin/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newTagName.trim() }),
      });
      if (!res.ok) {
        const data = await safeJson<{ error?: string }>(res);
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      const tag = (await res.json()) as { id: string; name: string };
      setSelectedTagIds((ids) => [...ids, tag.id]);
      setNewTagName('');
      onTagsChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างแท็กไม่สำเร็จ');
    } finally {
      setCreatingTag(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        shortDescription: shortDescription.trim() || null,
        imageUrl,
        categoryId,
        isFeatured,
        tagIds: selectedTagIds,
        variants: variants.map((v) => ({
          // Existing rows carry their id so the server updates in place
          // instead of delete-and-recreate (variant-multiplication bug).
          ...(v.id ? { id: v.id } : {}),
          label: v.label.trim(),
          price: Number(v.price),
          cost: v.cost === '' ? null : Number(v.cost),
          memberPrice: v.memberPrice === '' ? null : Number(v.memberPrice),
          dealerPrice: v.dealerPrice === '' ? null : Number(v.dealerPrice),
          stock: Math.max(0, Math.round(Number(v.stock) || 0)),
          isActive: v.isActive,
        })),
      };
      const res = await adminFetch(
        product ? `/api/v1/admin/products/${product.id}` : '/api/v1/admin/products',
        {
          method: product ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) {
        const data = await safeJson<{ error?: string }>(res);
        throw new Error(SAVE_ERR_TH[data.error ?? ''] ?? data.error ?? `HTTP ${res.status}`);
      }
      // Variant cleanup the server applied to rows dropped in this save:
      // deleted rows are gone, deactivated ones come back as ปิด because
      // they still serve history — say so instead of silently resurrecting.
      let notice: string | null = null;
      if (product) {
        const saved = await safeJson<{
          variantCleanup?: { deletedIds?: unknown; deactivatedIds?: unknown };
        }>(res);
        const deleted = Array.isArray(saved.variantCleanup?.deletedIds)
          ? (saved.variantCleanup.deletedIds as unknown[]).length
          : 0;
        const kept = Array.isArray(saved.variantCleanup?.deactivatedIds)
          ? (saved.variantCleanup.deactivatedIds as unknown[]).length
          : 0;
        const parts: string[] = [];
        if (deleted > 0) parts.push(`ลบตัวเลือกถาวร ${deleted} รายการ`);
        if (kept > 0)
          parts.push(
            `${kept} รายการที่ลบไม่ได้ (ยังมีออเดอร์หรือโค้ดที่ขายไปแล้วอ้างอิงอยู่) เปลี่ยนเป็น “ปิด” แทน`,
          );
        if (parts.length > 0) notice = `บันทึกแล้ว — ${parts.join(' · ')}`;
      }
      onSaved(notice);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label={product ? `แก้ไข ${product.name}` : 'เพิ่มสินค้า'}
    >
      <button aria-label="ปิด" onClick={onClose} className="absolute inset-0 bg-surface-overlay" />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-lg animate-[drawer-in_300ms_cubic-bezier(0,0,0.2,1)_both] flex-col bg-surface shadow-clay-lg">
        <div className="flex items-center justify-between border-b border-line-subtle px-6 py-4">
          <h2 className="text-lg font-bold text-fg">
            {product ? `แก้ไข: ${product.name}` : 'เพิ่มสินค้าใหม่'}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-fg-placeholder hover:bg-surface hover:text-fg"
            aria-label="ปิดหน้าต่างแก้ไข"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Image */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">รูปสินค้า</label>
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface">
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageUrl} alt="รูปสินค้า" className="h-full w-full object-cover" />
                ) : (
                  <ImagePlus size={20} className="text-fg-placeholder" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <label className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm text-fg-secondary transition-colors hover:bg-surface hover:text-fg">
                  {uploading ? 'กำลังอัปโหลด…' : 'เลือกรูปใหม่'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {imageUrl && (
                  <button
                    onClick={() => setImageUrl(null)}
                    className="text-left text-xs text-fg-error hover:underline"
                  >
                    ลบรูป
                  </button>
                )}
                <p className="text-[10px] text-fg-placeholder">
                  PNG / JPG / WEBP / GIF · ไม่เกิน 5MB
                </p>
              </div>
            </div>
          </div>

          {/* Info */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">ชื่อสินค้า *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น HBO Max 7 วัน 4K แชร์"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">คำอธิบาย</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="รายละเอียดที่ลูกค้าจะเห็นในหน้าสินค้า"
              className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">
              คำอธิบายสั้น (ตอนแชร์ลิงก์ / ค้นหาใน Google)
            </label>
            <textarea
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              rows={2}
              maxLength={PRODUCT_SHORT_DESCRIPTION_MAX}
              placeholder="เช่น ส่งโค้ดถึงอีเมลทันที รับประกันทุกออเดอร์"
              className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
            />
            <p className="mt-1 text-xs text-fg-placeholder">
              ใช้เป็นคำอธิบายตอนแปะลิงก์ (og:description) · เว้นว่าง = ขึ้น &quot;ซื้อ{' '}
              {'{ชื่อสินค้า}'} ออนไลน์&quot; · {shortDescription.length}/
              {PRODUCT_SHORT_DESCRIPTION_MAX}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-fg-muted">หมวดหมู่ *</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg focus:ring-2 focus:ring-peach-500"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-fg-secondary">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="h-4 w-4 rounded border-line accent-peach-500"
                />
                <Star size={14} className="text-peach-500" /> แสดงเป็นสินค้าแนะนำ
              </label>
            </div>
          </div>

          {/* Tags (แท็ก) — free-form labels beyond category */}
          <div>
            <label className="mb-2 block text-sm font-medium text-fg-muted">แท็ก</label>
            {allTags.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {allTags.map((tag) => {
                  const on = selectedTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setSelectedTagIds((ids) =>
                          on ? ids.filter((x) => x !== tag.id) : [...ids, tag.id],
                        )
                      }
                      className={cn(
                        'transition-smart rounded-full border px-3 py-1.5 text-xs font-medium duration-fast active:scale-95',
                        on
                          ? 'border-peach-500 bg-peach-100 text-peach-800'
                          : 'border-line bg-surface text-fg-secondary hover:border-peach-400',
                      )}
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleCreateTag()}
                placeholder="สร้างแท็กใหม่…"
                className="h-9 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
              />
              <button
                type="button"
                onClick={() => void handleCreateTag()}
                disabled={creatingTag || newTagName.trim() === ''}
                className="flex h-9 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-fg-secondary transition-colors hover:border-peach-400 hover:text-fg-brand disabled:opacity-50"
              >
                {creatingTag ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
                สร้างแท็ก
              </button>
            </div>
          </div>

          {/* Variants */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="block text-sm font-medium text-fg-muted">
                ตัวเลือกราคา (แพ็กเกจ) *
              </label>
              <button
                onClick={() => setVariants((v) => [...v, newDraftVariant()])}
                className="flex items-center gap-1 text-xs font-semibold text-fg-brand hover:underline"
              >
                <Plus size={12} /> เพิ่มตัวเลือก
              </button>
            </div>
            <div className="space-y-2">
              {variants.map((v, i) => (
                <div key={v.key} className="flex flex-wrap items-center gap-2">
                  <input
                    value={v.label}
                    onChange={(e) =>
                      setVariants((arr) =>
                        arr.map((x) => (x.key === v.key ? { ...x, label: e.target.value } : x)),
                      )
                    }
                    placeholder="ชื่อ เช่น 7 วัน 4K"
                    className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setVariants((arr) =>
                        arr.map((x) => (x.key === v.key ? { ...x, isActive: !x.isActive } : x)),
                      )
                    }
                    aria-pressed={v.isActive}
                    title={
                      v.isActive
                        ? 'กำลังขายอยู่ — กดเพื่อปิดจำหน่าย (ซ่อนจากหน้าเว็บ)'
                        : 'ปิดจำหน่ายอยู่ — กดเพื่อเปิดขายอีกครั้ง'
                    }
                    className={cn(
                      'shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold',
                      v.isActive
                        ? 'border-peach-500 bg-peach-100 text-peach-800'
                        : 'border-line bg-surface-sunken text-fg-muted',
                    )}
                  >
                    {v.isActive ? 'เปิด' : 'ปิด'}
                  </button>
                  <input
                    value={v.price}
                    onChange={(e) =>
                      setVariants((arr) =>
                        arr.map((x) =>
                          x.key === v.key
                            ? { ...x, price: e.target.value.replace(/[^0-9.]/g, '') }
                            : x,
                        ),
                      )
                    }
                    inputMode="decimal"
                    placeholder="ราคา ฿"
                    className="w-20 rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg focus:ring-2 focus:ring-peach-500"
                  />
                  <input
                    value={v.cost}
                    onChange={(e) =>
                      setVariants((arr) =>
                        arr.map((x) =>
                          x.key === v.key
                            ? { ...x, cost: e.target.value.replace(/[^0-9.]/g, '') }
                            : x,
                        ),
                      )
                    }
                    inputMode="decimal"
                    placeholder="ต้นทุน ฿"
                    title="ต้นทุนต่อหน่วย (เว้นว่าง = ยังไม่ทราบ)"
                    className="w-20 rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg focus:ring-2 focus:ring-peach-500"
                  />
                  <input
                    value={v.memberPrice}
                    onChange={(e) =>
                      setVariants((arr) =>
                        arr.map((x) =>
                          x.key === v.key
                            ? { ...x, memberPrice: e.target.value.replace(/[^0-9.]/g, '') }
                            : x,
                        ),
                      )
                    }
                    inputMode="decimal"
                    placeholder="สมาชิก ฿"
                    title="ราคาสมาชิก (เว้นว่าง = ใช้ราคาปกติ)"
                    className="w-20 rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg focus:ring-2 focus:ring-peach-500"
                  />
                  <input
                    value={v.dealerPrice}
                    onChange={(e) =>
                      setVariants((arr) =>
                        arr.map((x) =>
                          x.key === v.key
                            ? { ...x, dealerPrice: e.target.value.replace(/[^0-9.]/g, '') }
                            : x,
                        ),
                      )
                    }
                    inputMode="decimal"
                    placeholder="ตัวแทน ฿"
                    title="ราคาตัวแทนจำหน่าย (เว้นว่าง = ใช้ราคาปกติ)"
                    className="w-20 rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg focus:ring-2 focus:ring-peach-500"
                  />
                  <input
                    value={v.stock}
                    onChange={(e) =>
                      setVariants((arr) =>
                        arr.map((x) =>
                          x.key === v.key
                            ? { ...x, stock: e.target.value.replace(/[^0-9]/g, '') }
                            : x,
                        ),
                      )
                    }
                    inputMode="numeric"
                    placeholder="สต็อก"
                    title="สต็อก"
                    className="w-16 rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg focus:ring-2 focus:ring-peach-500"
                  />
                  <button
                    onClick={() =>
                      setVariants((arr) =>
                        arr.length > 1 ? arr.filter((x) => x.key !== v.key) : arr,
                      )
                    }
                    disabled={variants.length <= 1}
                    className="rounded p-1.5 text-fg-placeholder hover:text-fg-error disabled:opacity-30"
                    aria-label={`ลบตัวเลือกที่ ${i + 1}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-fg-placeholder">
              ชื่อตัวเลือก · ราคาปกติ · ราคาสมาชิก · ราคาตัวแทน (เว้นว่าง = ใช้ราคาปกติ) · สต็อก
              <br />
              กด × แล้วบันทึกคือลบถาวร: แถวที่ไม่เคยขายเลยจะหายไปพร้อมโค้ดที่ยังไม่เคยขาย (ถ้ามี) ·
              แถวที่กำลังขายอยู่หรือมีโค้ดที่ขายไปแล้วอ้างอิงอยู่จะลบไม่ได้ — เปลี่ยนเป็น “ปิด” แทน
              กดปุ่ม เปิด/ปิด เพื่อขายอีกครั้งได้
            </p>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-error bg-error px-4 py-3 text-sm text-fg-error">
              <AlertTriangle size={16} /> {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-line-subtle px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-line px-4 py-2 text-sm text-fg-secondary hover:bg-surface hover:text-fg"
          >
            ยกเลิก
          </button>
          <button
            onClick={() => void handleSave()}
            disabled={!canSave || saving || uploading}
            className="flex items-center gap-2 rounded-lg bg-peach-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            {saving ? 'กำลังบันทึก…' : 'บันทึกสินค้า'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Quick Add (PIX-I02) ────────────────────────────

interface QuickPackageDraft {
  key: number;
  label: string;
  price: string;
  stock: string;
  isActive: boolean;
}

let quickPackageKey = 1;
function newQuickPackage(): QuickPackageDraft {
  quickPackageKey += 1;
  return { key: quickPackageKey, label: '', price: '', stock: '0', isActive: true };
}

/**
 * Add a product without leaving the list: name, category and any number of
 * package rows. Writes through POST /admin/products.
 *
 * Publication is explicit: the checkbox is OFF, so a quick add is a DRAFT
 * (`isActive: false`) that the storefront cannot see until an operator
 * publishes it from the table. There is one publication flag, not two.
 */
function QuickAddDialog({
  categories,
  onClose,
  onSaved,
}: {
  categories: CategoryOption[];
  onClose: () => void;
  onSaved: (notice: string) => void;
}): React.JSX.Element {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [sku, setSku] = useState('');
  const [publish, setPublish] = useState(false);
  const [rows, setRows] = useState<QuickPackageDraft[]>([newQuickPackage()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Escape closes unless a save is in flight — keyboard parity with the rest of
  // the admin dialogs, and a half-saved form must not vanish.
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saving, onClose]);

  const priceOk = (raw: string) => raw.trim() !== '' && Number.isFinite(Number(raw)) && Number(raw) >= 0;
  const stockOk = (raw: string) =>
    raw.trim() !== '' && Number.isInteger(Number(raw)) && Number(raw) >= 0;
  const canSave =
    name.trim() !== '' &&
    categoryId !== '' &&
    rows.length > 0 &&
    rows.every((r) => r.label.trim() !== '' && priceOk(r.price) && stockOk(r.stock));

  function patchRow(key: number, patch: Partial<QuickPackageDraft>): void {
    setRows((arr) => arr.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function save(): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      const res = await adminFetch('/api/v1/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          categoryId,
          sku: sku.trim() === '' ? null : sku.trim(),
          isActive: publish,
          variants: rows.map((r) => ({
            label: r.label.trim(),
            price: Number(r.price),
            stock: Math.round(Number(r.stock)),
            isActive: r.isActive,
          })),
        }),
      });
      const data = await safeJson<{ error?: string; variants?: unknown[] }>(res);
      if (!res.ok) {
        setError(SAVE_ERR_TH[data.error ?? ''] ?? data.error ?? `HTTP ${res.status}`);
        return;
      }
      onSaved(
        `${publish ? 'สร้างและเผยแพร่' : 'สร้างเป็นฉบับร่าง'} “${name.trim()}” แล้ว — ${
          data.variants?.length ?? rows.length
        } แพ็กเกจ${publish ? '' : ' · ลูกค้ายังมองไม่เห็นจนกว่าจะเผยแพร่'}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างสินค้าไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="เพิ่มสินค้าด่วน"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border border-line bg-surface-elevated sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-line-subtle px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-fg">
              <Zap size={18} className="text-peach-500" /> เพิ่มสินค้าด่วน
            </h2>
            <p className="text-xs text-fg-placeholder">ชื่อ · หมวดหมู่ · แพ็กเกจหลายแถวในหน้าต่างเดียว</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-fg-placeholder hover:bg-surface hover:text-fg"
            aria-label="ปิดหน้าต่างเพิ่มด่วน"
            disabled={saving}
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-fg-muted">ชื่อสินค้า *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น HBO Max 7 วัน 4K แชร์"
                className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
                autoFocus
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-fg-muted">หมวดหมู่ *</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg focus:ring-2 focus:ring-peach-500"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-fg-muted">SKU (ไม่บังคับ)</label>
              <input
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="เช่น NETFLIX_30"
                className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 font-mono text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-sm font-medium text-fg-muted">
                <Layers size={14} /> แพ็กเกจ *
              </label>
              <button
                type="button"
                onClick={() => setRows((arr) => [...arr, newQuickPackage()])}
                disabled={rows.length >= 50}
                className="flex items-center gap-1 text-xs font-semibold text-fg-brand hover:underline disabled:opacity-40"
              >
                <Plus size={12} /> เพิ่มแพ็กเกจ
              </button>
            </div>
            {/* Column labels are visible, not aria-only: every price, stock and
                package field must say what it is (PIX-I03 §D). */}
            <div className="mb-1 hidden gap-2 px-2 text-[11px] font-medium text-fg-placeholder sm:grid sm:grid-cols-[1fr_6rem_5rem_auto_auto]">
              <span>ชื่อแพ็กเกจ</span>
              <span className="text-right">ราคา (฿)</span>
              <span className="text-right">สต็อก</span>
              <span>เปิดขาย</span>
              <span />
            </div>
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div
                  key={r.key}
                  className="grid grid-cols-2 gap-2 rounded-xl border border-line-subtle bg-surface p-2 sm:grid-cols-[1fr_6rem_5rem_auto_auto] sm:items-center"
                >
                  <input
                    value={r.label}
                    onChange={(e) => patchRow(r.key, { label: e.target.value })}
                    placeholder={`ชื่อแพ็กเกจที่ ${i + 1}`}
                    aria-label={`ชื่อแพ็กเกจที่ ${i + 1}`}
                    aria-invalid={r.label.trim() === ''}
                    className="col-span-2 min-w-0 rounded-lg border border-line bg-surface px-2 py-2 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500 sm:col-span-1"
                  />
                  <label className="block">
                    <span className="mb-0.5 block text-[10px] text-fg-placeholder sm:hidden">ราคา (฿)</span>
                    <input
                      value={r.price}
                      onChange={(e) =>
                        patchRow(r.key, { price: e.target.value.replace(/[^0-9.]/g, '') })
                      }
                      inputMode="decimal"
                      placeholder="ราคา ฿"
                      aria-label={`ราคาแพ็กเกจที่ ${i + 1}`}
                      aria-invalid={!priceOk(r.price)}
                      className="w-full rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[10px] text-fg-placeholder sm:hidden">สต็อก</span>
                    <input
                      value={r.stock}
                      onChange={(e) =>
                        patchRow(r.key, { stock: e.target.value.replace(/[^0-9]/g, '') })
                      }
                      inputMode="numeric"
                      placeholder="สต็อก"
                      aria-label={`สต็อกที่กรอกของแพ็กเกจที่ ${i + 1}`}
                      aria-invalid={!stockOk(r.stock)}
                      className="w-full rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
                    />
                  </label>
                  <ActiveToggle
                    checked={r.isActive}
                    onChange={(next) => patchRow(r.key, { isActive: next })}
                    label={`เปิดขายแพ็กเกจที่ ${i + 1}`}
                    text
                    className="justify-self-start"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRows((arr) => (arr.length > 1 ? arr.filter((x) => x.key !== r.key) : arr))
                    }
                    disabled={rows.length <= 1}
                    className="justify-self-end rounded p-1.5 text-fg-placeholder hover:text-fg-error disabled:opacity-30"
                    aria-label={`ลบแพ็กเกจที่ ${i + 1}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-fg-placeholder">
              สต็อกที่กรอกคือจำนวนที่ประกาศไว้ — บัญชีที่พร้อมส่งนับจากรหัสที่อัปโหลด แยกกัน
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
            <input
              type="checkbox"
              checked={publish}
              onChange={(e) => setPublish(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-line accent-peach-500"
            />
            <span className="text-sm text-fg-secondary">
              เผยแพร่ทันที
              <span className="block text-xs text-fg-placeholder">
                ไม่ติ๊ก = บันทึกเป็น “ฉบับร่าง” ลูกค้ามองไม่เห็นจนกว่าจะกดเผยแพร่ในตาราง
              </span>
            </span>
          </label>

          {error && (
                          <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-error bg-error px-3 py-2 text-sm text-fg-error"
              >
                <AlertTriangle size={16} /> {error}
              </div>
          )}
        </div>

        <div className="sticky bottom-0 flex shrink-0 items-center justify-end gap-2 border-t border-line-subtle bg-surface-elevated px-5 py-3">
          <button
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-line px-4 py-2 text-sm text-fg-secondary hover:bg-surface disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            onClick={() => void save()}
            disabled={!canSave || saving}
            className="flex items-center gap-2 rounded-lg bg-peach-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            {saving ? 'กำลังสร้าง…' : publish ? 'สร้างและเผยแพร่' : 'สร้างเป็นฉบับร่าง'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Quick Edit (PIX-I02) ───────────────────────────

interface QuickEditRow {
  id: string;
  label: string;
  price: string;
  stock: string;
  isActive: boolean;
  /** Compare-and-swap token: the updatedAt this row was READ at. */
  updatedAt: string;
  ready: number;
  demand: number;
  estimate: number;
  origLabel: string;
  origPrice: number;
  origStock: number;
  origActive: boolean;
}

/**
 * Edit a product's packages from the list, without the deletion semantics of
 * the full editor. Only rows that actually changed are sent, each with its
 * `expectedUpdatedAt`; the server PATCH is a compare-and-swap, so a concurrent
 * edit produces 409 STALE_VARIANT instead of a silent lost update.
 */
function QuickEditDialog({
  product,
  onClose,
  onSaved,
}: {
  product: AdminProduct;
  onClose: () => void;
  onSaved: (notice: string) => void;
}): React.JSX.Element {
  const [name, setName] = useState(product.name);
  const [rows, setRows] = useState<QuickEditRow[]>(() =>
    product.variants.map((v) => ({
      id: v.id,
      label: v.label,
      price: String(v.price),
      stock: String(v.stock),
      isActive: v.isActive,
      updatedAt: v.updatedAt,
      ready: v.readyInventory,
      demand: v.pendingUnpaidDemand,
      estimate: v.estimatedAvailable,
      origLabel: v.label,
      origPrice: v.price,
      origStock: v.stock,
      origActive: v.isActive,
    })),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saving, onClose]);

  function patchRow(id: string, patch: Partial<QuickEditRow>): void {
    setRows((arr) => arr.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  const changed = rows.filter(
    (r) =>
      r.label.trim() !== r.origLabel ||
      Number(r.price) !== r.origPrice ||
      Number(r.stock) !== r.origStock ||
      r.isActive !== r.origActive,
  );
  const nameChanged = name.trim() !== product.name && name.trim() !== '';
  const valid =
    changed.every(
      (r) =>
        r.label.trim() !== '' &&
        r.price.trim() !== '' &&
        Number.isFinite(Number(r.price)) &&
        Number(r.price) >= 0 &&
        Number.isInteger(Number(r.stock)) &&
        Number(r.stock) >= 0,
    ) && (rows.length > 0);

  async function save(): Promise<void> {
    if (changed.length === 0 && !nameChanged) {
      setError('ยังไม่มีการเปลี่ยนแปลงให้บันทึก');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await adminFetch(`/api/v1/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(nameChanged ? { name: name.trim() } : {}),
          variants: changed.map((r) => ({
            id: r.id,
            label: r.label.trim(),
            price: Number(r.price),
            stock: Math.round(Number(r.stock)),
            isActive: r.isActive,
            expectedUpdatedAt: r.updatedAt,
          })),
        }),
      });
      const data = await safeJson<{ error?: string }>(res);
      if (!res.ok) {
        setError(SAVE_ERR_TH[data.error ?? ''] ?? data.error ?? `HTTP ${res.status}`);
        return;
      }
      const untouched = rows.length - changed.length;
      onSaved(
        `บันทึก “${product.name}” แล้ว — แก้ ${changed.length} แพ็กเกจ` +
          (untouched > 0 ? ` · อีก ${untouched} แพ็กเกจไม่ถูกแตะ` : ''),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`แก้ไขด่วน ${product.name}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border border-line bg-surface-elevated sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-line-subtle px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-fg">
              <Zap size={18} className="text-peach-500" /> แก้ไขด่วน
            </h2>
            <p className="text-xs text-fg-placeholder">
              แก้ราคา/สต็อก/ชื่อแพ็กเกจ · ไม่ลบแพ็กเกจใด ๆ
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-fg-placeholder hover:bg-surface hover:text-fg"
            aria-label="ปิดหน้าต่างแก้ไขด่วน"
            disabled={saving}
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">ชื่อสินค้า</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg focus:ring-2 focus:ring-peach-500"
            />
          </div>

          <div className="space-y-2">
            <div className="mb-1 hidden gap-2 px-3 text-[11px] font-medium text-fg-placeholder sm:grid sm:grid-cols-[1fr_6rem_5rem_auto]">
            <span>ชื่อแพ็กเกจ</span>
            <span className="text-right">ราคา (฿)</span>
            <span className="text-right">สต็อก</span>
            <span>เปิดขาย</span>
          </div>
          {rows.map((r, i) => (
              <div
                key={r.id}
                className="rounded-xl border border-line-subtle bg-surface p-3"
              >
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_6rem_5rem_auto] sm:items-center">
                  <input
                    value={r.label}
                    onChange={(e) => patchRow(r.id, { label: e.target.value })}
                    aria-label={`ชื่อแพ็กเกจที่ ${i + 1}`}
                    aria-invalid={r.label.trim() === ''}
                    className="col-span-2 min-w-0 rounded-lg border border-line bg-surface px-2 py-2 text-sm text-fg focus:ring-2 focus:ring-peach-500 sm:col-span-1"
                  />
                  <label className="block">
                    <span className="mb-0.5 block text-[10px] text-fg-placeholder sm:hidden">ราคา (฿)</span>
                    <input
                      value={r.price}
                      onChange={(e) =>
                        patchRow(r.id, { price: e.target.value.replace(/[^0-9.]/g, '') })
                      }
                      inputMode="decimal"
                      placeholder="ราคา ฿"
                      aria-label={`ราคาแพ็กเกจที่ ${i + 1}`}
                      aria-invalid={r.price.trim() === '' || !Number.isFinite(Number(r.price))}
                      className="w-full rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[10px] text-fg-placeholder sm:hidden">สต็อก</span>
                    <input
                      value={r.stock}
                      onChange={(e) =>
                        patchRow(r.id, { stock: e.target.value.replace(/[^0-9]/g, '') })
                      }
                      inputMode="numeric"
                      placeholder="สต็อก"
                      aria-label={`สต็อกที่กรอกของแพ็กเกจที่ ${i + 1}`}
                      aria-invalid={!Number.isInteger(Number(r.stock)) || r.stock.trim() === ''}
                      className="w-full rounded-lg border border-line bg-surface px-2 py-2 text-right text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
                    />
                  </label>
                  <ActiveToggle
                    checked={r.isActive}
                    onChange={(next) => patchRow(r.id, { isActive: next })}
                    label={`เปิดขายแพ็กเกจที่ ${i + 1}`}
                    text
                    className="justify-self-end"
                  />
                </div>
                <p className="mt-1 text-[10px] text-fg-placeholder">
                  พร้อมส่ง {r.ready} · รอชำระ {r.demand} · ประมาณ {r.estimate} — ที่กรอก{' '}
                  {r.origStock} คือตัวเลขที่ประกาศไว้ ไม่ใช่จำนวนบัญชี
                </p>
              </div>
            ))}
          </div>

          <p className="rounded-lg border border-oat-200 bg-[var(--bg-warning)] px-3 py-2 text-xs text-fg-warning dark:border-amber-700">
            แพ็กเกจที่ไม่ได้แก้จะไม่ถูกส่งไปบันทึก — รหัสและประวัติของแพ็กเกจอื่นจึงไม่ถูกแตะ
          </p>

          {error && (
                          <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-error bg-error px-3 py-2 text-sm text-fg-error"
              >
                <AlertTriangle size={16} /> {error}
              </div>
          )}
        </div>

        <div className="sticky bottom-0 flex shrink-0 items-center justify-between gap-2 border-t border-line-subtle bg-surface-elevated px-5 py-3">
          <span className="text-xs text-fg-placeholder">
            {changed.length} แพ็กเกจมีการเปลี่ยนแปลง
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-line px-4 py-2 text-sm text-fg-secondary hover:bg-surface disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              onClick={() => void save()}
              disabled={saving || !valid}
              className="flex items-center gap-2 rounded-lg bg-peach-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              {saving ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Inline editable cell (reference-style table) ────────────

type InlineTone = 'cost' | 'price' | 'tier' | 'tier2' | 'stock';

const TONE_STYLES: Record<InlineTone, string> = {
  cost: 'border-coral-200 bg-coral-50 text-fg-error',
  price: 'border-line-subtle bg-surface text-fg',
  tier: 'border-peach-200 bg-peach-50 text-fg-brand',
  tier2: 'border-line-subtle bg-surface text-fg-secondary',
  stock: 'border-sapphire-200 bg-sky-50 text-sapphire-700',
};

function InlineCell({
  label,
  value,
  busy,
  tone,
  onCommit,
}: {
  label: string;
  value: string;
  busy: boolean;
  tone: InlineTone;
  onCommit: (raw: string) => void;
}): React.JSX.Element {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  return (
    <div className="flex items-center justify-end gap-1.5">
      {label !== '' && <span className="text-[11px] text-fg-placeholder">{label}</span>}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          setEditing(false);
          if (draft !== value) onCommit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        inputMode="decimal"
        aria-label={label === '' ? 'สต๊อก' : label}
        className={cn(
          'w-16 rounded-md border px-2 py-1 text-right text-xs font-medium transition-colors focus:ring-2 focus:ring-peach-400',
          TONE_STYLES[tone],
          busy && 'animate-pulse opacity-60',
        )}
      />
    </div>
  );
}
