// @vitest-environment jsdom
/**
 * Admin mobile drawer accessibility gate (Batch 1 follow-up, 2026-11-27).
 *
 * The drawer is `role="dialog" aria-modal="true"` below `md`, but it used to be
 * modal in name only: Tab walked straight out into the page behind it, and the
 * page behind it kept scrolling under the open menu. Both are accessibility
 * defects, not polish — a keyboard user is trapped in the page content with no
 * visible focus, and a touch user drags the menu off-screen while trying to
 * scroll the list it covers.
 *
 * This gate pins the four behaviours the shell owes the user: focus enters the
 * drawer, Tab/Shift+Tab cycle inside it, Escape closes it, focus returns to the
 * opener, and `body` scrolling is locked for exactly as long as it is open.
 */
import type { ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ children, ...rest }: ComponentProps<'a'>) => <a {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/management/dashboard' }));

import { AdminSidebar } from '@/components/layout/AdminSidebar';

/** Mirrors DRAWER_FOCUSABLE in the component; kept in the test on purpose. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function draw(open: boolean, onCloseMobile = vi.fn()) {
  return (
    <AdminSidebar
      role="super_admin"
      collapsed={false}
      onToggle={() => {}}
      mobileOpen={open}
      onCloseMobile={onCloseMobile}
    />
  );
}

function stopsIn(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.closest('[hidden]'),
  );
}

beforeEach(() => {
  // The drawer focuses itself on the next frame; run it synchronously.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  // ReleaseBadge asks for /api/v1/version on mount; never settle, so no state
  // update escapes the test.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => undefined)),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.style.overflow = '';
});

describe('admin mobile drawer accessibility', () => {
  it('locks body scrolling while open and restores the previous value on close', () => {
    document.body.style.overflow = 'auto';
    const { rerender } = render(draw(true));
    expect(document.body.style.overflow).toBe('hidden');

    rerender(draw(false));
    expect(document.body.style.overflow).toBe('auto');
  });

  it('restores scrolling when the drawer unmounts while open', () => {
    const { unmount } = render(draw(true));
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });

  it('moves focus into the dialog when it opens', () => {
    render(draw(true));
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'เมนูแอดมิน' }));
  });

  it('wraps Tab at the end and Shift+Tab at the start', () => {
    render(draw(true));
    const dialog = screen.getByRole('dialog', { name: 'เมนูแอดมิน' });
    const stops = stopsIn(dialog);
    expect(stops.length).toBeGreaterThan(2);
    const first = stops[0];
    const last = stops[stops.length - 1];
    expect(first && last).toBeTruthy();
    if (!first || !last) return;

    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('Tab from the panel itself enters the first stop, not the page behind it', () => {
    render(draw(true));
    const dialog = screen.getByRole('dialog', { name: 'เมนูแอดมิน' });
    const stops = stopsIn(dialog);
    dialog.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(stops[0] ?? null);
  });

  it('closes on Escape', () => {
    const onCloseMobile = vi.fn();
    render(draw(true, onCloseMobile));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseMobile).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the opener when it closes', () => {
    const opener = document.createElement('button');
    opener.textContent = 'open menu';
    document.body.append(opener);
    opener.focus();

    const onCloseMobile = vi.fn();
    const { rerender } = render(draw(true, onCloseMobile));
    // Focus moved into the drawer...
    expect(document.activeElement).not.toBe(opener);

    rerender(draw(false, onCloseMobile));
    // ...and came back to the control that opened it.
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
