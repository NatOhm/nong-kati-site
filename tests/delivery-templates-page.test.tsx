// @vitest-environment jsdom
/**
 * The templates screen (PIX-I05 AC-01/AC-05).
 *
 * Two behaviours only exist in the wiring, not in the server:
 *
 *  - archiving is asked about before the PATCH, and declining writes nothing;
 *  - saving an edit that changes BOTH the scope/name and the definition sends
 *    ONE request, so a refused version cannot leave the template moved.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DeliveryTemplatesPage from '../src/app/management/delivery-templates/page';

vi.mock('@/components/layout/AdminShell', () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/layout/useAdminIdentity', () => ({
  useAdminIdentity: () => ({
    identity: { id: 'a1', email: 'a@example.test', role: 'super_admin' },
    loading: false,
  }),
}));

const adminFetch = vi.fn();
const adminJson = vi.fn();

vi.mock('@/lib/adminSession', () => ({
  adminFetch: (...args: unknown[]) => adminFetch(...args),
  adminJson: (...args: unknown[]) => adminJson(...args),
}));

const PRODUCT = {
  id: 'p1',
  name: 'ONED',
  variants: [
    { id: 'v1', label: 'ONED 30 วัน' },
    { id: 'v2', label: 'ONED 60 วัน' },
  ],
};

function templateRow(over: Record<string, unknown> = {}) {
  return {
    id: 'dt1',
    name: 'ONED 30 วัน',
    productId: 'p1',
    variantId: null,
    scopeKey: 'product:p1',
    isArchived: false,
    currentVersion: 1,
    updatedAt: new Date('2026-11-29T00:00:00Z').toISOString(),
    version: {
      id: 'dtv1',
      version: 1,
      deliveryMethod: 'email',
      destinationKey: 'fld_7k2m9q4x1b8c',
      header: '✿シ ONED 30 วัน',
      fields: [
        { key: 'fld_7k2m9q4x1b8c', label: 'Mail', type: 'email', required: true },
      ],
      instructions: '✦ เข้าได้ 1 อุปกรณ์เท่านั้น',
      contentHash: 'a'.repeat(64),
      createdAt: new Date('2026-11-29T00:00:00Z').toISOString(),
    },
    ...over,
  };
}

function ok(body: unknown, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: async () => body });
}

beforeEach(() => {
  vi.clearAllMocks();
  adminJson.mockImplementation((path: string) => {
    if (String(path).includes('/admin/products')) return Promise.resolve([PRODUCT]);
    return Promise.reject(new Error(`unexpected adminJson: ${path}`));
  });
  adminFetch.mockImplementation((path: string) => {
    const url = String(path);
    if (url.includes('/delivery-templates?')) return ok({ templates: [templateRow()] });
    if (url.includes('/versions')) return ok({ currentVersion: 2, version: {} }, 201);
    return ok({ template: templateRow() });
  });
});

afterEach(() => {
  cleanup();
});

async function renderPage(): Promise<void> {
  render(<DeliveryTemplatesPage />);
  await screen.findAllByText('ONED 30 วัน');
}

describe('delivery templates screen', () => {
  it('asks before archiving and writes nothing if the operator declines', async () => {
    await renderPage();
    fireEvent.click(screen.getAllByLabelText(/เก็บถาวร ONED 30 วัน/)[0]!);

    const dialog = await screen.findByRole('dialog', { name: /เก็บถาวร ONED 30 วัน/ });
    expect(dialog.textContent).toContain('กู้คืนได้ทุกเมื่อ');
    // Nothing has been written yet.
    expect(
      adminFetch.mock.calls.some(
        (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /เก็บถาวร ONED 30 วัน/ })).toBeNull(),
    );
    expect(
      adminFetch.mock.calls.some(
        (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toBe(false);
  });

  it('archives after the confirmation', async () => {
    await renderPage();
    fireEvent.click(screen.getAllByLabelText(/เก็บถาวร ONED 30 วัน/)[0]!);
    const dialog = await screen.findByRole('dialog', { name: /เก็บถาวร ONED 30 วัน/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'เก็บถาวร' }));

    await waitFor(() => {
      const patch = adminFetch.mock.calls.find(
        (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
      );
      expect(patch).toBeTruthy();
      expect(JSON.parse(String((patch![1] as RequestInit).body))).toEqual({ isArchived: true });
    });
  });

  it('sends scope and definition in ONE request when both change', async () => {
    await renderPage();
    fireEvent.click(screen.getAllByRole('button', { name: 'แก้ไข ONED 30 วัน' })[0]!);

    fireEvent.change(await screen.findByLabelText('ชื่อเทมเพลต *', { exact: false }), {
      target: { value: 'ONED 60 วัน' },
    });
    fireEvent.change(screen.getByDisplayValue('ทุกแพ็กเกจของสินค้านี้'), {
      target: { value: 'v2' },
    });
    fireEvent.change(screen.getByDisplayValue('✿シ ONED 30 วัน'), {
      target: { value: '✿シ ONED 60 วัน' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      const posts = adminFetch.mock.calls.filter((call) =>
        String(call[0]).includes('/versions'),
      );
      expect(posts).toHaveLength(1);
    });

    const calls = adminFetch.mock.calls.filter(
      (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
    );
    // No separate rename/move request: that is what used to land alone.
    expect(calls).toHaveLength(0);

    const body = JSON.parse(
      String(
        (adminFetch.mock.calls.find((call) => String(call[0]).includes('/versions'))![1] as RequestInit)
          .body,
      ),
    ) as Record<string, unknown>;
    expect(body['assignment']).toEqual({ name: 'ONED 60 วัน', variantId: 'v2' });
    expect(typeof body['expectedVersion']).toBe('number');
  });

  it('warns when the heading names another package of the product', async () => {
    await renderPage();
    fireEvent.click(screen.getAllByRole('button', { name: 'แก้ไข ONED 30 วัน' })[0]!);
    // Scope deepened to the 60-day package while the heading still says 30.
    fireEvent.change(await screen.findByDisplayValue('ทุกแพ็กเกจของสินค้านี้'), {
      target: { value: 'v2' },
    });
    await screen.findByRole('status');
    expect(screen.getByRole('status').textContent).toContain('ONED 30 วัน');
  });
});
