// @vitest-environment jsdom
/**
 * Save & Add Another — the state matrix that makes it safe (PIX-I04 §A).
 *
 * The point of the feature is to type many accounts without retyping the
 * reusable parts (product, package, delivery method, header, instructions).
 * The point of the GATE is that convenience never costs a record:
 *
 *   - fields are cleared ONLY after the server confirms `added === 1`;
 *   - an HTTP 200 with `added: 0` (duplicate, no-op) is NOT a save — the draft
 *     stays on screen and nothing is cleared;
 *   - validation, stale-write and network failures preserve the typed text;
 *   - two clicks in the same tick send one request, not two.
 *
 * PIX-I05 adds a template-discovery request when the dialog opens (flag off or
 * no permission answers 404 and the template mode stays hidden). The fetch mock
 * therefore routes by URL; the POST answer is queued explicitly.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QuickAddRecordDialog } from '../src/app/management/inventory/QuickAddRecordDialog';

const adminFetch = vi.fn();
let postAnswer: (() => Promise<unknown>) | null = null;

vi.mock('@/lib/adminSession', () => ({
  adminFetch: (...args: unknown[]) => adminFetch(...args),
}));

const VARIANT = { id: 'v1', label: '30 วัน', stock: 5 };

function summary(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    product: { id: 'p1', name: 'Netflix Premium' },
    variant: { id: 'v1', label: '30 วัน', currentStock: 5 },
    count: 1,
    masked: '[บัญชี 1 บรรทัด · 18 ตัวอักษร]',
    length: 18,
    lines: 1,
    deliveryMethod: 'email',
    ...extra,
  };
}

function ok(body: unknown): { ok: true; status: number; json: () => Promise<unknown> } {
  return { ok: true, status: 200, json: async () => body };
}

function fail(body: unknown, status: number): { ok: false; status: number; json: () => Promise<unknown> } {
  return { ok: false, status, json: async () => body };
}

function queuePost(answer: () => Promise<unknown>): void {
  postAnswer = answer;
}

function renderDialog(): { onSaved: ReturnType<typeof vi.fn>; onAdded: ReturnType<typeof vi.fn> } {
  const onSaved = vi.fn();
  const onAdded = vi.fn();
  render(
    <QuickAddRecordDialog
      productId="p1"
      productName="Netflix Premium"
      variants={[VARIANT]}
      onClose={() => {}}
      onSaved={onSaved}
      onAdded={onAdded}
    />,
  );
  return { onSaved, onAdded };
}

const rawBox = (): HTMLTextAreaElement =>
  screen.getByLabelText(/ข้อความส่งมอบ/) as HTMLTextAreaElement;

beforeEach(() => {
  vi.clearAllMocks();
  postAnswer = null;
  adminFetch.mockImplementation((path: string) => {
    if (String(path).includes('/delivery-templates?')) {
      // Default: feature disabled (and therefore no template control).
      return Promise.resolve(fail({ error: 'FEATURE_DISABLED' }, 404));
    }
    if (postAnswer) return postAnswer();
    return Promise.reject(new Error(`unexpected fetch: ${String(path)}`));
  });
});

afterEach(() => {
  cleanup();
});

describe('save and add another', () => {
  it('clears the account fields only after a confirmed add, keeping package and method', async () => {
    queuePost(async () => ok(summary({ added: 1, duplicate: false, stockAfter: 6 })));
    const { onSaved, onAdded } = renderDialog();

    fireEvent.change(rawBox(), { target: { value: 'mail : a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกแล้วเพิ่มต่อ' }));

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('เพิ่ม 1 บัญชี');
    expect(status.textContent).toContain('พร้อมขาย 6');

    // The record is gone; the reusable context is not.
    expect(rawBox().value).toBe('');
    expect((screen.getByLabelText('แพ็กเกจ *') as HTMLSelectElement).value).toBe('v1');
    expect(screen.getByRole('option', { name: /สต๊อกที่กรอก 6/ })).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onAdded).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(
      (screen.getByRole('button', { name: 'บันทึกแล้วเพิ่มต่อ' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('never treats a 200 with added:0 as a save — duplicate keeps the draft', async () => {
    queuePost(async () => ok(summary({ added: 0, duplicate: true })));
    const { onSaved } = renderDialog();

    fireEvent.change(rawBox(), { target: { value: 'mail : a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกและปิด' }));

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('มีอยู่แล้ว');
    expect(rawBox().value).toBe('mail : a@example.com');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('treats a 200 that reports no count as a no-op, not a success', async () => {
    queuePost(async () => ok(summary()));
    const { onSaved } = renderDialog();

    fireEvent.change(rawBox(), { target: { value: 'mail : a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกแล้วเพิ่มต่อ' }));

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('ไม่ได้เพิ่มบัญชี');
    expect(rawBox().value).toBe('mail : a@example.com');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('preserves the draft on a stale-write refusal', async () => {
    queuePost(async () => fail({ error: 'STALE_STOCK' }, 409));
    renderDialog();

    fireEvent.change(rawBox(), { target: { value: 'mail : a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกแล้วเพิ่มต่อ' }));

    await screen.findByRole('alert');
    expect(rawBox().value).toBe('mail : a@example.com');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('preserves the draft when the network fails', async () => {
    queuePost(async () => {
      throw new Error('offline');
    });
    renderDialog();

    fireEvent.change(rawBox(), { target: { value: 'mail : a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกและปิด' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('เชื่อมต่อไม่สำเร็จ');
    expect(rawBox().value).toBe('mail : a@example.com');
  });

  it('sends exactly one request for two clicks in the same tick', async () => {
    let release: (value: unknown) => void = () => {};
    queuePost(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    renderDialog();

    fireEvent.change(rawBox(), { target: { value: 'mail : a@example.com' } });
    const button = screen.getByRole('button', { name: 'บันทึกแล้วเพิ่มต่อ' });
    fireEvent.click(button);
    fireEvent.click(button);

    // One POST; the discovery GET is separate and already resolved.
    const posts = adminFetch.mock.calls.filter((call) => String(call[0]).includes('/stock/record'));
    expect(posts).toHaveLength(1);

    release(ok(summary({ added: 1, duplicate: false, stockAfter: 6 })));
    await screen.findByRole('status');
    expect(
      adminFetch.mock.calls.filter((call) => String(call[0]).includes('/stock/record')),
    ).toHaveLength(1);
  });

  it('retains delivery method, header and instructions but clears every value', async () => {
    queuePost(async () => ok(summary({ added: 1, duplicate: false, stockAfter: 6 })));
    renderDialog();

    fireEvent.click(screen.getByLabelText('กรอกเป็นช่อง'));
    fireEvent.change(screen.getByLabelText(/หัวข้อ/), { target: { value: 'NETFLIX 30 วัน' } });
    fireEvent.change(screen.getByLabelText('ค่าช่องที่ 1'), {
      target: { value: 'a@example.com' },
    });
    fireEvent.change(screen.getByLabelText('ค่าช่องที่ 2'), { target: { value: 'pass-1234' } });
    fireEvent.change(screen.getByLabelText(/หมายเหตุเพิ่มเติม/), {
      target: { value: 'ใช้ได้ถึง 4-9-26' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'บันทึกแล้วเพิ่มต่อ' }));
    await screen.findByRole('status');

    expect((screen.getByLabelText(/หัวข้อ/) as HTMLInputElement).value).toBe('NETFLIX 30 วัน');
    expect((screen.getByLabelText(/หมายเหตุเพิ่มเติม/) as HTMLTextAreaElement).value).toBe(
      'ใช้ได้ถึง 4-9-26',
    );
    expect((screen.getByLabelText('ช่องทางส่งมอบ *') as HTMLSelectElement).value).toBe('email');
    expect((screen.getByLabelText('ชื่อช่องที่ 1') as HTMLInputElement).value).toBe('อีเมล');
    expect((screen.getByLabelText('ค่าช่องที่ 1') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('ค่าช่องที่ 2') as HTMLInputElement).value).toBe('');
    expect(
      (screen.getByRole('button', { name: 'บันทึกแล้วเพิ่มต่อ' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('does not submit a header-only structured record', async () => {
    renderDialog();
    fireEvent.click(screen.getByLabelText('กรอกเป็นช่อง'));
    fireEvent.change(screen.getByLabelText(/หัวข้อ/), { target: { value: 'NETFLIX 30 วัน' } });

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'บันทึกและปิด' }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    expect(
      adminFetch.mock.calls.filter((call) => String(call[0]).includes('/stock/record')),
    ).toHaveLength(0);
  });

  it('hides the template mode when the discovery request is refused', async () => {
    renderDialog();
    await waitFor(() => expect(adminFetch).toHaveBeenCalled());
    expect(screen.queryByLabelText('ใช้เทมเพลต')).toBeNull();
  });
});
