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

import {
  QuickAddRecordDialog,
  chooseDefaultTemplate,
  maskPreviewValue,
} from '../src/app/management/inventory/QuickAddRecordDialog';

const adminFetch = vi.fn();
let postAnswer: (() => Promise<unknown>) | null = null;
let listVersion = 1;
let listOverride: unknown[] | null = null;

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
  if (listOverride) return { templates: listOverride };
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
  listOverride = null;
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
  // `Mail` appears twice on purpose: once as the entry label, once in the
  // formatted preview panel.
  await screen.findAllByText(/Mail/);
}

describe('template mode', () => {
  it('pre-selects the only candidate and pins its current version', async () => {
    renderDialog();
    await pickTemplate();

    expect(screen.getAllByText('✿シ ONED 30 วัน').length).toBeGreaterThan(0);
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

    await screen.findByText(/ผลตรวจจากเซิร์ฟเวอร์/);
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

  // ── AC-02: the draft is never discarded without a question ──────────────

  it('asks before a package change would throw away typed values', async () => {
    render(
      <QuickAddRecordDialog
        productId="p1"
        productName="ONED"
        variants={[VARIANT, { id: 'v2', label: 'ONED 60 วัน', stock: 0 }]}
        defaultVariantId="v1"
        onClose={() => {}}
        onSaved={() => {}}
      />,
    );
    fireEvent.change(await screen.findByLabelText('ข้อความส่งมอบ *'), {
      target: { value: 'keep-me@example.com' },
    });

    fireEvent.change(screen.getByLabelText('แพ็กเกจ *'), { target: { value: 'v2' } });

    // The change is a question, and the select still shows the old package.
    const panel = await screen.findByRole('alert');
    expect(panel.textContent).toContain('และล้างค่าที่กรอกไว้');
    expect((screen.getByLabelText('แพ็กเกจ *') as HTMLSelectElement).value).toBe('v1');

    fireEvent.click(screen.getByRole('button', { name: 'ไม่เปลี่ยน เก็บค่าต่อ' }));
    expect((screen.getByLabelText('แพ็กเกจ *') as HTMLSelectElement).value).toBe('v1');
    expect((screen.getByLabelText('ข้อความส่งมอบ *') as HTMLTextAreaElement).value).toBe(
      'keep-me@example.com',
    );

    fireEvent.change(screen.getByLabelText('แพ็กเกจ *'), { target: { value: 'v2' } });
    fireEvent.click(await screen.findByRole('button', { name: 'ยืนยัน เปลี่ยนและล้างค่า' }));
    await waitFor(() =>
      expect((screen.getByLabelText('แพ็กเกจ *') as HTMLSelectElement).value).toBe('v2'),
    );
  });

  it('asks before a template change would throw away typed values', async () => {
    listOverride = [
      {
        id: 'dt1',
        name: 'ONED 30 วัน',
        variantId: 'v1',
        isArchived: false,
        currentVersion: 1,
        version: templateVersion(1),
      },
      {
        id: 'dt2',
        name: 'ONED ทุกแพ็กเกจ',
        variantId: null,
        isArchived: false,
        currentVersion: 1,
        version: templateVersion(1),
      },
    ];
    renderDialog();
    await pickTemplate();
    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'keep@example.com' } });

    fireEvent.change(screen.getByLabelText('เทมเพลต *'), { target: { value: 'dt2' } });

    const panel = await screen.findByRole('alert');
    expect(panel.textContent).toContain('ONED ทุกแพ็กเกจ');
    // Still the previous template, still the typed value.
    expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('dt1');
    expect((screen.getByLabelText(/Mail/) as HTMLInputElement).value).toBe('keep@example.com');

    fireEvent.click(screen.getByRole('button', { name: 'ยืนยัน เปลี่ยนและล้างค่า' }));
    await waitFor(() =>
      expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('dt2'),
    );
    expect((screen.getByLabelText(/Mail/) as HTMLInputElement).value).toBe('');
  });

  it('keeps the draft when the pinned template no longer matches the package', async () => {
    postAnswer = async () => json({ error: 'TEMPLATE_SCOPE_MISMATCH' }, 409);
    renderDialog();
    await pickTemplate();
    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'scoped@example.com' } });
    fireEvent.change(screen.getByLabelText(/Pass/), { target: { value: 'p1' } });
    fireEvent.click(screen.getByRole('button', { name: 'ตรวจตัวอย่าง' }));

    await screen.findByText(/ถูกย้ายไปแพ็กเกจอื่นแล้ว/);
    expect((screen.getByLabelText(/Mail/) as HTMLInputElement).value).toBe('scoped@example.com');
    expect((screen.getByLabelText(/Pass/) as HTMLInputElement).value).toBe('p1');
    expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('dt1');
  });

  it('never writes the draft to browser storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderDialog();
    await pickTemplate();
    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'private@example.com' } });
    fireEvent.change(screen.getByLabelText(/Pass/), { target: { value: 'secret' } });
    await waitFor(() => expect(setItem).not.toHaveBeenCalled());
    setItem.mockRestore();
  });

  // ── AC-03: the next account starts from the package default ─────────────

  it('drops a one-account template override and restores the package default', async () => {
    listOverride = [
      {
        id: 'dt1',
        name: 'ONED 30 วัน',
        variantId: 'v1',
        isArchived: false,
        currentVersion: 1,
        version: templateVersion(1),
      },
      {
        id: 'dt2',
        name: 'ONED สำรอง',
        variantId: null,
        isArchived: false,
        currentVersion: 1,
        version: templateVersion(1),
      },
    ];
    postAnswer = async () => json({ ...preview(), added: 1, duplicate: false, stockAfter: 4 });
    const onAdded = vi.fn();
    render(
      <QuickAddRecordDialog
        productId="p1"
        productName="ONED"
        variants={[VARIANT]}
        defaultVariantId="v1"
        onClose={() => {}}
        onSaved={() => {}}
        onAdded={onAdded}
      />,
    );
    await pickTemplate();
    // The package's own template is the default; the operator overrides it.
    expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('dt1');
    fireEvent.change(screen.getByLabelText('เทมเพลต *'), { target: { value: 'dt2' } });
    await waitFor(() =>
      expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('dt2'),
    );
    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText(/Pass/), { target: { value: 'p' } });
    fireEvent.click(screen.getByRole('button', { name: /บันทึกแล้วเพิ่มต่อ/ }));

    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    // Values cleared, override dropped, default template back.
    await waitFor(() =>
      expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('dt1'),
    );
    expect((screen.getByLabelText(/Mail/) as HTMLInputElement).value).toBe('');
    expect(screen.getByText(/ใช้เทมเพลตเริ่มต้น/)).toBeTruthy();
  });

  it('reports an ambiguous default instead of choosing one', async () => {
    listOverride = [
      { id: 'dt1', name: 'A', variantId: null, isArchived: false, currentVersion: 1, version: templateVersion(1) },
      { id: 'dt2', name: 'B', variantId: null, isArchived: false, currentVersion: 1, version: templateVersion(1) },
    ];
    renderDialog();
    await screen.findByLabelText('ใช้เทมเพลต');
    fireEvent.click(screen.getByLabelText('ใช้เทมเพลต'));
    await screen.findByText(/เลือกเองเพื่อไม่ให้ใช้ผิด/);
    expect((screen.getByLabelText('เทมเพลต *') as HTMLSelectElement).value).toBe('');
  });

  // ── AC-04: the preview is formatted, and it masks ────────────────────────

  it('renders a formatted preview with masked sensitive values', async () => {
    renderDialog();
    await pickTemplate();
    fireEvent.change(screen.getByLabelText(/Mail/), { target: { value: 'person@example.com' } });
    fireEvent.change(screen.getByLabelText(/Pass/), { target: { value: 'TopSecret-01' } });

    const panel = document.getElementById('qa-preview')!;
    expect(panel.textContent).toContain('ตัวอย่างการส่งมอบ');
    expect(panel.textContent).toContain('✿シ ONED 30 วัน');
    expect(panel.textContent).toContain('✦ เข้าได้ 1 อุปกรณ์เท่านั้น');
    // Email partially masked, password fully masked, never the plaintext.
    expect(panel.textContent).toContain('p•••••@example.com');
    expect(panel.textContent).not.toContain('TopSecret-01');
    expect(panel.textContent).not.toContain('person@example.com');
  });

  it('collapses the preview on a phone and expands it from the keyboard-usable toggle', async () => {
    renderDialog();
    await pickTemplate();
    const toggle = screen.getByRole('button', { name: /ตัวอย่างการส่งมอบ/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('qa-preview')!.className).toContain('hidden');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('qa-preview')!.className).not.toContain('hidden');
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

describe('preview helpers (AC-04)', () => {
  it('masks passwords and codes fully, emails partially, and keeps text readable', () => {
    expect(maskPreviewValue('password', 'TopSecret-01')).toBe('••••••••••…');
    expect(maskPreviewValue('code', '12345678')).toBe('••••••••');
    expect(maskPreviewValue('email', 'person@example.com')).toBe('p•••••@example.com');
    expect(maskPreviewValue('text', 'ONED 30 วัน')).toBe('ONED 30 วัน');
    expect(maskPreviewValue('password', '')).toBe('');
    expect(maskPreviewValue('email', 'not-an-email')).toBe('••••••••');
  });

  it('prefers a package template, then one product-wide default, and refuses to guess', () => {
    const scoped = { id: 'a', variantId: 'v1' };
    const productWide = { id: 'b', variantId: null };
    expect(chooseDefaultTemplate([productWide, scoped], 'v1')).toEqual({
      kind: 'pick',
      template: scoped,
    });
    expect(chooseDefaultTemplate([productWide], 'v1')).toEqual({
      kind: 'pick',
      template: productWide,
    });
    expect(chooseDefaultTemplate([scoped, { id: 'c', variantId: 'v1' }], 'v1')).toEqual({
      kind: 'ambiguous',
    });
    expect(chooseDefaultTemplate([productWide, { id: 'd', variantId: null }], 'v1')).toEqual({
      kind: 'ambiguous',
    });
    // Templates exist, but none covers this package and there is no default.
    expect(chooseDefaultTemplate([{ id: 'e', variantId: 'v2' }], 'v1')).toEqual({ kind: 'none' });
    expect(chooseDefaultTemplate([], 'v1')).toEqual({ kind: 'none' });
  });
});
