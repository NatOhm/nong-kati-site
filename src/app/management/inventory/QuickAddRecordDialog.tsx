'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCheck, Loader2, Plus, X, Zap } from 'lucide-react';

import { adminFetch } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';
import {
  DELIVERY_METHODS,
  composeStructuredRecord,
  deliveryMethodOption,
  recordErrorMessage,
  type DeliveryMethod,
  type StructuredField,
} from '@/lib/deliveryRecord';
import { cn } from '@/utils/cn';

/**
 * Quick Add — ONE delivery record into ONE explicitly chosen package (PIX-I03).
 *
 * Why a second add surface exists next to the bulk paste: the paste dialog makes
 * the operator pick a format and a separator, then round-robins records across
 * packages. Adding a single account that way is easy to get wrong (wrong
 * format, wrong package), and there was no way to say "this one goes here".
 *
 * Raw and structured entry produce the SAME text record — the structured form
 * is a composer, not a second storage shape — so a record added here is
 * indistinguishable from a pasted one and historical delivery is unaffected.
 * The preview is masked server-side; the full record never comes back.
 */

interface VariantOption {
  id: string;
  label: string;
  stock: number;
}

interface PreviewResponse {
  product: { id: string; name: string };
  variant: { id: string; label: string; currentStock: number };
  count: number;
  masked: string;
  length: number;
  lines: number;
  deliveryMethod: DeliveryMethod;
  error?: string;
  reason?: string;
  message?: string;
}

interface ApplyResponse extends PreviewResponse {
  added: number;
  duplicate: boolean;
  stockAfter?: number;
}

const RAW_TEMPLATE = `✅ Mail : example@email.com
✅ pass : demo-pass-123
    Exp : 4-9-26`;

export function QuickAddRecordDialog({
  productId,
  productName,
  variants,
  defaultVariantId,
  onClose,
  onSaved,
  onAdded,
}: {
  productId: string;
  productName: string;
  variants: VariantOption[];
  defaultVariantId?: string;
  onClose: () => void;
  /** Save & close: the parent closes the dialog and refreshes its list. */
  onSaved: (notice: string) => void;
  /** Save & add another: the parent refreshes in the background, dialog stays. */
  onAdded?: (notice: string) => void;
}): React.JSX.Element {
  const [variantId, setVariantId] = useState(
    defaultVariantId ?? variants[0]?.id ?? '',
  );
  const [mode, setMode] = useState<'raw' | 'structured'>('raw');
  const [raw, setRaw] = useState('');
  const [method, setMethod] = useState<DeliveryMethod>('email');
  const [header, setHeader] = useState('');
  const [fields, setFields] = useState<StructuredField[]>(() =>
    deliveryMethodOption('email').fields.map((label, i) => ({ label, value: i === 0 ? '' : '' })),
  );
  const [instructions, setInstructions] = useState('');
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [busy, setBusy] = useState<'preview' | 'save' | 'save-another' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  /**
   * Stock after each confirmed add, so the package label stops showing the
   * number the dialog was opened with. `stockAfter` comes from the write
   * itself, never from a guess made here.
   */
  const [stockAfterAdd, setStockAfterAdd] = useState<Record<string, number>>({});
  /**
   * Synchronous single-flight guard. `busy` disables the buttons, but React
   * state lands a render later; a double click in that gap would send the
   * record twice. The ref closes the gap (the server's `codeHash` is still the
   * backstop, but the second request must not even leave the dialog).
   */
  const inFlight = useRef(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const firstValueRef = useRef<HTMLInputElement>(null);

  const variant = variants.find((v) => v.id === variantId) ?? null;
  const option = deliveryMethodOption(method);
  const stockFor = (v: VariantOption): number => stockAfterAdd[v.id] ?? v.stock;

  /** Same text the server will compose — shown so the operator can compare. */
  const composed = useMemo(() => {
    if (mode === 'raw') return raw;
    return composeStructuredRecord({ header, fields, instructions });
  }, [mode, raw, header, fields, instructions]);

  /**
   * What may be submitted is the ACCOUNT, not the chrome around it. A
   * structured entry with only a header or only instructions would compose a
   * non-empty record that carries no credential — saving it would burn a
   * stock row (and complicate delivery). Those fields are reusable context,
   * so they are deliberately not enough on their own.
   */
  const dirty =
    mode === 'raw'
      ? raw.trim() !== ''
      : fields.some((f) => f.value.trim() !== '') ||
        (method === 'text' && instructions.trim() !== '');

  function changeMethod(next: DeliveryMethod): void {
    setMethod(next);
    setFields(deliveryMethodOption(next).fields.map((label) => ({ label, value: '' })));
    setPreview(null);
  }

  function patchField(index: number, patch: Partial<StructuredField>): void {
    setFields((arr) => arr.map((f, i) => (i === index ? { ...f, ...patch } : f)));
    setPreview(null);
  }

  function body(apply: boolean): Record<string, unknown> {
    return {
      productId,
      variantId,
      mode,
      ...(mode === 'raw'
        ? { raw }
        : {
            structured: {
              header,
              fields,
              instructions,
            },
            deliveryMethod: method,
          }),
      apply,
    };
  }

  /**
   * Clear only what belongs to the account that was just stored: the record
   * itself (and its field values). The chosen product, package, delivery
   * method, header and reusable instructions survive — they describe the next
   * account, not this one. Nothing is cleared until the server has confirmed
   * `added === 1`.
   */
  function clearAccountFields(): void {
    if (mode === 'raw') {
      setRaw('');
      window.setTimeout(() => rawRef.current?.focus(), 0);
      return;
    }
    setFields((arr) => arr.map((f) => ({ ...f, value: '' })));
    window.setTimeout(() => firstValueRef.current?.focus(), 0);
  }

  async function send(apply: boolean, keepOpen = false): Promise<void> {
    if (inFlight.current) return;
    if (!variant) {
      setError('เลือกแพ็กเกจก่อนบันทึก');
      return;
    }
    if (!dirty) {
      setError('ยังไม่มีข้อความส่งมอบ');
      return;
    }
    inFlight.current = true;
    setBusy(apply ? (keepOpen ? 'save-another' : 'save') : 'preview');
    setError(null);
    if (apply) setNotice(null);
    try {
      const res = await adminFetch('/api/v1/admin/stock/record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body(apply)),
      });
      const data = await safeJson<(PreviewResponse & Partial<ApplyResponse>) & { error?: string; reason?: string }>(
        res,
      );
      if (!res.ok) {
        // Nothing is cleared here: a rejected record must stay on screen so a
        // typo can be corrected instead of retyped.
        setError(
          recordErrorMessage(
            data.reason ?? data.error,
            data.message ?? 'บันทึกบัญชีไม่สำเร็จ',
          ),
        );
        return;
      }
      setPreview(data);
      if (!apply) return;

      // An HTTP 200 is not proof that a record was stored. The server's own
      // count is: `added` comes from `createMany().count`. 0 means duplicate or
      // no-op — keep the draft, say so, and do not close or clear.
      const added = typeof data.added === 'number' ? data.added : 0;
      if (added !== 1) {
        setNotice(
          data.duplicate
            ? 'บัญชีนี้มีอยู่แล้ว — ยังไม่ได้เพิ่ม และข้อความยังอยู่ครบ'
            : 'เซิร์ฟเวอร์ตอบกลับแต่ไม่ได้เพิ่มบัญชี — ข้อความยังอยู่ครบ ลองอีกครั้ง',
        );
        return;
      }

      const stockAfter =
        typeof data.stockAfter === 'number' && Number.isFinite(data.stockAfter)
          ? data.stockAfter
          : null;
      if (stockAfter !== null) {
        setStockAfterAdd((prev) => ({ ...prev, [variantId]: stockAfter }));
      }
      const success = `เพิ่ม 1 บัญชีเข้า “${data.variant.label}” แล้ว — พร้อมขาย ${
        stockAfter ?? '—'
      }`;

      if (keepOpen) {
        clearAccountFields();
        setPreview(null);
        setNotice(`${success} · กรอกบัญชีถัดไปได้เลย`);
        onAdded?.(success);
        return;
      }

      setDone(true);
      onSaved(success);
    } catch {
      // Network failure / aborted request: the typed record is the only copy.
      setError('เชื่อมต่อไม่สำเร็จ — ข้อความยังอยู่ครบ ลองอีกครั้ง');
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  // Escape closes, unless a save is in flight (a half-saved record must not
  // disappear behind a closed dialog).
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`เพิ่มบัญชีด่วน ${productName}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border border-line bg-surface-elevated sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-line-subtle px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-fg">
              <Zap size={18} className="text-peach-500" /> เพิ่มบัญชีด่วน
            </h2>
            <p className="text-xs text-fg-placeholder">{productName} · หนึ่งบัญชี หนึ่งแพ็กเกจ</p>
          </div>
          <button
            onClick={onClose}
            disabled={busy === 'save'}
            className="rounded-lg p-2 text-fg-placeholder hover:bg-surface hover:text-fg disabled:opacity-50"
            aria-label="ปิดหน้าต่างเพิ่มบัญชีด่วน"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="qa-product"
                className="mb-1.5 block text-sm font-medium text-fg-muted"
              >
                สินค้า
              </label>
              <input
                id="qa-product"
                value={productName}
                readOnly
                className="w-full rounded-lg border border-line bg-surface-sunken px-3 py-2 text-sm text-fg-secondary"
              />
            </div>
            <div>
              <label
                htmlFor="qa-variant"
                className="mb-1.5 block text-sm font-medium text-fg-muted"
              >
                แพ็กเกจ *
              </label>
              <select
                id="qa-variant"
                value={variantId}
                onChange={(e) => {
                  setVariantId(e.target.value);
                  setPreview(null);
                }}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
              >
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} · สต๊อกที่กรอก {stockFor(v)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold text-fg">วิธีกรอกข้อมูล *</legend>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-fg-secondary">
                <input
                  type="radio"
                  name="qa-mode"
                  checked={mode === 'raw'}
                  onChange={() => {
                    setMode('raw');
                    setPreview(null);
                  }}
                  className="h-4 w-4 accent-peach-600"
                />
                วางข้อความดิบ (คงรูปแบบเดิม)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-fg-secondary">
                <input
                  type="radio"
                  name="qa-mode"
                  checked={mode === 'structured'}
                  onChange={() => {
                    setMode('structured');
                    setPreview(null);
                  }}
                  className="h-4 w-4 accent-peach-600"
                />
                กรอกเป็นช่อง
              </label>
            </div>
          </fieldset>

          {mode === 'raw' ? (
            <div>
              <label
                htmlFor="qa-raw"
                className="mb-1.5 block text-sm font-semibold text-fg"
              >
                ข้อความส่งมอบ *
              </label>
              <textarea
                id="qa-raw"
                ref={rawRef}
                value={raw}
                onChange={(e) => {
                  setRaw(e.target.value);
                  setPreview(null);
                }}
                rows={8}
                spellCheck={false}
                placeholder={RAW_TEMPLATE}
                className="w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 font-mono text-sm text-fg placeholder:text-fg-placeholder focus:outline-none focus:ring-2 focus:ring-peach-500"
              />
              <p className="mt-1 text-xs text-fg-placeholder">
                ระบบเก็บข้อความตามที่พิมพ์ รวมบรรทัดว่างและการเว้นวรรค — ลูกค้าจะได้รับแบบเดียวกัน
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="qa-method"
                  className="mb-1.5 block text-sm font-medium text-fg-muted"
                >
                  ช่องทางส่งมอบ *
                </label>
                <select
                  id="qa-method"
                  value={method}
                  onChange={(e) => changeMethod(e.target.value as DeliveryMethod)}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
                >
                  {DELIVERY_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="qa-header"
                  className="mb-1.5 block text-sm font-medium text-fg-muted"
                >
                  หัวข้อ / ชื่อแพ็กเกจในข้อความ (ไม่บังคับ)
                </label>
                <input
                  id="qa-header"
                  value={header}
                  onChange={(e) => {
                    setHeader(e.target.value);
                    setPreview(null);
                  }}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-sm font-medium text-fg-muted">
                    ช่องข้อมูล (เพิ่มได้ตามต้องการ)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFields((arr) => [...arr, { label: '', value: '' }]);
                      setPreview(null);
                    }}
                    disabled={fields.length >= 20}
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs font-semibold text-fg-brand hover:border-line-brand disabled:opacity-40"
                  >
                    <Plus size={12} /> เพิ่มช่อง
                  </button>
                </div>
                <div className="space-y-2">
                  {fields.map((field, i) => (
                    <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[9rem_1fr_auto]">
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-fg-placeholder">
                          ชื่อช่อง {i + 1}
                        </span>
                        <input
                          value={field.label}
                          onChange={(e) => patchField(i, { label: e.target.value })}
                          placeholder="เช่น อีเมล"
                          aria-label={`ชื่อช่องที่ ${i + 1}`}
                          className="w-full rounded-lg border border-line bg-surface px-2 py-2 text-sm text-fg placeholder:text-fg-placeholder focus:outline-none focus:ring-2 focus:ring-peach-500"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-fg-placeholder">
                          ค่า {i + 1}
                        </span>
                        <input
                          ref={i === 0 ? firstValueRef : undefined}
                          value={field.value}
                          onChange={(e) => patchField(i, { value: e.target.value })}
                          placeholder={
                            option.destination && i === 0 ? 'ปลายทาง เช่น name@email.com' : 'ค่าที่จะส่งให้ลูกค้า'
                          }
                          aria-label={`ค่าช่องที่ ${i + 1}`}
                          spellCheck={false}
                          className="w-full rounded-lg border border-line bg-surface px-2 py-2 font-mono text-sm text-fg placeholder:text-fg-placeholder focus:outline-none focus:ring-2 focus:ring-peach-500"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setFields((arr) => arr.filter((_, idx) => idx !== i));
                          setPreview(null);
                        }}
                        className="justify-self-end self-end rounded p-2 text-fg-placeholder hover:text-fg-error"
                        aria-label={`ลบช่องที่ ${i + 1}`}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="qa-instructions"
                  className="mb-1.5 block text-sm font-medium text-fg-muted"
                >
                  หมายเหตุเพิ่มเติม (ไม่บังคับ)
                </label>
                <textarea
                  id="qa-instructions"
                  value={instructions}
                  onChange={(e) => {
                    setInstructions(e.target.value);
                    setPreview(null);
                  }}
                  rows={3}
                  className="w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
                />
              </div>
            </div>
          )}

          {/* Preview — masked server-side. */}
          {preview && (
            <div className="rounded-lg border border-line-subtle bg-surface p-3">
              <p className="mb-1 text-sm font-semibold text-fg">
                ตัวอย่างที่ปิดบัง · {preview.count} รายการ → {preview.variant.label}
              </p>
              <pre className="whitespace-pre-wrap break-words rounded bg-surface-sunken px-2 py-1.5 font-mono text-xs text-fg-secondary">
                {preview.masked}
              </pre>
              <p className="mt-1 text-[11px] text-fg-placeholder">
                {preview.lines} บรรทัด · {preview.length} ตัวอักษร · ข้อความเต็มไม่ถูกส่งกลับมาให้หน้าเว็บ
              </p>
            </div>
          )}

          {/* Live status after a confirmed add (or a duplicate no-op). */}
          {notice && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2 rounded-lg border border-jade-500/40 bg-jade-500/15 px-3 py-2 text-sm text-fg-success"
            >
              <Check size={16} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-error bg-error px-3 py-2 text-sm text-fg-error"
            >
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}
        </div>

        {/* Footer: three decisions, stacked on a phone so none is squeezed.
            “บันทึกแล้วเพิ่มต่อ” is the primary flow for a batch of accounts;
            “บันทึกและปิด” keeps the old close-on-success behaviour. */}
        <div className="sticky bottom-0 flex shrink-0 flex-col gap-2 border-t border-line-subtle bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <button
            type="button"
            onClick={() => void send(false)}
            disabled={!dirty || busy !== null || done || !variant}
            className="order-last inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-line-brand px-4 py-2 text-sm font-semibold text-fg-brand transition-colors hover:bg-peach-500/10 disabled:cursor-not-allowed disabled:opacity-50 sm:order-none sm:w-auto"
          >
            {busy === 'preview' && <Loader2 size={15} className="animate-spin" />}
            ตรวจตัวอย่าง
          </button>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={busy !== null}
              className="min-h-[40px] flex-1 rounded-lg border border-line px-3 py-2 text-sm text-fg-secondary hover:bg-surface disabled:opacity-50 sm:flex-none"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={() => void send(true)}
              disabled={!dirty || busy !== null || done || !variant}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg border border-peach-500 px-3 py-2 text-sm font-semibold text-fg-brand transition-colors hover:bg-peach-500/10 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              บันทึกและปิด
            </button>
            <button
              type="button"
              onClick={() => void send(true, true)}
              disabled={!dirty || busy !== null || done || !variant}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-peach-500 px-3 py-2 text-sm font-semibold text-white transition-transform hover:bg-peach-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {busy === 'save-another' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <CheckCheck size={15} />
              )}
              บันทึกแล้วเพิ่มต่อ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
