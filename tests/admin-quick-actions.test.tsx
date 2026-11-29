// @vitest-environment jsdom
/**
 * PIX-I04 quick actions and phone cards.
 *
 * Three things this batch promised and this gate pins:
 *
 *   1. The per-row More menu is a real menu: trigger announces `aria-haspopup`,
 *      ArrowUp/ArrowDown move between items, Escape closes and returns focus to
 *      the trigger, and a chosen action runs exactly once.
 *   2. The phone layout is a CARDS layout, not the desktop table squeezed: at a
 *      compact viewport the page renders card articles with per-package nominal
 *      stock, ready accounts and the sellable estimate, and no <table> at all.
 *      One tree at a time — never both, which would duplicate every control's
 *      accessible name.
 *   3. The desktop table still renders at `md` and up.
 *
 * `matchMedia` is the seam: jsdom has no layout, so the hook is driven by a
 * stub that reports either a compact (<=1023px) or a desktop viewport.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/layout/AdminShell', () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/feedback/DeleteConfirmDialog', () => ({
  DeleteConfirmDialog: () => null,
  useDeleteFlow: () => ({ busy: false, target: null }),
}));
vi.mock('../src/app/management/products/ImportDialog', () => ({ ImportDialog: () => null }));
vi.mock('../src/app/management/products/BulkPricingDialog', () => ({ BulkPricingDialog: () => null }));
vi.mock('../src/app/management/products/BulkStockDialog', () => ({ BulkStockDialog: () => null }));
vi.mock('../src/app/management/inventory/VariantCodesDialog', () => ({
  VariantCodesDialog: () => null,
}));
vi.mock('../src/app/management/inventory/QuickAddRecordDialog', () => ({
  QuickAddRecordDialog: () => null,
}));
vi.mock('@/api/adminCatalog', () => ({ adminDeleteProductPermanent: vi.fn() }));

const adminFetch = vi.fn();

vi.mock('@/lib/adminSession', () => ({
  adminFetch: (...args: unknown[]) => adminFetch(...args),
  adminJson: async (path: string) => {
    const res = (await adminFetch(path)) as { ok: boolean; json: () => Promise<unknown> };
    if (!res.ok) throw new Error('HTTP_ERROR');
    return res.json();
  },
  hasAdminSession: () => false,
}));

import { RowActionMenu } from '@/components/admin/RowActionMenu';
import { useCompactViewport } from '@/components/admin/useCompactViewport';
import AdminProductsPage from '../src/app/management/products/page';
import AdminInventoryPage from '../src/app/management/inventory/page';

/* ── viewport stub ─────────────────────────────────────────────────────── */

let viewportMatches = false;
let viewportListeners: Array<() => void> = [];

function setViewport(compact: boolean): void {
  viewportMatches = compact;
}

function emitViewportChange(): void {
  for (const listener of viewportListeners) listener();
}

beforeEach(() => {
  vi.clearAllMocks();
  viewportMatches = false;
  viewportListeners = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: viewportMatches,
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => {
      viewportListeners.push(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      viewportListeners = viewportListeners.filter((l) => l !== listener);
    },
    addListener: (listener: () => void) => {
      viewportListeners.push(listener);
    },
    removeListener: (listener: () => void) => {
      viewportListeners = viewportListeners.filter((l) => l !== listener);
    },
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/* ── fixtures ──────────────────────────────────────────────────────────── */

const PRODUCT = {
  id: 'p1',
  name: 'เน็ตฟลิกซ์พรีเมียม',
  slug: 'netflix-premium',
  description: null,
  shortDescription: null,
  imageUrl: null,
  categoryId: 'c1',
  categoryName: 'สตรีมมิง',
  isActive: true,
  isFeatured: false,
  tags: [],
  createdAt: new Date().toISOString(),
  variants: [
    {
      id: 'v1',
      label: '30 วัน',
      price: 129,
      cost: 90,
      memberPrice: null,
      dealerPrice: null,
      stock: 10,
      codesAvailable: 8,
      nominalStock: 10,
      readyInventory: 8,
      baseSellable: 8,
      pendingUnpaidDemand: 1,
      estimatedAvailable: 7,
      isActive: true,
      sortOrder: 0,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'v2',
      label: '90 วัน',
      price: 299,
      cost: 210,
      memberPrice: null,
      dealerPrice: null,
      stock: 3,
      codesAvailable: 2,
      nominalStock: 3,
      readyInventory: 2,
      baseSellable: 2,
      pendingUnpaidDemand: 0,
      estimatedAvailable: 2,
      isActive: true,
      sortOrder: 1,
      updatedAt: new Date().toISOString(),
    },
  ],
};

const INVENTORY_ITEM = {
  id: 'p1',
  variantId: 'v1',
  variantLabel: '30 วัน',
  variantCount: 2,
  sku: 'NETFLIX_30',
  name: 'เน็ตฟลิกซ์พรีเมียม',
  categoryName: 'สตรีมมิง',
  imageUrl: null,
  description: null,
  price: 129,
  cost: 90,
  stock: 10,
  codesAvailable: 10,
  nominalStock: 13,
  readyInventory: 10,
  baseSellable: 10,
  pendingUnpaidDemand: 1,
  estimatedAvailable: 9,
  isActive: true,
  isFeatured: false,
  variants: [
    {
      id: 'v1',
      label: '30 วัน',
      stock: 10,
      codesAvailable: 8,
      nominalStock: 10,
      readyInventory: 8,
      baseSellable: 8,
      pendingUnpaidDemand: 1,
      estimatedAvailable: 7,
      updatedAt: new Date().toISOString(),
      isActive: true,
    },
    {
      id: 'v2',
      label: '90 วัน',
      stock: 3,
      codesAvailable: 2,
      nominalStock: 3,
      readyInventory: 2,
      baseSellable: 2,
      pendingUnpaidDemand: 0,
      estimatedAvailable: 2,
      updatedAt: new Date().toISOString(),
      isActive: true,
    },
  ],
};

function mockAdminApi(): void {
  adminFetch.mockImplementation(async (url: unknown) => {
    if (url === '/api/v1/admin/products')
      return { ok: true, status: 200, json: async () => [PRODUCT] };
    if (url === '/api/v1/admin/categories')
      return { ok: true, status: 200, json: async () => ({ categories: [{ id: 'c1', name: 'สตรีมมิง' }] }) };
    if (url === '/api/v1/admin/tags') return { ok: true, status: 200, json: async () => ({ tags: [] }) };
    if (url === '/api/v1/admin/inventory')
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [INVENTORY_ITEM],
          moves: [],
          orphans: { total: 0, available: 0, codes: [] },
          pendingDemand: { windowMinutes: 30, cutoff: '', isReservation: false },
        }),
      };
    throw new Error(`unexpected fetch ${String(url)}`);
  });
}

/* ── 1. the More menu ──────────────────────────────────────────────────── */

describe('RowActionMenu', () => {
  it('opens as a menu and supports Arrow keys plus Escape-to-trigger', async () => {
    const onFirst = vi.fn();
    render(
      <RowActionMenu
        label="ตัวเลือกของ A"
        items={[
          { key: 'first', label: 'หนึ่ง', onSelect: onFirst },
          { key: 'second', label: 'สอง' },
          { key: 'third', label: 'สาม' },
        ]}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'ตัวเลือกของ A' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'ตัวเลือกของ A' });
    const items = within(menu).getAllByRole('menuitem');
    expect(items).toHaveLength(3);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    await waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(items[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('runs the selected action once and closes the menu', async () => {
    const onSelect = vi.fn();
    render(
      <RowActionMenu
        label="ตัวเลือกของ B"
        items={[{ key: 'only', label: 'ทำ', onSelect }]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'ตัวเลือกของ B' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'ทำ' }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });
});

/* ── 2. the hook ───────────────────────────────────────────────────────── */

describe('useCompactViewport', () => {
  function Probe(): React.JSX.Element {
    return <span>{useCompactViewport() ? 'compact' : 'wide'}</span>;
  }

  it('follows the media query in both directions', () => {
    setViewport(true);
    render(<Probe />);
    expect(screen.getByText('compact')).toBeTruthy();

    act(() => {
      setViewport(false);
      emitViewportChange();
    });
    expect(screen.getByText('wide')).toBeTruthy();
  });
});

/* ── 3. the pages ──────────────────────────────────────────────────────── */

describe('phone layouts', () => {
  it('products: cards with per-package numbers, no table', async () => {
    setViewport(true);
    mockAdminApi();
    render(<AdminProductsPage />);

    const card = await screen.findByRole('article', { name: 'การ์ดสินค้า เน็ตฟลิกซ์พรีเมียม' });
    expect(screen.queryByRole('table')).toBeNull();
    expect(within(card).getByText('พร้อมส่ง')).toBeTruthy();
    expect(within(card).getByText(/กรอก 10 · พร้อม 8 · ประมาณ 7/)).toBeTruthy();
    expect(within(card).getByText(/กรอก 3 · พร้อม 2 · ประมาณ 2/)).toBeTruthy();
    // AC-01: the summary is the SUM of the packages (10+3 / 8+2 / 7+2),
    // not the first package's numbers.
    expect(within(card).getByText('13')).toBeTruthy();
    expect(within(card).getByText(/รวมทุกแพ็กเกจ/)).toBeTruthy();
    expect(
      within(card).getByRole('button', { name: 'ตัวเลือกเพิ่มเติม เน็ตฟลิกซ์พรีเมียม' }),
    ).toBeTruthy();
    // Everyday actions stay one tap away.
    expect(within(card).getByRole('button', { name: 'แก้ไขด่วน เน็ตฟลิกซ์พรีเมียม' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'จัดการสต๊อก เน็ตฟลิกซ์พรีเมียม' })).toBeTruthy();
  });

  it('inventory: cards with the three stock numbers and expandable help', async () => {
    setViewport(true);
    mockAdminApi();
    render(<AdminInventoryPage />);

    const card = await screen.findByRole('article', { name: 'การ์ดสินค้า เน็ตฟลิกซ์พรีเมียม' });
    expect(screen.queryByRole('table')).toBeNull();
    expect(within(card).getByText('สต๊อกที่กรอก')).toBeTruthy();
    expect(within(card).getByText('โค้ดพร้อมใช้')).toBeTruthy();
    expect(within(card).getByText(/กรอก 10 · พร้อม 8 · ประมาณ 7/)).toBeTruthy();
    // AC-01: aggregate nominal (10+3), not the primary package's 10.
    expect(within(card).getByText('13')).toBeTruthy();
    expect(within(card).getByText('รวมทุกแพ็ก')).toBeTruthy();
    // AC-02: product rows and account counts are separate units.
    expect(
      screen.getByText(/แสดงผลลัพธ์ 1 สินค้า จากทั้งหมด 1 สินค้า/),
    ).toBeTruthy();
    expect(screen.getByText(/บัญชีพร้อมใช้ 10 จากทั้งหมด 10 ไอดี/)).toBeTruthy();
    // The long explanation is a native disclosure, not a wall of text.
    const help = screen.getByText('สต๊อกแต่ละตัวหมายถึงอะไร');
    expect(help.closest('details')).not.toBeNull();
  });

  it('desktop keeps the table and drops the cards', async () => {
    setViewport(false);
    mockAdminApi();
    render(<AdminProductsPage />);

    const table = await screen.findByRole('table', { name: 'รายการสินค้า' });
    expect(within(table).getByText('เน็ตฟลิกซ์พรีเมียม')).toBeTruthy();
    // The editable stock cell is explicitly the primary package; the line
    // beneath it is the aggregate the card shows.
    expect(
      within(table).getByText('สต๊อกที่กรอก (แพ็กหลัก) / รวมทุกแพ็ก'),
    ).toBeTruthy();
    expect(within(table).getByText(/รวม พร้อม 10/)).toBeTruthy();
    expect(screen.queryByRole('article', { name: /การ์ดสินค้า/ })).toBeNull();
    expect(screen.getByText(/แสดงผล 1 รายการ · เผยแพร่ 1 รายการ/)).toBeTruthy();
  });
});
