'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  Search,
  Edit2,
  Eye,
  EyeOff,
  History,
  Loader2,
  AlertTriangle,
  BarChart3,
  Users,
  Zap,
  Layers,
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
import { adminFetch, adminJson } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';
import { AVAILABILITY_COPY } from '@/lib/availability';
import { LOW_STOCK_THRESHOLD } from '@/lib/lowStock';
import { ROLE_PERMISSIONS } from '@/types/auth';
import { cn } from '@/utils/cn';
import { BulkStockDialog } from '../products/BulkStockDialog';
import { VariantCodesDialog } from './VariantCodesDialog';
import { QuickAddRecordDialog } from './QuickAddRecordDialog';

/**
 * Admin Inventory — รายการสินค้าจริงทั้งหมด (ชุดเดียวกับหน้าเว็บหลัก)
 * แก้ไขรายละเอียดได้: SKU, ชื่อ, ราคา, ต้นทุน, คำอธิบาย, สต๊อก
 * เปิด/ปิดการขายได้ (ปิด = ซ่อนจากหน้าเว็บทันที) + ประวัติการจัดสต๊อก
 */

interface InventoryItem {
  id: string;
  variantId: string | null;
  variantLabel: string | null;
  variantCount: number;
  variants: {
    id: string;
    label: string;
    /** Nominal stock — the hand-edited number. */
    stock: number;
    /** Available GiftCode rows — what delivery can actually hand over. */
    codesAvailable: number;
    /** PIX-I01 read-model; see src/lib/availability.ts. */
    nominalStock: number;
    readyInventory: number;
    baseSellable: number;
    pendingUnpaidDemand: number;
    estimatedAvailable: number;
    updatedAt: string;
    /** Needed to route pastes like the server does (active variants only). */
    isActive: boolean;
  }[];
  sku: string | null;
  name: string;
  categoryName: string;
  imageUrl: string | null;
  description: string | null;
  price: number | null;
  cost: number | null;
  /** Nominal stock of the primary variant. */
  stock: number;
  /** Available codes across every variant. */
  codesAvailable: number;
  /** Sum of per-package minima — never min(sum, sum). */
  nominalStock: number;
  readyInventory: number;
  baseSellable: number;
  pendingUnpaidDemand: number;
  estimatedAvailable: number;
  isActive: boolean;
  isFeatured: boolean;
}

/** Which orders the pending-demand estimate counted (advisory, not a hold). */
interface PendingDemandWindow {
  windowMinutes: number;
  cutoff: string;
  isReservation: boolean;
}

/**
 * `available` codes whose product was hard-deleted (`variantId` null).
 *
 * They appear in no product row, so they used to appear nowhere at all while
 * still counting as sellable stock. The list is masked like every other
 * account; retiring one is a status flip with no stock movement.
 */
interface OrphanSummary {
  /** Every detached code, any status. */
  total: number;
  /** Still `available` — the actionable set. */
  available: number;
  codes: { id: string; masked: string; createdAt: string }[];
}

interface StockMoveRow {
  id: string;
  variantLabel: string;
  productName: string;
  delta: number;
  reason: string;
  note: string | null;
  stockAfter: number;
  /** Batch id on bulk paste/void rows — powers the undo chip (additive). */
  refId: string | null;
  createdAt: string;
}

const REASON_LABELS: Record<string, string> = {
  restock: 'เติมสต๊อก',
  adjust: 'ปรับยอด',
  sale: 'ขาย',
  refund: 'คืนสินค้า',
  import: 'นำเข้า',
  void: 'ยกเลิกบัญชี',
};

/** ฟอร์มแก้ไขสินค้า (draft state แยกจาก list เพื่อกดยกเลิกได้ไม่เสียข้อมูล) */
interface EditDraft {
  id: string;
  sku: string;
  name: string;
  price: string;
  cost: string;
  stock: string;
  description: string;
  imageUrl: string;
  variantCount: number;
  /**
   * Package id + its last-saved timestamp. The old save sent
   * `[{ label: 'default', … }]` with NO id through PUT, whose reconcile purges
   * any row missing from the payload — so this form replaced the variant row
   * and detached its codes and stock history. PATCH + id + expectedUpdatedAt
   * fixes that (PIX-I02 defect 1).
   */
  variantId: string | null;
  variantUpdatedAt: string | null;
}

function newDraft(item: InventoryItem): EditDraft {
  const primary = item.variants[0] ?? null;
  return {
    id: item.id,
    sku: item.sku ?? '',
    name: item.name,
    price: item.price === null ? '' : String(item.price),
    cost: item.cost === null ? '' : String(item.cost),
    stock: String(item.stock),
    description: item.description ?? '',
    imageUrl: item.imageUrl ?? '',
    variantCount: item.variantCount,
    variantId: primary?.id ?? null,
    variantUpdatedAt: primary?.updatedAt ?? null,
  };
}

export default function AdminInventoryPage(): React.JSX.Element {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [moves, setMoves] = useState<StockMoveRow[]>([]);
  const [orphans, setOrphans] = useState<OrphanSummary | null>(null);
  const [pendingDemand, setPendingDemand] = useState<PendingDemandWindow | null>(null);
  const [retiringCode, setRetiringCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { density, toggle: toggleDensity } = useTableDensity();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  /** Dashboard queue link (`?low=1`). */
  const [lowOnly, setLowOnly] = useState(false);
  /**
   * Order handoff (`?variant=&order=&number=&need=`). The order drawer sends
   * the EXACT variant plus the numbers it just showed, so this page can
   * explain the visit without opening the order (catalogue staff cannot).
   */
  const [context, setContext] = useState<{
    variantId: string;
    orderId: string | null;
    orderNumber: string | null;
    need: number | null;
  } | null>(null);
  const [focusOnly, setFocusOnly] = useState(false);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  /** Product whose stock history is in view (per-row ประวัติ action, PIX-I04). */
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  /** Phones and tablets get cards; `lg` and up keep the table (one tree). */
  const compact = useCompactViewport();
  const [stockTarget, setStockTarget] = useState<{
    id: string;
    name: string;
    /** Active variants — the paste dialog's live routing chips mirror the route. */
    variants: { id: string; label: string }[];
    /** Pre-pin the paste dialog to one variant (the เติมบัญชี button). */
    pin?: { variantId: string; label: string };
  } | null>(null);
  /** Product + package for the single-record Quick Add dialog (PIX-I03). */
  const [quickTarget, setQuickTarget] = useState<{
    id: string;
    name: string;
    variants: { id: string; label: string; stock: number }[];
    /** Pre-select the package (order handoff). */
    defaultVariantId?: string;
  } | null>(null);
  /** Product whose stored accounts are being browsed (review 2026-10-05). */
  const [codesTarget, setCodesTarget] = useState<{
    productId: string;
    productName: string;
    variants: { variantId: string; label: string }[];
  } | null>(null);
  // Client-side gating mirrors ROLE_PERMISSIONS so staff never see buttons
  // that would 403. While identity is still loading: show everything — the
  // server enforces the permission either way.
  const { identity } = useAdminIdentity();
  const perms = identity ? (ROLE_PERMISSIONS[identity.role] ?? []) : null;
  const canReveal = perms ? perms.includes('inventory:reveal') : true;
  const canVoid = perms ? perms.includes('inventory:void') : true;
  // The paste/quick-add gate moved to inventory:upload (PIX-I03), so the button
  // and the route agree for every role.
  const canUpload = perms ? perms.includes('inventory:upload') : true;
  // Editing a product row / hiding it writes through products:write.
  const canWrite = perms ? perms.includes('products:write') : true;

  const [loadFailed, setLoadFailed] = useState(false);

  /**
   * Newest load() wins: its AbortController supersedes any in-flight one.
   *
   * Quick Add calls load() after every saved account, so a cold first paint
   * and the post-save refreshes overlap. Without this, an older response (the
   * pre-add list) could land last and put the old stock back on screen — the
   * "พร้อมส่ง 0" banner after two added accounts.
   */
  const loadAbortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setLoading(true);
    setLoadFailed(false);
    try {
      const data = await adminJson<{
        items: InventoryItem[];
        moves: StockMoveRow[];
        orphans?: OrphanSummary;
        pendingDemand?: PendingDemandWindow;
      }>('/api/v1/admin/inventory', { signal: controller.signal });
      if (controller.signal.aborted || loadAbortRef.current !== controller) return;
      setItems(data.items);
      setMoves(data.moves);
      setOrphans(data.orphans ?? null);
      setPendingDemand(data.pendingDemand ?? null);
    } catch {
      if (controller.signal.aborted || loadAbortRef.current !== controller) return;
      setLoadFailed(true);
      setErr('โหลดสต๊อกไม่สำเร็จ');
    } finally {
      if (loadAbortRef.current === controller) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Retire one detached code.
   *
   * Goes through the ordinary void endpoint, which now distinguishes a code
   * with no variant: status flip + audit row, no stock decrement and no
   * StockMove. Asking before acting is deliberate — `voided` is terminal.
   */
  const retireOrphan = useCallback(
    async (row: OrphanSummary['codes'][number]) => {
      if (
        !confirm(
          `ปิดใช้งานโค้ด ${row.masked}?\nโค้ดนี้ไม่มีสินค้าอยู่แล้ว — สต๊อกจะไม่ถูกแตะและย้อนกลับไม่ได้`,
        )
      ) {
        return;
      }
      setRetiringCode(row.id);
      setErr(null);
      try {
        await adminJson<{ ok: boolean; detached?: boolean }>(
          `/api/v1/admin/inventory/codes/${row.id}/void`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: 'โค้ดไม่มีสินค้า (detached)' }),
          },
        );
        setMsg(`ปิดใช้งานโค้ด ${row.masked} แล้ว`);
        await load();
      } catch (e) {
        const code = e instanceof Error ? e.message : '';
        setErr(
          code.includes('FORBIDDEN')
            ? 'ไม่มีสิทธิ์ปิดใช้งานโค้ด'
            : code.includes('CODE_NOT_VOIDABLE')
              ? 'โค้ดนี้ถูกปิดใช้งานไปแล้ว'
              : 'ปิดใช้งานโค้ดไม่สำเร็จ',
        );
      } finally {
        setRetiringCode(null);
      }
    },
    [load],
  );

  /** Undo one bulk paste from its stock-history row (batchId correlation). */
  const [voidingBatch, setVoidingBatch] = useState<string | null>(null);
  const undoBatch = useCallback(
    async (m: StockMoveRow) => {
      if (
        !confirm(
          `ยกเลิกการวางรหัส ${m.delta} รหัสของ "${m.productName} · ${m.variantLabel}"?\n(รหัสที่ขายไปแล้วจะไม่ถูกแตะ)`,
        )
      ) {
        return;
      }
      setVoidingBatch(m.id);
      try {
        const r = await adminJson<{ voided: number; stockAfter: number }>(
          '/api/v1/admin/stock/bulk-void',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ batchId: m.refId }),
          },
        );
        setMsg(
          r.voided > 0
            ? `ยกเลิก ${r.voided} รหัสเรียบร้อย (เหลือ ${r.stockAfter})`
            : 'ชุดนี้ถูกยกเลิกไปแล้วหรือขายไปหมดแล้ว',
        );
        await load();
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        setErr(
          msg.includes('BATCH_NOT_FOUND')
            ? 'ไม่พบชุดรหัสนี้แล้ว'
            : msg.includes('FORBIDDEN')
              ? 'ไม่มีสิทธิ์ยกเลิกบัญชี'
              : 'ยกเลิกไม่สำเร็จ',
        );
      } finally {
        setVoidingBatch(null);
      }
    },
    [load],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const handoffVariantId = context?.variantId ?? null;
    return items.filter((i) => {
      // Order handoff: keep the product that owns the requested variant.
      if (focusOnly && handoffVariantId && !i.variants.some((v) => v.id === handoffVariantId)) {
        return false;
      }
      // Dashboard queue link (`?low=1`): only products at or below the alert
      // line, counted with the same product-level estimate the badge uses.
      if (lowOnly && !(i.isActive && i.estimatedAvailable <= LOW_STOCK_THRESHOLD)) return false;
      if (!showInactive && !i.isActive) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        (i.sku ?? '').toLowerCase().includes(q) ||
        i.categoryName.toLowerCase().includes(q)
      );
    });
  }, [items, query, showInactive, lowOnly, focusOnly, context]);

  // What the handoff banner can honestly say: the product and package it found,
  // and the shortfall measured with the same estimate the table prints.
  const contextVariantId = context?.variantId ?? null;
  const contextItem = contextVariantId
    ? (items.find((i) => i.variants.some((v) => v.id === contextVariantId)) ?? null)
    : null;
  const contextVariant = contextItem
    ? (contextItem.variants.find((v) => v.id === contextVariantId) ?? null)
    : null;
  const contextShort =
    contextVariant && context?.need
      ? Math.max(0, context.need - contextVariant.estimatedAvailable)
      : null;

  /**
   * The footer distinguishes two units that used to share one word:
   * products (rows) and inventory accounts (ready `GiftCode` rows). The old
   * line printed “{codeCount} ไอดี” with no product count, so a shop with one
   * product and zero stored accounts read “0” (PIX-I04 AC-02).
   */
  const displayedCodes = filtered.reduce((s, i) => s + i.codesAvailable, 0);
  const totalCodes = items.reduce((s, i) => s + i.codesAvailable, 0);

  // Alert on the estimate (what can be handed over now), not the typed number.
  const lowCount = items.filter(
    (i) => i.isActive && i.estimatedAvailable <= LOW_STOCK_THRESHOLD,
  ).length;

  // The dashboard's low-stock queue links here with `?low=1`; read it before
  // the first paint so the filtered list is what the operator sees.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('low') === '1') setLowOnly(true);
  }, []);

  // Order handoff. Read once, before the list settles, so the first paint is
  // already scoped to the variant that needs stock.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const variantId = params.get('variant');
    if (!variantId) return;
    const need = Number(params.get('need'));
    setContext({
      variantId,
      orderId: params.get('order'),
      orderNumber: params.get('number'),
      need: Number.isFinite(need) && need > 0 ? need : null,
    });
    setFocusOnly(true);
  }, []);

  const toggleActive = async (item: InventoryItem) => {
    setErr(null);
    setMsg(null);
    setToggling(item.id);
    try {
      await adminFetch(`/api/v1/admin/products/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      setMsg(item.isActive ? `ซ่อน ${item.name} ออกจากหน้าเว็บแล้ว` : `เปิดขาย ${item.name} แล้ว`);
      await load();
    } catch {
      setErr('บันทึกไม่สำเร็จ');
    } finally {
      setToggling(null);
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    const price = draft.price === '' ? null : Number(draft.price);
    const cost = draft.cost === '' ? null : Number(draft.cost);
    const stock = Number(draft.stock);
    if (draft.name.trim() === '') {
      setErr('ชื่อสินค้าห้ามว่าง');
      return;
    }
    if (
      (draft.price !== '' && (!Number.isFinite(price) || price! < 0)) ||
      (draft.cost !== '' && (!Number.isFinite(cost) || cost! < 0))
    ) {
      setErr('ราคา/ต้นทุนต้องเป็นตัวเลข ≥ 0');
      return;
    }
    if (!Number.isInteger(stock) || stock < 0) {
      setErr('สต๊อกต้องเป็นจำนวนเต็ม ≥ 0');
      return;
    }
    setErr(null);
    setSaving(true);
    try {
      // PATCH, not PUT: PUT treats the variants array as the complete set and
      // purges what it omits. Here one package is addressed by ITS OWN id (and
      // the timestamp it was read at), so the row is updated in place and no
      // other package can be removed by this form.
      const body: Record<string, unknown> = {
        name: draft.name.trim(),
        sku: draft.sku.trim() === '' ? null : draft.sku.trim(),
        description: draft.description.trim() === '' ? null : draft.description.trim(),
        imageUrl: draft.imageUrl.trim() === '' ? null : draft.imageUrl.trim(),
      };
      if (draft.variantCount === 1 && draft.variantId !== null) {
        body['variants'] = [
          {
            id: draft.variantId,
            price: price ?? 0,
            stock,
            cost,
            isActive: true,
            ...(draft.variantUpdatedAt
              ? { expectedUpdatedAt: draft.variantUpdatedAt }
              : {}),
          },
        ];
      }
      const res = await adminFetch(`/api/v1/admin/products/${draft.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        // adminFetch does NOT throw on 4xx — the old code reported "บันทึก…"
        // for a refused save. Surface the server's code instead.
        const failure = await safeJson<{ error?: string }>(res);
        throw new Error(failure.error ?? `HTTP ${res.status}`);
      }
      setMsg(`บันทึก ${draft.name} เรียบร้อย`);
      setDraft(null);
      await load();
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setErr(
        m.includes('SKU_TAKEN')
          ? 'SKU นี้ถูกใช้กับสินค้าอื่นแล้ว'
          : m.includes('STALE_VARIANT')
            ? 'แพ็กเกจนี้ถูกแก้ไขจากที่อื่นแล้ว — ปิดหน้านี้แล้วเปิดใหม่ก่อนบันทึก'
            : m.includes('VARIANT_NOT_FOUND')
              ? 'ไม่พบแพ็กเกจนี้แล้ว — ปิดหน้านี้แล้วเปิดใหม่'
              : m.includes('FORBIDDEN')
                ? 'ไม่มีสิทธิ์แก้ไขสินค้า'
                : 'บันทึกไม่สำเร็จ',
      );
    } finally {
      setSaving(false);
    }
  };

  /**
   * Row actions, shared by the table and the phone card.
   *
   * The two everyday actions stay visible; the account browser, the bulk paste,
   * per-product history and the visibility flip live in a permission-filtered
   * More menu. Building this once for both layouts is what keeps the phone from
   * drifting behind the desktop table.
   */
  const rowActions = (item: InventoryItem, layout: 'table' | 'card' = 'table') => {
    const asCard = layout === 'card';
    const action = asCard
      ? 'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line-subtle px-2.5 text-xs font-medium text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand'
      : 'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line-subtle text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand';
    const variantList = item.variants.filter((v) => v.isActive);

    const items: RowAction[] = [];
    if (item.variantId) {
      items.push({
        key: 'codes',
        label: 'ดูบัญชีที่เก็บไว้',
        icon: <Eye size={14} />,
        onSelect: () =>
          setCodesTarget({
            productId: item.id,
            productName: item.name,
            variants: item.variants.map((v) => ({ variantId: v.id, label: v.label })),
          }),
      });
    }
    items.push({
      key: 'packages',
      label: 'จัดการแพ็กเกจ',
      hint: 'เปิดหน้าสินค้าเพื่อเพิ่ม/แก้แพ็กเกจ',
      icon: <Layers size={14} />,
      href: '/management/products',
    });
    if (canUpload) {
      items.push({
        key: 'bulk',
        label: 'เติมหลายรายการ',
        hint: 'วางรหัสทีละหลายบรรทัด',
        icon: <Users size={14} />,
        onSelect: () =>
          setStockTarget({
            id: item.id,
            name: item.name,
            variants: variantList.map((v) => ({ id: v.id, label: v.label })),
          }),
      });
    }
    items.push({
      key: 'history',
      label: 'ประวัติของสินค้านี้',
      icon: <History size={14} />,
      onSelect: () => {
        setHistoryFor(item.name);
        setShowHistory(true);
      },
    });
    if (canWrite) {
      items.push({
        key: 'visibility',
        label: item.isActive ? 'ซ่อนจากหน้าเว็บ' : 'เปิดขาย',
        icon: item.isActive ? <EyeOff size={14} /> : <Eye size={14} />,
        dividerBefore: true,
        disabled: toggling === item.id,
        onSelect: () => void toggleActive(item),
      });
    }

    return (
      <div className={cn('flex items-center gap-1.5', asCard ? 'flex-wrap' : 'justify-end')}>
        {canUpload && variantList.length > 0 && (
          <button
            onClick={() =>
              setQuickTarget({
                id: item.id,
                name: item.name,
                variants: variantList.map((v) => ({ id: v.id, label: v.label, stock: v.stock })),
              })
            }
            aria-label={`เพิ่มบัญชีด่วน ${item.name}`}
            title="เพิ่มบัญชีด่วน (หนึ่งรายการ)"
            className={action}
          >
            <Zap size={14} />
            {asCard && <span>เพิ่มบัญชี</span>}
          </button>
        )}
        {canWrite && (
          <button
            onClick={() => setDraft(newDraft(item))}
            aria-label={`แก้ไข ${item.name}`}
            title="แก้ไขรายละเอียด"
            className={action}
          >
            <Edit2 size={14} />
            {asCard && <span>แก้ไข</span>}
          </button>
        )}
        <RowActionMenu label={`ตัวเลือกเพิ่มเติม ${item.name}`} items={items} />
      </div>
    );
  };

  /** Per-product history filter (the row's ประวัติ action) — null = all. */
  const shownMoves = historyFor ? moves.filter((m) => m.productName === historyFor) : moves;

  /** Undo chip, shared by the desktop table and the phone history cards. */
  const undoButton = (m: StockMoveRow) => {
    if (!m.refId || m.reason !== 'restock' || m.delta <= 0 || !canVoid) return null;
    return (
      <button
        type="button"
        disabled={voidingBatch === m.id}
        onClick={() => void undoBatch(m)}
        className="inline-flex items-center gap-1 rounded-full border border-line-subtle bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-fg-muted transition-colors hover:border-fg-error hover:text-fg-error disabled:opacity-50"
        title={`batch ${m.refId} — ยกเลิกการวางรหัสชุดนี้`}
      >
        <span className="font-mono">#{m.refId.slice(-6)}</span>
        {voidingBatch === m.id ? '…' : 'ยกเลิกชุดนี้'}
      </button>
    );
  };

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'คลังสินค้า' }]}>
      <div className="space-y-6">
        {/* Order handoff: the blocked order sent staff here for ONE package. */}
        {context && (
          <div
            data-testid="inventory-order-handoff"
            className="rounded-[10px] border border-line bg-surface-sunken p-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">
                  เติมตัวเลือกที่ขาดสำหรับคำสั่งซื้อ{' '}
                  {context.orderNumber ?? context.orderId ?? ''}
                </p>
                {contextItem && contextVariant ? (
                  <p className="mt-1 text-xs text-fg-secondary">
                    {contextItem.name} · {contextVariant.label || 'ตัวเลือกหลัก'} · ต้องใช้{' '}
                    {context.need ?? '—'} หน่วย · พร้อมส่ง {contextVariant.estimatedAvailable}
                    {contextShort !== null &&
                      (contextShort > 0 ? ` · ขาด ${contextShort}` : ' · พอส่งแล้ว')}
                  </p>
                ) : loading ? (
                  <p className="mt-1 text-xs text-fg-muted">กำลังหาตัวเลือกนี้ในคลัง…</p>
                ) : (
                  <p className="mt-1 text-xs text-fg-warning">
                    ไม่พบตัวเลือกนี้ในคลัง — สินค้าอาจถูกลบหรือปิดใช้งาน
                  </p>
                )}
                <p className="mt-1 text-[11px] text-fg-muted">
                  ตัวเลขเป็นค่าตอนเปิดลิงก์ · การพร้อมส่งใช้กฎเดียวกับคิวบนแดชบอร์ด
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canUpload && contextItem && contextVariant && (
                  <button
                    type="button"
                    onClick={() =>
                      setQuickTarget({
                        id: contextItem.id,
                        name: contextItem.name,
                        variants: contextItem.variants.map((v) => ({
                          id: v.id,
                          label: v.label,
                          stock: v.stock,
                        })),
                        defaultVariantId: context.variantId,
                      })
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-line-subtle bg-surface px-3 text-xs font-semibold text-fg hover:bg-surface-elevated"
                  >
                    <Zap size={14} /> เติมบัญชีให้ตัวเลือกนี้
                  </button>
                )}
                {context.orderId && perms?.includes('orders:read') && (
                  <Link
                    href={`/management/orders?order=${encodeURIComponent(context.orderId)}`}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-line-subtle bg-surface px-3 text-xs font-semibold text-fg hover:bg-surface-elevated"
                  >
                    กลับไปยังคำสั่งซื้อนี้
                  </Link>
                )}
                {context.orderId && perms && !perms.includes('orders:read') && (
                  <span className="max-w-[240px] text-[11px] text-fg-muted">
                    บทบาทนี้เปิดคำสั่งซื้อไม่ได้ — แจ้งผู้ดูแลคำสั่งซื้อเมื่อเติมของแล้ว
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setFocusOnly((v) => !v)}
                  className="inline-flex min-h-[36px] items-center rounded-[8px] border border-line-subtle bg-surface px-3 text-xs font-medium text-fg-secondary hover:bg-surface-elevated"
                >
                  {focusOnly ? 'แสดงสินค้าทั้งหมด' : 'แสดงเฉพาะสินค้านี้'}
                </button>
              </div>
            </div>
          </div>
        )}

        {lowOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-surface-sunken px-3 py-2 text-sm">
            <p className="text-fg-secondary">
              กำลังแสดง: <span className="font-semibold text-fg">สต็อกต่ำกว่าระดับแจ้งเตือน</span>{' '}
              ({filtered.length} สินค้า) — ใช้ตัวเลขประมาณการที่พร้อมส่งจริง
            </p>
            <button
              type="button"
              onClick={() => {
                setLowOnly(false);
                const params = new URLSearchParams(window.location.search);
                params.delete('low');
                const query = params.toString();
                window.history.replaceState(
                  null,
                  '',
                  `${window.location.pathname}${query ? `?${query}` : ''}`,
                );
              }}
              className="rounded-md border border-line-subtle bg-surface px-2.5 py-1 text-xs font-medium text-fg-secondary hover:bg-surface-elevated"
            >
              ล้างตัวกรอง
            </button>
          </div>
        )}

        {/* ── Header ── */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-fg">คลังสินค้า</h1>
            <p className="mt-1 text-sm text-fg-secondary">
              {items.length} รายการ · {items.filter((i) => i.isActive).length} แสดงบนเว็บ ·{' '}
              {items.filter((i) => !i.isActive).length} ซ่อนอยู่
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RowDensityToggle density={density} onToggle={toggleDensity} />
            {lowCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-oat-200 bg-[var(--bg-warning)] px-3 py-1.5 text-xs font-medium text-fg-warning dark:border-amber-700">
                <AlertTriangle size={13} /> ขายได้ใกล้หมด {lowCount} รายการ
              </span>
            )}
            {/* Slow-moving stock belongs here as well as under Reports: this is
                where staff act on it. Safe for every role that can reach this
                page — tests/admin-nav-sections.test.ts asserts anyone holding
                inventory:read also holds reports:read. */}
            <Link
              href="/management/reports/slow-stock"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-subtle bg-surface px-3 py-1.5 text-sm text-fg-secondary transition-colors hover:bg-surface-elevated"
            >
              <BarChart3 size={14} /> สินค้าค้างสต๊อก
            </Link>
            <button
              onClick={() => setShowHistory((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border border-line-subtle bg-surface px-3 py-1.5 text-sm text-fg-secondary transition-colors hover:bg-surface-elevated',
                showHistory && 'border-line-brand text-fg-brand',
              )}
            >
              <History size={14} /> ประวัติการจัดสต๊อก
            </button>
            <button
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-subtle bg-surface px-3 py-1.5 text-sm text-fg-secondary transition-colors hover:bg-surface-elevated"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> รีเฟรช
            </button>
          </div>
        </div>

        {(msg || err) && (
          <div
            className={cn(
              'rounded-lg border px-4 py-2.5 text-sm',
              err
                ? 'border-crimson-200 bg-coral-50 text-fg-error dark:border-crimson-700 dark:bg-crimson-900/40'
                : 'border-jade-500/40 bg-jade-500/15 text-fg-success',
            )}
          >
            {err ?? msg}
          </div>
        )}

        {/* ── Detached codes ──
            `available` codes whose product was hard-deleted count toward the
            totals but appear in no product row, so this is the only place they
            can be seen — and retired. */}
        {orphans && orphans.available > 0 && (
          <section className="rounded-xl border border-oat-200 bg-oat/40 p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-fg-warning">
              <AlertTriangle size={14} /> โค้ดที่ไม่มีสินค้า {orphans.available} รหัส
            </h2>
            <p className="mt-1 text-xs text-fg-secondary">
              โค้ดเหล่านี้ยังนับว่า “พร้อมขาย” แต่ไม่มีตัวเลือกสินค้าให้ขายแล้ว (สินค้าถูกลบถาวร)
              ปิดใช้งานได้โดยไม่กระทบสต๊อก · ทั้งระบบมีโค้ดแบบนี้ {orphans.total} รหัส
              {orphans.codes.length < orphans.available &&
                ` · แสดง ${orphans.codes.length} รายการแรก`}
            </p>
            <ul className="mt-3 space-y-1.5">
              {orphans.codes.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-line-subtle bg-surface px-3 py-1.5"
                >
                  <code className="font-mono text-xs text-fg-secondary">{c.masked}</code>
                  <span className="text-[11px] text-fg-placeholder">
                    {new Date(c.createdAt).toLocaleDateString('th-TH')}
                  </span>
                  <span className="flex-1" />
                  {/* Every role with `inventory:read` also holds
                      `inventory:void`, so this button needs no permission
                      branch — the API still enforces it. */}
                  <button
                    type="button"
                    disabled={retiringCode === c.id}
                    onClick={() => void retireOrphan(c)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-line px-2.5 text-xs font-medium text-fg-error transition-colors hover:border-error disabled:opacity-50"
                    title="ปิดใช้งานโค้ดนี้ (ไม่กระทบสต๊อก)"
                  >
                    {retiringCode === c.id ? '…' : 'ปิดใช้งาน'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ── Filters ── */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อ, SKU/Type ID, หมวดหมู่…"
              className="w-full rounded-lg border border-line-subtle bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-fg-placeholder focus:border-line-brand"
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-fg-secondary">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="h-4 w-4 rounded border-line"
            />
            แสดงสินค้าที่ซ่อนอยู่
          </label>
        </div>

        {/* ── Availability help ──
            The five numbers below mean different things (PIX-I01), but the
            paragraph explaining them pushed the actual stock off a phone
            screen. It is still here — one tap away, in a native disclosure —
            and stays expandable on desktop too. */}
        <details className="rounded-lg border border-line-subtle bg-surface px-4 py-2.5 text-xs text-fg-muted">
          <summary className="cursor-pointer list-none font-medium text-fg-secondary marker:hidden [&::-webkit-details-marker]:hidden">
            สต๊อกแต่ละตัวหมายถึงอะไร
          </summary>
          <p className="mt-2 leading-relaxed">
            {AVAILABILITY_COPY.explanation}
            {pendingDemand &&
              ` · หน้าต่างออเดอร์ที่ยังไม่ชำระ: ${pendingDemand.windowMinutes} นาที`}
            {pendingDemand?.isReservation === false && ' · ตัวเลขนี้ไม่ใช่การจองสต๊อก'}
          </p>
        </details>

        {/* ── Product list — cards below lg, the full table from lg up ── */}
        {compact ? (
          <div className="space-y-3">
            {loadFailed ? (
              <CardState
                kind="error"
                title="โหลดคลังสินค้าไม่สำเร็จ"
                detail="การเชื่อมต่อหรือสิทธิ์อาจมีปัญหา — รายการว่างนี้ไม่ใช่สต๊อกศูนย์"
                onRetry={() => void load()}
              />
            ) : loading ? (
              <CardState kind="loading" title="กำลังโหลดคลังสินค้า…" />
            ) : filtered.length === 0 ? (
              <CardState
                kind="empty"
                title="ไม่พบสินค้าที่ตรงกับการค้นหา"
                detail={query ? 'ลองล้างคำค้นหรือเปิด “แสดงสินค้าที่ซ่อนอยู่”' : undefined}
              />
            ) : (
              filtered.map((item) => (
                <article
                  key={item.id}
                  aria-label={`การ์ดสินค้า ${item.name}`}
                  className={cn(
                    'rounded-xl border border-line-subtle bg-surface p-4',
                    !item.isActive && 'opacity-70',
                  )}
                >
                  <div className="flex items-start gap-3">
                    {item.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-lg border border-line-subtle object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold leading-snug text-fg">
                        {item.name}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-fg-placeholder">
                        {item.sku ?? '—'} · {item.categoryName}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                        item.isActive
                          ? 'border-jade-500/40 bg-jade-500/15 text-fg-success'
                          : 'border-line-subtle bg-surface-sunken text-fg-placeholder',
                      )}
                    >
                      {item.isActive ? 'แสดงบนเว็บ' : 'ซ่อน'}
                    </span>
                  </div>

                  {/* The three numbers PIX-I01 separated, per product. */}
                  <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-surface-sunken px-2 py-2 text-center">
                    <div>
                      <dt className="text-[10px] leading-tight text-fg-placeholder">สต๊อกที่กรอก</dt>
                      <dd
                        className={cn(
                          'tabular-nums text-sm font-semibold',
                          item.nominalStock === 0
                            ? 'text-fg-error'
                            : item.nominalStock <= LOW_STOCK_THRESHOLD
                              ? 'text-fg-warning'
                              : 'text-fg',
                        )}
                        title={
                          item.variantCount > 1
                            ? 'รวมทุกแพ็กเกจ — แยกตามแพ็กด้านล่าง'
                            : undefined
                        }
                      >
                        {item.nominalStock}
                      </dd>
                      {item.variantCount > 1 && (
                        <dd className="text-[9px] leading-tight text-fg-placeholder">รวมทุกแพ็ก</dd>
                      )}
                    </div>
                    <div>
                      <dt className="text-[10px] leading-tight text-fg-placeholder">โค้ดพร้อมใช้</dt>
                      <dd className="tabular-nums text-sm font-semibold text-fg-secondary">
                        {item.codesAvailable}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] leading-tight text-fg-placeholder">
                        คาดว่าจะขายได้
                      </dt>
                      <dd
                        className={cn(
                          'tabular-nums text-sm font-semibold',
                          item.estimatedAvailable === 0
                            ? 'text-fg-error'
                            : item.estimatedAvailable <= LOW_STOCK_THRESHOLD
                              ? 'text-fg-warning'
                              : 'text-fg',
                        )}
                      >
                        {item.estimatedAvailable}
                      </dd>
                      <dd className="text-[10px] leading-tight text-fg-placeholder">
                        ฐาน {item.baseSellable} · รอชำระ {item.pendingUnpaidDemand}
                      </dd>
                    </div>
                  </dl>

                  {item.variantCount > 1 && (
                    <>
                      <p className="mt-3 text-[11px] font-medium text-fg-muted">รายแพ็กเกจ</p>
                      <ul className="mt-1 space-y-1">
                        {item.variants.map((v) => (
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

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
                    <p className="text-sm font-medium tabular-nums text-fg">
                      {item.price === null ? '—' : `฿${item.price.toFixed(2)}`}
                    </p>
                    {rowActions(item, 'card')}
                  </div>
                </article>
              ))
            )}
          </div>
        ) : (
        <DataTable
          label="รายการสินค้าในคลัง"
          density={density}
          minWidth={900}
          columns={[
            { key: 'sku', label: 'SKU', width: 140 },
            { key: 'product', label: 'สินค้า', width: 260 },
            { key: 'category', label: 'หมวดหมู่', width: 150 },
            { key: 'price', label: 'ราคา', align: 'right', width: 110 },
            { key: 'stock', label: 'สต๊อกที่กรอก', align: 'center', width: 110 },
            { key: 'codes', label: 'โค้ดพร้อมใช้', align: 'center', width: 110 },
            { key: 'available', label: 'คาดว่าจะขายได้', align: 'center', width: 160 },
            { key: 'status', label: 'สถานะ', align: 'center', width: 110 },
            { key: 'actions', label: 'จัดการ', align: 'right', width: 170 },
          ]}
        >
          <tbody>
            {loadFailed ? (
              <TableRowState
                colSpan={9}
                kind="error"
                title="โหลดคลังสินค้าไม่สำเร็จ"
                detail="การเชื่อมต่อหรือสิทธิ์อาจมีปัญหา — ตารางว่างนี้ไม่ใช่สต๊อกศูนย์"
                onRetry={() => void load()}
              />
            ) : loading ? (
              <TableRowState colSpan={9} kind="loading" title="กำลังโหลดคลังสินค้า…" />
            ) : filtered.length === 0 ? (
              <TableRowState
                colSpan={9}
                kind="empty"
                title="ไม่พบสินค้าที่ตรงกับการค้นหา"
                detail={query ? 'ลองล้างคำค้นหรือเปิด “แสดงสินค้าที่ซ่อนอยู่”' : undefined}
              />
            ) : (
              filtered.map((item) => (
                <tr
                  key={item.id}
                  className={cn(
                    'border-b border-line-subtle transition-colors last:border-0 hover:bg-surface-elevated',
                    !item.isActive && 'opacity-55',
                  )}
                >
                  <td className="px-4 py-3 font-mono text-xs text-fg-secondary">
                    {item.sku ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {item.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageUrl}
                          alt=""
                          className="h-9 w-9 flex-shrink-0 rounded-lg border border-line-subtle object-cover"
                        />
                      )}
                      <div>
                        <p className="font-medium text-fg">{item.name}</p>
                        {item.variantCount > 1 && (
                          <>
                            <p className="text-xs text-fg-placeholder">
                              {item.variantCount} ตัวเลือก
                            </p>
                            {/* Package-level availability: the product total
                                alone hides which pack is actually sellable. */}
                            <ul className="mt-0.5 space-y-0.5">
                              {item.variants.map((v) => (
                                <li key={v.id} className="text-[10px] text-fg-placeholder">
                                  {v.label || 'ตัวเลือกหลัก'} — กรอก {v.nominalStock} · พร้อม{' '}
                                  {v.readyInventory} · รอชำระ {v.pendingUnpaidDemand} · ประมาณ{' '}
                                  {v.estimatedAvailable}
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-fg-secondary">{item.categoryName}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-fg">
                    {item.price === null ? '—' : `฿${item.price.toFixed(2)}`}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'tabular-nums',
                        'font-semibold',
                        item.nominalStock === 0
                          ? 'text-fg-error'
                          : item.nominalStock <= LOW_STOCK_THRESHOLD
                            ? 'text-fg-warning'
                            : 'text-fg',
                      )}
                      title={
                        item.variantCount > 1 ? 'รวมทุกแพ็กเกจ (ดูรายแพ็กใต้ชื่อสินค้า)' : undefined
                      }
                    >
                      {item.nominalStock}
                    </span>
                    {item.variantCount > 1 && (
                      <span className="mt-0.5 block text-[9px] text-fg-placeholder">รวมทุกแพ็ก</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums text-fg-secondary">
                    {item.codesAvailable}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'tabular-nums font-semibold',
                        item.estimatedAvailable === 0
                          ? 'text-fg-error'
                          : item.estimatedAvailable <= LOW_STOCK_THRESHOLD
                            ? 'text-fg-warning'
                            : 'text-fg',
                      )}
                    >
                      {item.estimatedAvailable}
                    </span>
                    <p className="mt-0.5 whitespace-nowrap text-[10px] text-fg-placeholder">
                      ฐาน {item.baseSellable} · รอชำระ {item.pendingUnpaidDemand}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        // `whitespace-nowrap` (6B): "แสดงบนเว็บ" wrapped to two
                        // lines in the 110px status column at 768.
                        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
                        item.isActive
                          ? 'border-jade-500/40 bg-jade-500/15 text-fg-success'
                          : 'border-line-subtle bg-surface-sunken text-fg-placeholder',
                      )}
                    >
                      {item.isActive ? 'แสดงบนเว็บ' : 'ซ่อน'}
                    </span>
                  </td>
                  <td className="px-4 py-3">{rowActions(item)}</td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>
        )}

        {/* Two units, two labels: rows displayed vs stored accounts ready. */}
        <p className="rounded-lg border border-line-subtle bg-surface px-4 py-2.5 text-sm text-fg-muted">
          แสดงผลลัพธ์ {filtered.length} สินค้า จากทั้งหมด {items.length} สินค้า
          <span className="text-fg-placeholder">
            {' '}
            · บัญชีพร้อมใช้ {displayedCodes} จากทั้งหมด {totalCodes} ไอดี
          </span>
        </p>

        {/* ── Stock move history ── */}
        {showHistory && (
          <div className="overflow-hidden rounded-xl border border-line-subtle bg-surface">
            <div className="flex flex-wrap items-center gap-2 border-b border-line-subtle bg-surface-elevated px-4 py-3">
              <p className="text-sm font-semibold text-fg">
                ประวัติการจัดสต๊อกล่าสุด ({shownMoves.length} รายการ)
              </p>
              {historyFor && (
                <button
                  type="button"
                  onClick={() => setHistoryFor(null)}
                  className="inline-flex items-center gap-1 rounded-full border border-line-brand bg-surface px-2.5 py-0.5 text-[11px] font-medium text-fg-brand hover:bg-peach-500/10"
                  title="แสดงประวัติของทุกสินค้า"
                >
                  เฉพาะ {historyFor} · ล้างตัวกรอง
                </button>
              )}
            </div>

            {compact ? (
              shownMoves.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-fg-placeholder">
                  ยังไม่มีประวัติการจัดสต๊อก
                </p>
              ) : (
                <ul className="divide-y divide-line-subtle">
                  {shownMoves.map((m) => (
                    <li key={m.id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-words text-sm text-fg">
                            {m.productName}
                            <span className="text-fg-placeholder"> · {m.variantLabel}</span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-fg-placeholder">
                            {new Date(m.createdAt).toLocaleString('th-TH')} ·{' '}
                            {REASON_LABELS[m.reason] ?? m.reason}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p
                            className={cn(
                              'tabular-nums text-sm font-semibold',
                              m.delta > 0 ? 'text-fg-success' : 'text-fg-error',
                            )}
                          >
                            {m.delta > 0 ? `+${m.delta}` : m.delta}
                          </p>
                          <p className="text-[11px] tabular-nums text-fg-placeholder">
                            คงเหลือ {m.stockAfter}
                          </p>
                        </div>
                      </div>
                      {(m.note || undoButton(m)) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {m.note && (
                            <span className="break-words text-[11px] text-fg-placeholder">
                              {m.note}
                            </span>
                          )}
                          {undoButton(m)}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-line-subtle text-left">
                      <th className="px-4 py-2.5 font-medium text-fg-secondary">เวลา</th>
                      <th className="px-4 py-2.5 font-medium text-fg-secondary">สินค้า</th>
                      <th className="px-4 py-2.5 text-center font-medium text-fg-secondary">
                        เปลี่ยนแปลง
                      </th>
                      <th className="px-4 py-2.5 text-center font-medium text-fg-secondary">
                        คงเหลือ
                      </th>
                      <th className="px-4 py-2.5 font-medium text-fg-secondary">เหตุผล</th>
                      <th className="px-4 py-2.5 font-medium text-fg-secondary">หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownMoves.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-fg-placeholder">
                          ยังไม่มีประวัติการจัดสต๊อก
                        </td>
                      </tr>
                    ) : (
                      shownMoves.map((m) => (
                        <tr key={m.id} className="border-b border-line-subtle last:border-0">
                          <td className="px-4 py-2.5 text-xs text-fg-placeholder">
                            {new Date(m.createdAt).toLocaleString('th-TH')}
                          </td>
                          <td className="px-4 py-2.5 text-fg">
                            {m.productName}
                            <span className="text-fg-placeholder"> · {m.variantLabel}</span>
                          </td>
                          <td
                            className={cn(
                              'px-4 py-2.5 text-center font-semibold',
                              m.delta > 0 ? 'text-fg-success' : 'text-fg-error',
                            )}
                          >
                            {m.delta > 0 ? `+${m.delta}` : m.delta}
                          </td>
                          <td className="px-4 py-2.5 text-center text-fg-secondary">
                            {m.stockAfter}
                          </td>
                          <td className="px-4 py-2.5 text-fg-secondary">
                            {REASON_LABELS[m.reason] ?? m.reason}
                            {undoButton(m) && <span className="ml-2">{undoButton(m)}</span>}
                          </td>
                          <td className="px-4 py-2.5 text-fg-placeholder">{m.note ?? '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Quick single-record add (PIX-I03) ── */}
      {quickTarget && (
        <QuickAddRecordDialog
          productId={quickTarget.id}
          productName={quickTarget.name}
          variants={quickTarget.variants}
          {...(quickTarget.defaultVariantId
            ? { defaultVariantId: quickTarget.defaultVariantId }
            : {})}
          onClose={() => setQuickTarget(null)}
          onSaved={(notice) => {
            setMsg(notice);
            setQuickTarget(null);
            void load();
          }}
          onAdded={(notice) => {
            // Save & add another keeps the dialog open; refresh the list behind
            // it without closing or stealing focus from the account field.
            setMsg(notice);
            void load();
          }}
        />
      )}

      {/* ── Bulk stock editor ── */}
      {stockTarget && (
        <BulkStockDialog
          productId={stockTarget.id}
          productName={stockTarget.name}
          variants={stockTarget.variants}
          {...(stockTarget.pin ? { pinVariant: stockTarget.pin } : {})}
          onClose={() => setStockTarget(null)}
          onSaved={() => void load()}
        />
      )}

      {codesTarget && (
        <VariantCodesDialog
          variantId={codesTarget.variants[0]!.variantId}
          variantLabel={codesTarget.variants[0]!.label}
          productName={codesTarget.productName}
          variants={codesTarget.variants}
          canReveal={canReveal}
          canVoid={canVoid}
          onAddStock={(variantId, label) => {
            setCodesTarget(null);
            setStockTarget({
              id: codesTarget.productId,
              name: codesTarget.productName,
              variants: (items.find((i) => i.id === codesTarget.productId)?.variants ?? [])
                .filter((v) => v.isActive)
                .map((v) => ({ id: v.id, label: v.label })),
              pin: { variantId, label },
            });
          }}
          onClose={() => setCodesTarget(null)}
          onChanged={() => void load()}
        />
      )}

      {/* ── Edit modal — bottom sheet on a phone, centred panel from sm ── */}
      {draft && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
          onClick={() => !saving && setDraft(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`แก้ไข ${draft.name}`}
            className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line-subtle bg-surface p-5 shadow-clay-lg sm:max-h-[90vh] sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-4 text-lg font-bold text-fg">แก้ไขสินค้า</h2>
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-fg-secondary">SKU</label>
                <input
                  value={draft.sku}
                  onChange={(e) => setDraft({ ...draft, sku: e.target.value.toUpperCase() })}
                  placeholder="เช่น NETFLIX_30_JO"
                  className="w-full rounded-lg border border-line-subtle bg-surface-elevated px-3 py-2 font-mono text-sm text-fg placeholder:text-fg-placeholder focus:border-line-brand"
                />
                <p className="mt-1 text-xs text-fg-placeholder">
                  รหัสสินค้า (ต้องไม่ซ้ำกับสินค้าอื่น)
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-fg-secondary">
                  ชื่อสินค้า *
                </label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full rounded-lg border border-line-subtle bg-surface-elevated px-3 py-2 text-sm text-fg focus:border-line-brand"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-fg-secondary">
                    ราคา (฿)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.price}
                    onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                    disabled={draft.variantCount > 1}
                    title={
                      draft.variantCount > 1 ? 'แก้ราคาตัวเลือกย่อยในหน้า "สินค้า" แทน' : undefined
                    }
                    className="w-full rounded-lg border border-line-subtle bg-surface-elevated px-3 py-2 text-sm text-fg focus:border-line-brand disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-fg-secondary">
                    ต้นทุน (฿)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.cost}
                    onChange={(e) => setDraft({ ...draft, cost: e.target.value })}
                    className="w-full rounded-lg border border-line-subtle bg-surface-elevated px-3 py-2 text-sm text-fg focus:border-line-brand"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-fg-secondary">
                    สต๊อก
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={draft.stock}
                    onChange={(e) => setDraft({ ...draft, stock: e.target.value })}
                    disabled={draft.variantCount > 1}
                    className="w-full rounded-lg border border-line-subtle bg-surface-elevated px-3 py-2 text-sm text-fg focus:border-line-brand disabled:opacity-50"
                  />
                </div>
              </div>
              {draft.variantCount > 1 && (
                <p className="rounded-lg border border-oat-200 bg-[var(--bg-warning)] px-3 py-2 text-xs text-fg-warning dark:border-amber-700">
                  สินค้านี้มี {draft.variantCount} ตัวเลือก — แก้ราคา/สต๊อกรายตัวเลือกในหน้า สินค้า
                </p>
              )}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-fg-secondary">
                  คำอธิบาย
                </label>
                <textarea
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  rows={3}
                  className="w-full resize-none rounded-lg border border-line-subtle bg-surface-elevated px-3 py-2 text-sm text-fg focus:border-line-brand"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-fg-secondary">
                  ลิงก์รูปภาพ (/products/...)
                </label>
                <input
                  value={draft.imageUrl}
                  onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                  placeholder="/products/example.png"
                  className="w-full rounded-lg border border-line-subtle bg-surface-elevated px-3 py-2 text-sm text-fg placeholder:text-fg-placeholder focus:border-line-brand"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setDraft(null)}
                disabled={saving}
                className="rounded-lg border border-line-subtle px-4 py-2 text-sm text-fg-secondary transition-colors hover:bg-surface-elevated disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                onClick={() => void saveDraft()}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-peach-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.02] hover:bg-peach-400 active:scale-95 disabled:opacity-50"
              >
                {saving && <Loader2 size={14} className="animate-spin" />} บันทึก
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
