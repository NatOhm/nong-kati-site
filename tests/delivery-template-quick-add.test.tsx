// @vitest-environment jsdom
/**
 * Template mode in Quick Add (PIX-I05-D, AC-09/AC-10).
 *
 * These are the three behaviours that protect a typed account:
 *
 *  - the picker appears only when the server says the feature is readable;
 *  - a preview pins a version, and a newer version is REPORTED with an explicit
 *    reload — the apply still sends the pinned version;
 *  - an archived template never strands the credentials: the dialog keeps every
 *    value and offers an explicit downgrade to the structured composer.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QuickAddRecordDialog } from '../src/app/management/inventory/QuickAddRecordDialog';

const adminFetch = vi.fn();
let postAnswer: (() => Promise<unknown>) | null = null;
let listVersion = 1;

vi.mock('@/lib/adminSession', () => ({
  adminFetch: (...args: unknown[]) => adminFetch(...args),
}));

const VARIANT = { id: 'v1', label: 'ONED 30 วัน', stock: 3 };

function templateVersion(version: number) {
  return {
    id: `dtv-${version}`,
    version,
    deliveryMethod: 'email',
    destinationKey: 'fld_7k2m9q4x1b8c',
    header: '✿シ ONED 30 วัน',
    fields: [
      { key: 'fld_7k2m9q4x1b8c', label: 'Mail', type: 'email', required: true },
      { key: 'fld_3v8n5r2t6wya', label: 'Pass', type: 'password', required: true },
    ],
    instructions: '✦ เข้าได้ 1 อุปกรณ์เท่านั้น',
  };
}

function templateList(version: number) {
  return {
    templates: [
      {
        id: 'dt1',
        name: 'ONED 30 วัน',
        variantId: null,
        isArchived: false,
        currentVersion: version,
        version: templateVersion(version),
      },
    ],
  };
}

function json(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function preview(extra: Record<string, unknown> = {}) {
  return {
    product: { id: 'p1', name: 'ONED' },
    variant: { id: 'v1', label: 'ONED 30 วัน', currentStock: 3 },
    count: 1,
    masked: '[บัญชี 8 บรรทัด · 186 ตัวอักษร]',
    length: 186,
    lines: 8,
    deliveryMethod: 'email',
    template: { id: 'dt1', name: 'ONED 30 วัน', version: 1 },
    templateStale: false,
    latestVersion: 1,
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  postAnswer = null;
  listVersion = 1;
  adminFetch.mockImplementation((path: string) => {
    const url = String(path);
    if (url.includes('/delivery-templates?')) {
      return Promise.resolve(json(templateList(listVersion)));
    }
    const versionMatch = /\/delivery-templates\/dt1\/versions\/(\d+)/.exec(url);
    if (versionMatch) {
      return Promise.resolve(json({ version: templateVersion(Number(versionMatch[1])) }));
    }
    if (url.includes('/stock/record') && postAnswer) return postAnswer();
    return Promise.reject(new Error(`unexpected fetch: ${url}`));
  });
});

afterEach(() => {
  cleanup();
});

function renderDialog(): { onSaved: ReturnType<typeof vi.fn> } {
  const onSaved = vi.fn();
  render(
    <QuickAddRecordDialog
      productId="p1"
      productName="ONED"
      variants={[VARIANT]}
      onClose={() => {}}
      onSaved={onSaved}
    />,
  );
  return { onSaved };
}

async function pickTemplate(): Promise<void> {
  await screen.findByLabelText('ใช้เทมเพลต');
  fireEvent.click(screen.getByLabelText('ใช้เทมเพลต'));
  await screen.findByText(/Mail/);
}

describe('template mode', () => {
  it('pre-selects the only candidate and pins its current version', async () => {
    renderDialog();
    await pickTemplate();

    expect(screen.getByText('✿シ ONED 30 วัน')).toBeTruthy();
    expect(screen.getByLabelText(/Pass/)).toBeTruthy();
    // The picker shows the candidate and no phantom "choose" state.
    expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('dt1');
  });

  it('sends values with the pinned version on preview', async () => {
    postAnswer = async () => json(preview());
    renderDialog();
    await pickTemplate();

    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'demo.one@example.com' } });
    fireEvent.change(screen.getByLabelText(/Pass/), { target: { value: 'Example-Pass-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'ตรวจตัวอย่าง' }));

    await screen.findByText(/ตัวอย่างที่ปิดบัง/);
    const post = adminFetch.mock.calls.find((call) => String(call[0]).includes('/stock/record'));
    expect(post).toBeTruthy();
    const body = JSON.parse(String((post![1] as RequestInit).body)) as Record<string, unknown>;
    expect(body['mode']).toBe('template');
    expect(body['templateId']).toBe('dt1');
    expect(body['templateVersion']).toBe(1);
    expect(body['templateValues']).toEqual({
      fld_7k2m9q4x1b8c: 'demo.one@example.com',
      fld_3v8n5r2t6wya: 'Example-Pass-01',
    });
    expect(screen.getByText(/ข้อความเต็มไม่ถูกส่งกลับมา/)).toBeTruthy();
  });

  it('reports a newer version, keeps the pinned one, and preserves values on reload', async () => {
    postAnswer = async () =>
      json(preview({ templateStale: true, latestVersion: 2, masked: '[บัญชี 8 บรรทัด · 186]' }));
    renderDialog();
    await pickTemplate();

    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'ตรวจตัวอย่าง' }));

    const stale = await screen.findByText(/มีเทมเพลตเวอร์ชันใหม่ \(v2\)/);
    expect(stale).toBeTruthy();

    // Reload adopts v2 and keeps the value for the stable key.
    fireEvent.click(screen.getByRole('button', { name: 'โหลด v2 ใหม่' }));
    expect(await screen.findByText(/โหลด v2 แล้ว/)).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByLabelText(/Mail/) as HTMLInputElement).value).toBe('a@example.com'),
    );
  });

  it('requires the operator to confirm a reassigned template before anything is stored', async () => {
    let posts = 0;
    postAnswer = async () => {
      posts += 1;
      if (posts === 1) {
        return json(
          {
            error: 'TEMPLATE_REBOUND_CONFIRM',
            message: 'เทมเพลตถูกย้ายไปแพ็กเกจอื่นหลังตรวจตัวอย่าง — ต้องยืนยันก่อนบันทึก',
            template: { id: 'dt1', name: 'ONED 30 วัน', version: 1 },
            movedToVariantId: 'v2',
          },
          409,
        );
      }
      return json({ ...preview({ templateRebound: true }), added: 1, duplicate: false, stockAfter: 4 });
    };
    const { onSaved } = renderDialog();
    await pickTemplate();

    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'moved@example.com' } });
    fireEvent.change(screen.getByLabelText(/Pass/), { target: { value: 'p' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกและปิด' }));

    // The confirmation is a STOP, not a notice after a write. (Matched on the
    // alert's textContent: the sentence is split by interpolations, so a text
    // matcher would only see fragments.)
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert').map((node) => node.textContent ?? '');
      expect(alerts.some((text) => text.includes('ถูกย้ายไป'))).toBe(true);
    });
    expect(posts).toBe(1);
    expect(onSaved).not.toHaveBeenCalled();
    const panel = screen
      .getAllByRole('alert')
      .find((node) => (node.textContent ?? '').includes('ถูกย้ายไป'))!;
    expect(panel.textContent).toContain('ยังไม่ได้บันทึกอะไร');

    fireEvent.click(screen.getByRole('button', { name: /ยืนยัน บันทึกตามเวอร์ชันที่เลือก/ }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());

    const calls = adminFetch.mock.calls.filter((call) => String(call[0]).includes('/stock/record'));
    const retry = JSON.parse(String((calls[1]![1] as RequestInit).body)) as Record<string, unknown>;
    // The retry carries the SAME pinned version and the explicit confirmation.
    expect(retry['templateVersion']).toBe(1);
    expect(retry['confirmRebound']).toBe(true);
  });

  it('returns to the package default after save and add another', async () => {
    postAnswer = async () => json({ ...preview(), added: 1, duplicate: false, stockAfter: 4 });
    const onAdded = vi.fn();
    render(
      <QuickAddRecordDialog
        productId="p1"
        productName="ONED"
        variants={[VARIANT, { id: 'v2', label: 'ONED 60 วัน', stock: 0 }]}
        defaultVariantId="v1"
        onClose={() => {}}
        onSaved={() => {}}
        onAdded={onAdded}
      />,
    );

    const select = (await screen.findByLabelText('แพ็กเกจ *')) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'v2' } });
    fireEvent.change(screen.getByLabelText('ข้อความส่งมอบ *'), {
      target: { value: 'a@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /บันทึกแล้วเพิ่มต่อ/ }));

    await waitFor(() => expect(onAdded).toHaveBeenCalled());

    // The next account is filed under the package the dialog was opened for,
    // not under the one the previous account used.
    expect((screen.getByLabelText('แพ็กเกจ *') as HTMLSelectElement).value).toBe('v1');
    expect((screen.getByLabelText('ข้อความส่งมอบ *') as HTMLTextAreaElement).value).toBe('');

    const post = adminFetch.mock.calls.find((call) => String(call[0]).includes('/stock/record'));
    const body = JSON.parse(String((post![1] as RequestInit).body)) as Record<string, unknown>;
    expect(body['variantId']).toBe('v2');
  });

  it('keeps every value and downgrades explicitly when the template was archived', async () => {
    postAnswer = async () => json({ error: 'TEMPLATE_ARCHIVED' }, 409);
    renderDialog();
    await pickTemplate();

    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText(/Pass/), { target: { value: 'secret-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกและปิด' }));

    await screen.findByText(/ถูกเก็บถาวรแล้ว/);
    const fallback = screen.getByRole('button', { name: 'บันทึกเป็นข้อความอิสระ' });
    fireEvent.click(fallback);

    // Structured mode now carries the template's header, labels and values.
    expect((screen.getByLabelText(/หัวข้อ/) as HTMLInputElement).value).toBe('✿シ ONED 30 วัน');
    expect((screen.getByLabelText('ชื่อช่องที่ 1') as HTMLInputElement).value).toBe('Mail');
    expect((screen.getByLabelText('ค่าช่องที่ 1') as HTMLInputElement).value).toBe('a@example.com');
    expect((screen.getByLabelText('ค่าช่องที่ 2') as HTMLInputElement).value).toBe('secret-01');
  });
});
