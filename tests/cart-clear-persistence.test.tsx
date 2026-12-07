// @vitest-environment jsdom
/**
 * clearCart() has to be durable the moment it returns.
 *
 * The QR success path in `src/app/checkout/page.tsx` does this:
 *
 *     clearCart();
 *     window.location.href = `/checkout/confirmation/${status.confirmationUuid}`;
 *
 * `clearCart()` only updated React state, and persistence lived in a
 * `useEffect` after the commit. The navigation starts in the same tick, so on a
 * busy page the document unloads before the effect runs and the purchase stays
 * in localStorage — the buyer's cart still shows the item they just paid for.
 *
 * It surfaced as an intermittent browser failure (`mobile-payment-flow` ›
 * QR success) because whether the effect wins the race depends on how busy the
 * main thread is: it passed 22/22 alone and failed inside the full suite, on a
 * different viewport each run.
 *
 * This suite pins the contract without any timing: call clearCart, then read
 * storage IMMEDIATELY — no act(), no effects flushed, no waiting.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';

import { CartProvider, useCartContext } from '@/providers/CartProvider';
import { getSessionKey } from '@/lib/cart';

type CartContextValue = ReturnType<typeof useCartContext>;

const ITEM = {
  id: 'line-1',
  variantId: 'variant-1',
  skuCode: 'NK-TEST-1',
  productNameTh: 'สินค้าทดสอบ',
  productNameEn: 'Test item',
  productSlug: 'test-item',
  variantLabel: '1 เดือน',
  thumbnailUrl: null,
  denominationThb: 100,
  unitPriceThb: 100,
  vatAmountThb: 0,
  quantity: 1,
  lineTotalThb: 100,
  inStock: true,
  availableQuantity: 5,
  maxQuantity: 5,
};

const STORAGE_KEY = 'nk_cart:v2';

function seedStoredCart(sessionKey: string): void {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      cartId: null,
      sessionKey,
      items: [ITEM],
      summary: {
        subtotalThb: 100,
        vatAmountThb: 0,
        totalAmountThb: 100,
        itemCount: 1,
        discountAmountThb: 0,
      },
      expiresAt: null,
    }),
  );
}

function storedLineCount(): number {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return 0;
  const parsed = JSON.parse(raw) as { items?: unknown[] };
  return Array.isArray(parsed.items) ? parsed.items.length : 0;
}

const apiRef: { current: CartContextValue | null } = { current: null };

/** The mounted provider context; the probe writes it on every render. */
function ctx(): CartContextValue {
  const value = apiRef.current;
  if (!value) throw new Error('cart context not mounted');
  return value;
}

function Probe(): null {
  apiRef.current = useCartContext();
  return null;
}

async function mountWithSeededCart(): Promise<void> {
  localStorage.clear();
  const sessionKey = getSessionKey();
  seedStoredCart(sessionKey);
  apiRef.current = null;
  render(
    <CartProvider>
      <Probe />
    </CartProvider>,
  );
  await waitFor(() => expect(ctx().isLoaded).toBe(true));
  expect(ctx().itemCount).toBe(1);
}

describe('clearCart durability', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('writes the empty cart to storage synchronously, before any effect can run', async () => {
    await mountWithSeededCart();
    expect(storedLineCount()).toBe(1);

    // Deliberately NOT wrapped in act(): this is the unload race — the caller
    // navigates immediately, so effects never get a chance to flush.
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ctx().clearCart();
    const lines = storedLineCount();
    errors.mockRestore();

    expect(lines).toBe(0);
  });

  it('still persists a normal add after a clear (the write-through did not bypass the effect)', async () => {
    await mountWithSeededCart();
    act(() => ctx().clearCart());
    await waitFor(() => expect(ctx().itemCount).toBe(0));

    // The clear claimed `lastWrittenJsonRef`; a later edit must still be written.
    const { quantity: _q, lineTotalThb: _l, ...rest } = ITEM;
    act(() => ctx().addItem({ ...rest, variantId: 'variant-2', id: 'line-2' }, 2));
    await waitFor(() => expect(ctx().itemCount).toBe(2));
    await waitFor(() => expect(storedLineCount()).toBe(1));

    // ...and a quantity change after that is persisted too.
    act(() => ctx().updateQuantity('variant-2', 3));
    await waitFor(() => {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = JSON.parse(raw ?? '{"items":[]}') as {
        items: { variantId: string; quantity: number; lineTotalThb: number }[];
      };
      const line = parsed.items.find((i) => i.variantId === 'variant-2');
      expect(line?.quantity).toBe(3);
      expect(line?.lineTotalThb).toBe(300);
    });
  });

  it('does not write the pre-clear cart back after the commit', async () => {
    await mountWithSeededCart();
    act(() => ctx().clearCart());
    await waitFor(() => expect(ctx().itemCount).toBe(0));

    // A second render cycle is exactly where a stale effect would resurrect it.
    act(() => ctx().updateQuantity('variant-1', 1));
    await waitFor(() => expect(storedLineCount()).toBe(0));
  });

  it('still leaves the in-memory cart empty once React commits', async () => {
    await mountWithSeededCart();
    act(() => ctx().clearCart());
    await waitFor(() => expect(ctx().itemCount).toBe(0));
    expect(ctx().cart?.items).toHaveLength(0);
    expect(storedLineCount()).toBe(0);
  });
});

/**
 * SHOP-02: a product page/card rendered before the last code sold can still
 * carry stock > 0 into the cart. `addItem` used to mark such a line inStock and
 * take the quantity as given, so the reject came at checkout after the whole
 * form was filled. The cart now refuses zero deliverable units and clamps to
 * what the page said was available.
 */
describe('addItem availability guard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  async function mountEmpty(): Promise<void> {
    apiRef.current = null;
    render(
      <CartProvider>
        <Probe />
      </CartProvider>,
    );
    await waitFor(() => expect(ctx().isLoaded).toBe(true));
  }

  it('does not add a stale line with no deliverable units', async () => {
    await mountEmpty();
    act(() => ctx().addItem({ ...ITEM, inStock: false, availableQuantity: 0, maxQuantity: 0 }, 1));
    expect(ctx().cart?.items).toHaveLength(0);
  });

  it('clamps the requested quantity to the available units', async () => {
    await mountEmpty();
    act(() => ctx().addItem({ ...ITEM, availableQuantity: 2, maxQuantity: 10 }, 5));
    const line = ctx().cart?.items[0];
    expect(line?.quantity).toBe(2);
    expect(line?.lineTotalThb).toBe(200);
  });
});
