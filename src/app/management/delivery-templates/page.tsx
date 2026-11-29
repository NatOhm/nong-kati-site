'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  History,
  Loader2,
  Pencil,
  Plus,
  X,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { useAdminIdentity } from '@/components/layout/useAdminIdentity';
import { adminFetch, adminJson } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';
import { DELIVERY_METHODS, type DeliveryMethod } from '@/lib/deliveryRecord';
import { ROLE_PERMISSIONS } from '@/types/auth';

/**
 * Delivery templates (PIX-I05-D).
 *
 * A template is a reusable FORMAT for one product (all packages) or one package.
 * This screen edits definitions only — there is no value field anywhere, and the
 * editor says so. Values are entered when an account is added from the
 * inventory dialog, and are encrypted with that account.
 *
 * Archive is the only removal. Versions are immutable: an edit writes n+1, and
 * "restore" copies an old definition forward as a new version. Reuse across a
 * subset of packages is an explicit copy that creates independent templates.
 */

type TemplateFieldType = 'text' | 'email' | 'password' | 'url' | 'code';

interface ProductRow {
  id: string;
  name: string;
  variants: { id: string; label: string }[];
}

interface VersionDto {
  id: string;
  version: number;
  deliveryMethod: DeliveryMethod;
  destinationKey: string | null;
  header: string;
  fields: {
    key: string;
    label: string;
    type: TemplateFieldType;
    required: boolean;
    placeholder?: string;
  }[];
  instructions: string;
  contentHash: string;
  createdAt: string;
  fieldsCorrupt?: boolean;
}

interface TemplateRow {
  id: string;
  name: string;
  productId: string;
  variantId: string | null;
  scopeKey: string;
  isArchived: boolean;
  currentVersion: number;
  updatedAt: string;
  version: VersionDto | null;
}

interface FieldDraft {
  /** Present only for a field that already exists in this template's history. */
  key?: string;
  label: string;
  type: TemplateFieldType;
  required: boolean;
  placeholder: string;
}

const EMPTY_FIELD: FieldDraft = { label: '', type: 'text', required: true, placeholder: '' };

const ERROR_COPY: Record<string, string> = {
  FEATURE_DISABLED: 'ฟีเจอร์เทมเพลตยังไม่เปิดใช้งาน',
  TEMPLATE_NAME_TAKEN: 'มีเทมเพลตชื่อนี้ในขอบเขตเดียวกันแล้ว',
  TEMPLATE_CONFLICT: 'มีผู้แก้เทมเพลตพร้อมกัน — โหลดหน้าใหม่ก่อนบันทึก',
  TEMPLATE_ARCHIVED: 'เทมเพลตนี้ถูกเก็บถาวรแล้ว',
  TEMPLATE_SCOPE_MISMATCH: 'แพ็กเกจที่เลือกไม่ได้อยู่ในสินค้านี้',
  TEMPLATE_VERSION_CORRUPT: 'เทมเพลตนี้เสียหาย — ตรวจประวัติเวอร์ชัน',
  CREDENTIAL_MATERIAL: 'พบข้อความที่ดูเหมือนรหัสผ่านจริง — เทมเพลตต้องเก็บเฉพาะรูปแบบ',
  STRICT_BODY: 'มีข้อมูลที่ไม่รองรับในคำขอ',
  FIELD_TYPE_CHANGED: 'เปลี่ยนชนิดของช่องที่มีอยู่ไม่ได้ — เพิ่มช่องใหม่แทน',
  TOO_MANY_TARGETS: 'เลือกแพ็กเกจปลายทางได้ไม่เกิน 20 แพ็กเกจต่อครั้ง',
  DUPLICATE_TARGET: 'เลือกแพ็กเกจซ้ำกัน',
};

function copyFor(code: string | undefined, fallback: string): string {
  if (code && ERROR_COPY[code]) return ERROR_COPY[code]!;
  return fallback;
}

async function readError(res: Response, fallback: string): Promise<string> {
  const body = await safeJson<{ error?: string; reason?: string; message?: string }>(res);
  return body?.message ?? copyFor(body?.reason ?? body?.error, fallback);
}

/**
 * A template keeps its heading when it is copied to another package or moved.
 * If that heading still names a DIFFERENT package of this product, say so: a
 * 60-day account under a 30-day heading is a support ticket, not a typo.
 * Advisory only — it never blocks a save.
 */
function headingScopeWarning(
  header: string,
  product: ProductRow,
  variantId: string | null,
): string | null {
  const text = header.trim();
  if (!text) return null;
  const labels = product.variants
    .map((variant) => ({ id: variant.id, label: variant.label.trim() }))
    .filter((variant) => variant.label.length >= 2)
    .sort((a, b) => b.label.length - a.label.length);
  for (const variant of labels) {
    if (variant.id === variantId) continue;
    if (text.includes(variant.label)) return variant.label;
  }
  return null;
}

// ─── Field editor ───────────────────────────────────────────────────────────

function FieldEditor({
  fields,
  destinationIndex,
  method,
  onChange,
  onDestinationChange,
}: {
  fields: FieldDraft[];
  destinationIndex: number;
  method: DeliveryMethod;
  onChange: (next: FieldDraft[]) => void;
  onDestinationChange: (index: number) => void;
}): React.JSX.Element {
  const patch = (index: number, value: Partial<FieldDraft>): void => {
    onChange(fields.map((field, i) => (i === index ? { ...field, ...value } : field)));
  };
  const move = (index: number, delta: number): void => {
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    const next = [...fields];
    const [row] = next.splice(index, 1);
    next.splice(target, 0, row!);
    onChange(next);
    if (destinationIndex === index) onDestinationChange(target);
    else if (destinationIndex === target) onDestinationChange(index);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-fg">ช่องข้อมูล</span>
        <button
          type="button"
          onClick={() => onChange([...fields, { ...EMPTY_FIELD }])}
          disabled={fields.length >= 20}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-fg-brand hover:border-line-brand disabled:opacity-40"
        >
          <Plus size={13} /> เพิ่มช่อง
        </button>
      </div>

      {fields.length === 0 && (
        <p className="rounded-lg border border-line-subtle bg-surface px-3 py-2 text-sm text-fg-muted">
          ยังไม่มีช่องข้อมูล — เพิ่มอย่างน้อยหนึ่งช่องเพื่อให้ผู้ใช้กรอกบัญชี
        </p>
      )}

      {fields.map((field, index) => (
        // One compact block per field: name, kind and the three switches the
        // operator actually changes. Internal keys are never rendered.
        <div
          key={field.key ?? `new-${index}`}
          className="rounded-lg border border-line-subtle bg-surface px-3 py-2"
        >
          <div className="flex items-end gap-2">
            <label className="block min-w-0 flex-1">
              <span className="sr-only">ชื่อช่อง {index + 1}</span>
              <input
                value={field.label}
                onChange={(e) => patch(index, { label: e.target.value })}
                placeholder="ชื่อช่อง เช่น Mail"
                aria-label={`ชื่อช่องที่ ${index + 1}`}
                className="w-full rounded-lg border border-line bg-surface-elevated px-2 py-2 text-sm text-fg placeholder:text-fg-placeholder focus:outline-none focus:ring-2 focus:ring-peach-500"
              />
            </label>
            <select
              value={field.type}
              onChange={(e) => patch(index, { type: e.target.value as TemplateFieldType })}
              aria-label={`ชนิดของช่องที่ ${index + 1}`}
              className="h-[38px] w-32 shrink-0 rounded-lg border border-line bg-surface-elevated px-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
            >
              <option value="text">ข้อความ</option>
              <option value="email">อีเมล</option>
              <option value="password">รหัสผ่าน (ปิดบัง)</option>
              <option value="url">ลิงก์</option>
              <option value="code">โค้ด / PIN (ปิดบัง)</option>
            </select>
            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => move(index, -1)}
                disabled={index === 0}
                aria-label={`เลื่อนช่องที่ ${index + 1} ขึ้น`}
                className="rounded p-2 text-fg-placeholder hover:text-fg disabled:opacity-30"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === fields.length - 1}
                aria-label={`เลื่อนช่องที่ ${index + 1} ลง`}
                className="rounded p-2 text-fg-placeholder hover:text-fg disabled:opacity-30"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange(fields.filter((_, i) => i !== index));
                  if (destinationIndex >= fields.length - 1) onDestinationChange(0);
                }}
                aria-label={`ลบช่องที่ ${index + 1}`}
                className="rounded p-2 text-fg-placeholder hover:text-fg-error"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <label className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => patch(index, { required: e.target.checked })}
                className="h-4 w-4 accent-peach-600"
              />
              จำเป็น
            </label>
            {method !== 'text' && (
              <label className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
                <input
                  type="radio"
                  name="destination-field"
                  checked={destinationIndex === index}
                  onChange={() => onDestinationChange(index)}
                  className="h-4 w-4 accent-peach-600"
                />
                ช่องปลายทาง
              </label>
            )}
            <label className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-xs text-fg-secondary">
              ตัวอย่างในช่อง
              <input
                value={field.placeholder}
                onChange={(e) => patch(index, { placeholder: e.target.value })}
                placeholder="ไม่บังคับ"
                aria-label={`ตัวอย่างในช่องของช่องที่ ${index + 1}`}
                className="min-w-0 flex-1 rounded border border-line bg-surface-elevated px-2 py-1 text-xs text-fg placeholder:text-fg-placeholder"
              />
            </label>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Editor drawer ──────────────────────────────────────────────────────────

function TemplateEditor({
  product,
  existing,
  canWrite,
  onClose,
  onSaved,
}: {
  product: ProductRow;
  existing: TemplateRow | null;
  canWrite: boolean;
  onClose: () => void;
  onSaved: (notice: string) => void;
}): React.JSX.Element {
  const latest = existing?.version ?? null;
  const [name, setName] = useState(existing?.name ?? '');
  const [variantId, setVariantId] = useState(existing?.variantId ?? '');
  const [method, setMethod] = useState<DeliveryMethod>(latest?.deliveryMethod ?? 'email');
  const [header, setHeader] = useState(latest?.header ?? '');
  const [instructions, setInstructions] = useState(latest?.instructions ?? '');
  const [fields, setFields] = useState<FieldDraft[]>(
    latest?.fields.map((field) => ({
      key: field.key,
      label: field.label,
      type: field.type,
      required: field.required,
      placeholder: field.placeholder ?? '',
    })) ?? [{ ...EMPTY_FIELD }],
  );
  const [destinationIndex, setDestinationIndex] = useState(() => {
    const index = latest?.fields.findIndex((f) => f.key === latest.destinationKey) ?? -1;
    return index >= 0 ? index : 0;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const content = useMemo(
    () => ({
      deliveryMethod: method,
      header,
      instructions,
      fields: fields.map((field) => ({
        ...(field.key ? { key: field.key } : {}),
        label: field.label,
        type: field.type,
        required: field.required,
        ...(field.placeholder.trim() ? { placeholder: field.placeholder } : {}),
      })),
      ...(method !== 'text' ? { destinationIndex } : {}),
    }),
    [method, header, instructions, fields, destinationIndex],
  );

  const selectedVariant = product.variants.find((variant) => variant.id === variantId) ?? null;
  // The example comes from the scope that is actually selected, so it cannot
  // suggest a day count the template does not cover.
  const headerExample = selectedVariant
    ? `เช่น ✿シ ${product.name} ${selectedVariant.label}`
    : `เช่น ${product.name} — ใช้ร่วมทุกแพ็กเกจ`;
  const headingWarning = headingScopeWarning(header, product, variantId || null);

  const contentChanged = useMemo(() => {
    if (!latest) return true;
    const before = JSON.stringify({
      deliveryMethod: latest.deliveryMethod,
      header: latest.header,
      instructions: latest.instructions,
      fields: latest.fields,
      destinationKey: latest.destinationKey,
    });
    const after = JSON.stringify({
      deliveryMethod: method,
      header,
      instructions,
      fields: fields.map((f) => ({
        ...(f.key ? { key: f.key } : {}),
        label: f.label,
        type: f.type,
        required: f.required,
        ...(f.placeholder.trim() ? { placeholder: f.placeholder } : {}),
      })),
      destinationKey: method === 'text' ? null : fields[destinationIndex]?.key ?? null,
    });
    return before !== after;
  }, [latest, method, header, instructions, fields, destinationIndex]);

  async function save(): Promise<void> {
    if (!canWrite) return;
    if (!name.trim()) {
      setError('ตั้งชื่อเทมเพลตก่อนบันทึก');
      return;
    }
    if (method !== 'text' && fields.length === 0) {
      setError('เพิ่มช่องข้อมูลก่อนบันทึก');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (!existing) {
        const res = await adminFetch('/api/v1/admin/delivery-templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productId: product.id,
            variantId: variantId || null,
            name: name.trim(),
            content,
          }),
        });
        if (!res.ok) {
          setError(await readError(res, 'สร้างเทมเพลตไม่สำเร็จ'));
          return;
        }
        onSaved('สร้างเทมเพลตแล้ว (เวอร์ชัน 1)');
        return;
      }

      const assignmentChanged =
        name.trim() !== existing.name || (variantId || null) !== existing.variantId;

      if (contentChanged) {
        // AC-01: assignment + version in ONE request/transaction. Sending them
        // separately is what let a failed version write leave a template moved
        // to a package whose definition was never saved.
        const versioned = await adminFetch(
          `/api/v1/admin/delivery-templates/${encodeURIComponent(existing.id)}/versions`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expectedVersion: existing.currentVersion,
              content,
              ...(assignmentChanged
                ? { assignment: { name: name.trim(), variantId: variantId || null } }
                : {}),
            }),
          },
        );
        if (!versioned.ok) {
          setError(await readError(versioned, 'บันทึกเวอร์ชันใหม่ไม่สำเร็จ'));
          return;
        }
        onSaved(
          assignmentChanged
            ? `บันทึกเวอร์ชัน ${existing.currentVersion + 1} พร้อมย้ายขอบเขตแล้ว`
            : `บันทึกเวอร์ชัน ${existing.currentVersion + 1} แล้ว`,
        );
        return;
      }

      // Definition unchanged: the rename/move stands on its own single write.
      if (assignmentChanged) {
        const patched = await adminFetch(
          `/api/v1/admin/delivery-templates/${encodeURIComponent(existing.id)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), variantId: variantId || null }),
          },
        );
        if (!patched.ok) {
          setError(await readError(patched, 'แก้ไขชื่อ/ขอบเขตไม่สำเร็จ'));
          return;
        }
        onSaved('บันทึกชื่อ/ขอบเขตแล้ว');
        return;
      }

      onSaved('บันทึกการแก้ไขแล้ว');
    } catch {
      setError('เชื่อมต่อไม่สำเร็จ — ลองอีกครั้ง');
    } finally {
      setSaving(false);
    }
  }

  // Format preview only: labels with a placeholder, never a real value.
  const previewLines = [
    header.trim(),
    ...fields
      .filter((f) => f.label.trim())
      .map((f) => `${f.label.trim()} : ${f.placeholder.trim() || '(ค่าที่กรอก)'}`),
    instructions.trim(),
  ].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={existing ? `แก้ไขเทมเพลต ${existing.name}` : 'สร้างเทมเพลต'}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-t-2xl border border-line bg-surface-elevated sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-line-subtle px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-fg">
              {existing ? 'แก้ไขเทมเพลต' : 'สร้างเทมเพลตใหม่'}
            </h2>
            <p className="text-xs text-fg-placeholder">
              {product.name} · {existing ? `เวอร์ชันปัจจุบัน v${existing.currentVersion}` : 'เวอร์ชัน 1'}
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            aria-label="ปิดหน้าต่างเทมเพลต"
            className="rounded-lg p-2 text-fg-placeholder hover:bg-surface hover:text-fg disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <p className="rounded-lg border border-line-subtle bg-surface px-3 py-2 text-xs text-fg-muted">
            เทมเพลตเก็บเฉพาะรูปแบบ ไม่เก็บรหัสผ่านจริง — ค่าบัญชีจะถูกกรอกตอนเพิ่มสต๊อกและเข้ารหัสกับบัญชีนั้น
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-fg-muted">ชื่อเทมเพลต *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-fg-muted">ขอบเขต</span>
              <select
                value={variantId}
                onChange={(e) => setVariantId(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
              >
                <option value="">ทุกแพ็กเกจของสินค้านี้</option>
                {product.variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    เฉพาะ: {variant.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-fg-muted">ช่องทางส่งมอบ *</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as DeliveryMethod)}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
              >
                {DELIVERY_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-fg-muted">
                หัวข้อ / ชื่อแพ็กเกจในข้อความ
              </span>
              <input
                value={header}
                onChange={(e) => setHeader(e.target.value)}
                placeholder={headerExample}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-placeholder focus:outline-none focus:ring-2 focus:ring-peach-500"
              />
            </label>
          </div>

          {headingWarning && (
            <p
              role="status"
              className="rounded-lg border border-oat-200 bg-[var(--bg-warning)] px-3 py-2 text-xs text-fg-warning dark:border-amber-700"
            >
              หัวข้อนี้เอ่ยถึงแพ็กเกจ “{headingWarning}” แต่เทมเพลตนี้ใช้กับ{' '}
              {selectedVariant ? `แพ็กเกจ “${selectedVariant.label}”` : 'ทุกแพ็กเกจ'} — แก้หัวข้อให้ตรงก่อนบันทึก
            </p>
          )}

          <FieldEditor
            fields={fields}
            destinationIndex={destinationIndex}
            method={method}
            onChange={setFields}
            onDestinationChange={setDestinationIndex}
          />

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-fg-muted">
              หมายเหตุ / เงื่อนไขท้ายข้อความ
            </span>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={4}
              className="w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500"
            />
          </label>

          <div className="rounded-xl border border-line-subtle bg-surface">
            <button
              type="button"
              onClick={() => setPreviewOpen((open) => !open)}
              aria-expanded={previewOpen}
              className="flex min-h-[44px] w-full items-center justify-between px-3 text-sm font-semibold text-fg"
            >
              ตัวอย่างรูปแบบ (ไม่ใช้ค่าจริง)
              <span className="text-xs text-fg-placeholder">{previewOpen ? 'ซ่อน' : 'แสดง'}</span>
            </button>
            {previewOpen && (
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words border-t border-line-subtle px-3 py-2 font-mono text-xs text-fg-secondary">
                {previewLines.join('\n')}
              </pre>
            )}
          </div>

          <p className="text-[11px] text-fg-placeholder">
            การแก้ไขจะสร้างเวอร์ชันใหม่เสมอ — เวอร์ชันเดิมไม่ถูกเขียนทับ และบัญชีที่บันทึกไปแล้วไม่เปลี่ยน
          </p>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-error bg-error px-3 py-2 text-sm text-fg-error">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 flex shrink-0 flex-col gap-2 border-t border-line-subtle bg-surface px-4 py-3 sm:flex-row sm:justify-end sm:px-5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[40px] rounded-lg border border-line px-4 text-sm text-fg-secondary disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !canWrite}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-peach-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
            บันทึก
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Version history ────────────────────────────────────────────────────────

function VersionHistory({
  template,
  canWrite,
  onClose,
  onRestored,
}: {
  template: TemplateRow;
  canWrite: boolean;
  onClose: () => void;
  onRestored: (notice: string) => void;
}): React.JSX.Element {
  const [versions, setVersions] = useState<VersionDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const data = await adminJson<{ versions: VersionDto[] }>(
          `/api/v1/admin/delivery-templates/${encodeURIComponent(template.id)}/versions?includeFields=1`,
        );
        setVersions(data.versions);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'โหลดประวัติไม่สำเร็จ');
      }
    })();
  }, [template.id]);

  async function restore(version: VersionDto): Promise<void> {
    if (!canWrite) return;
    setRestoring(version.version);
    setError(null);
    try {
      const res = await adminFetch(
        `/api/v1/admin/delivery-templates/${encodeURIComponent(template.id)}/versions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expectedVersion: template.currentVersion,
            content: {
              deliveryMethod: version.deliveryMethod,
              header: version.header,
              instructions: version.instructions,
              fields: version.fields.map((f) => ({
                key: f.key,
                label: f.label,
                type: f.type,
                required: f.required,
                ...(f.placeholder ? { placeholder: f.placeholder } : {}),
              })),
              ...(version.destinationKey ? { destinationKey: version.destinationKey } : {}),
            },
          }),
        },
      );
      if (!res.ok) {
        setError(await readError(res, 'กู้คืนเวอร์ชันไม่สำเร็จ'));
        return;
      }
      onRestored(`สร้างเวอร์ชันใหม่จาก v${version.version} แล้ว`);
    } catch {
      setError('เชื่อมต่อไม่สำเร็จ');
    } finally {
      setRestoring(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`ประวัติเวอร์ชัน ${template.name}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border border-line bg-surface-elevated sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-line-subtle px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-fg">ประวัติเวอร์ชัน</h2>
            <p className="text-xs text-fg-placeholder">
              {template.name} · ปัจจุบัน v{template.currentVersion}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="ปิดประวัติเวอร์ชัน"
            className="rounded-lg p-2 text-fg-placeholder hover:bg-surface hover:text-fg"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {error && <p role="alert" className="text-sm text-fg-error">{error}</p>}
          {versions === null && !error && (
            <p className="flex items-center gap-2 text-sm text-fg-muted">
              <Loader2 size={15} className="animate-spin" /> กำลังโหลด…
            </p>
          )}
          {versions?.map((version) => (
            <div key={version.id} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-xs font-semibold text-fg-secondary">
                  v{version.version}
                </span>
                <span className="text-xs text-fg-placeholder">
                  {new Date(version.createdAt).toLocaleString('th-TH')}
                </span>
                <span className="text-xs text-fg-placeholder">
                  {DELIVERY_METHODS.find((m) => m.value === version.deliveryMethod)?.label ??
                    version.deliveryMethod}
                </span>
                {version.version !== template.currentVersion && (
                  <button
                    type="button"
                    onClick={() => void restore(version)}
                    disabled={!canWrite || restoring !== null}
                    className="ml-auto inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-fg-brand disabled:opacity-40"
                  >
                    {restoring === version.version ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <History size={13} />
                    )}
                    กู้คืนเป็นเวอร์ชันใหม่
                  </button>
                )}
              </div>
              {version.fieldsCorrupt ? (
                <p className="mt-2 text-xs text-fg-error">เวอร์ชันนี้เสียหาย — ใช้ไม่ได้</p>
              ) : (
                <p className="mt-1 truncate text-xs text-fg-muted">
                  {version.header || '(ไม่มีหัวข้อ)'} ·{' '}
                  {version.fields.map((f) => f.label).join(', ') || 'ไม่มีช่องข้อมูล'}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Copy to packages ───────────────────────────────────────────────────────

function CopyDialog({
  template,
  product,
  onClose,
  onCopied,
}: {
  template: TemplateRow;
  product: ProductRow;
  onClose: () => void;
  onCopied: (notice: string) => void;
}): React.JSX.Element {
  const [selected, setSelected] = useState<string[]>([]);
  const [suffix, setSuffix] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(): Promise<void> {
    if (selected.length === 0) {
      setError('เลือกแพ็กเกจปลายทางอย่างน้อยหนึ่งแพ็กเกจ');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await adminFetch(
        `/api/v1/admin/delivery-templates/${encodeURIComponent(template.id)}/copy`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productId: product.id,
            variantIds: selected,
            ...(suffix.trim() ? { nameSuffix: suffix.trim() } : {}),
          }),
        },
      );
      if (!res.ok) {
        setError(await readError(res, 'คัดลอกเทมเพลตไม่สำเร็จ'));
        return;
      }
      const data = await safeJson<{ copied?: number }>(res);
      onCopied(`คัดลอกเทมเพลตไป ${data?.copied ?? selected.length} แพ็กเกจแล้ว — แก้ไขแยกกันได้`);
    } catch {
      setError('เชื่อมต่อไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`คัดลอกเทมเพลต ${template.name}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-2xl border border-line bg-surface-elevated sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-line-subtle px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-fg">คัดลอกไปหลายแพ็กเกจ</h2>
            <p className="text-xs text-fg-placeholder">
              สร้างเทมเพลตแยกอิสระต่อแพ็กเกจ · ทุกเวอร์ชันถูกคัดลอก
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="ปิดหน้าต่างคัดลอก"
            className="rounded-lg p-2 text-fg-placeholder hover:bg-surface hover:text-fg"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <p className="text-sm text-fg-muted">
            ต้นทาง: <span className="font-semibold text-fg">{template.name}</span> (v
            {template.currentVersion})
          </p>
          <div className="space-y-1.5">
            {product.variants.map((variant) => (
              <label
                key={variant.id}
                className="flex min-h-[44px] items-center gap-2 rounded-lg border border-line px-3 text-sm text-fg-secondary"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(variant.id)}
                  onChange={(e) =>
                    setSelected((prev) =>
                      e.target.checked
                        ? [...prev, variant.id]
                        : prev.filter((id) => id !== variant.id),
                    )
                  }
                  className="h-4 w-4 accent-peach-600"
                />
                {variant.label}
              </label>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-fg-muted">
              ต่อท้ายชื่อ (ไม่บังคับ)
            </span>
            <input
              value={suffix}
              onChange={(e) => setSuffix(e.target.value)}
              maxLength={40}
              placeholder=" เช่น (ไม่ชน)"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg"
            />
          </label>
          {template.version?.header && (
            <p className="rounded-lg border border-oat-200 bg-[var(--bg-warning)] px-3 py-2 text-xs text-fg-warning dark:border-amber-700">
              ทุกสำเนาใช้หัวข้อเดิม “{template.version.header}” — ตรวจชื่อ/จำนวนวันของแต่ละแพ็กเกจ
              แล้วแก้หัวข้อในสำเนาก่อนใช้งาน
            </p>
          )}
          <p className="text-[11px] text-fg-placeholder">
            คัดลอกได้ไม่เกิน 20 แพ็กเกจต่อครั้ง — แก้ต้นทางภายหลังจะไม่กระทบสำเนา
          </p>
          {error && <p role="alert" className="text-sm text-fg-error">{error}</p>}
        </div>

        <div className="sticky bottom-0 flex shrink-0 justify-end gap-2 border-t border-line-subtle bg-surface px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-[40px] rounded-lg border border-line px-4 text-sm text-fg-secondary disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-peach-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Copy size={15} />}
            คัดลอก
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Archive confirmation ───────────────────────────────────────────────────

function ArchiveConfirm({
  template,
  busy,
  onCancel,
  onConfirm,
}: {
  template: TemplateRow;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}): React.JSX.Element {
  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`เก็บถาวร ${template.name}`}
    >
      <div className="w-full max-w-md rounded-t-2xl border border-line bg-surface-elevated p-5 sm:rounded-2xl">
        <h2 className="flex items-center gap-2 text-lg font-bold text-fg">
          <Archive size={18} /> เก็บเทมเพลตถาวร?
        </h2>
        <p className="mt-2 text-sm text-fg-secondary">
          “{template.name}” จะหายจากรายการเลือกในหน้าเพิ่มบัญชี แต่ยังเก็บทุกเวอร์ชัน
          และประวัติการใช้งานไว้ — กู้คืนได้ทุกเมื่อ
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[40px] rounded-lg border border-line px-4 text-sm text-fg-secondary disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-peach-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Archive size={15} />}
            เก็บถาวร
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function DeliveryTemplatesPage(): React.JSX.Element {
  const { identity } = useAdminIdentity();
  const role = identity?.role ?? 'catalogue_manager';
  const permissions = ROLE_PERMISSIONS[role] ?? [];
  const canRead = (permissions as readonly string[]).includes('templates:read');
  const canWrite = (permissions as readonly string[]).includes('templates:write');

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [productId, setProductId] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [featureOff, setFeatureOff] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ template: TemplateRow | null } | null>(null);
  const [historyFor, setHistoryFor] = useState<TemplateRow | null>(null);
  const [copyFor, setCopyFor] = useState<TemplateRow | null>(null);
  const [archiveFor, setArchiveFor] = useState<TemplateRow | null>(null);
  const [archiving, setArchiving] = useState(false);

  const product = products.find((p) => p.id === productId) ?? null;

  useEffect(() => {
    void (async () => {
      try {
        const data = await adminJson<ProductRow[]>('/api/v1/admin/products');
        setProducts(data);
        setProductId((current) => current || data[0]?.id || '');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'โหลดสินค้าไม่สำเร็จ');
        setLoading(false);
      }
    })();
  }, []);

  const loadTemplates = useCallback(async () => {
    if (!productId) {
      setTemplates([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await adminFetch(
        `/api/v1/admin/delivery-templates?productId=${encodeURIComponent(productId)}${
          includeArchived ? '&includeArchived=1' : ''
        }`,
      );
      if (res.status === 404) {
        setFeatureOff(true);
        setTemplates([]);
        return;
      }
      if (res.status === 403) {
        setError('บัญชีนี้ไม่มีสิทธิ์ดูเทมเพลต');
        setTemplates([]);
        return;
      }
      if (!res.ok) {
        setError(await readError(res, 'โหลดเทมเพลตไม่สำเร็จ'));
        return;
      }
      const data = await safeJson<{ templates: TemplateRow[] }>(res);
      setFeatureOff(false);
      setTemplates(data?.templates ?? []);
      setError(null);
    } catch {
      setError('เชื่อมต่อไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [productId, includeArchived]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  async function toggleArchive(template: TemplateRow): Promise<void> {
    setNotice(null);
    setError(null);
    setArchiving(true);
    try {
      const res = await adminFetch(
        `/api/v1/admin/delivery-templates/${encodeURIComponent(template.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isArchived: !template.isArchived }),
        },
      );
      if (!res.ok) {
        setError(await readError(res, 'เปลี่ยนสถานะไม่สำเร็จ'));
        return;
      }
      setNotice(template.isArchived ? 'เปิดใช้เทมเพลตแล้ว' : 'เก็บเทมเพลตถาวรแล้ว — กู้คืนได้');
      setArchiveFor(null);
      await loadTemplates();
    } catch {
      setError('เชื่อมต่อไม่สำเร็จ');
    } finally {
      setArchiving(false);
    }
  }

  /** Archiving needs a confirmation; restoring does not (it removes nothing). */
  function requestArchive(template: TemplateRow): void {
    if (template.isArchived) void toggleArchive(template);
    else setArchiveFor(template);
  }

  function saved(message: string): void {
    setNotice(message);
    setEditor(null);
    void loadTemplates();
  }

  return (
    <AdminShell
      staffRole={role}
      breadcrumbs={[
        { label: 'แดชบอร์ด', href: '/management/dashboard' },
        { label: 'เทมเพลตการส่งมอบ' },
      ]}
    >
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-fg">เทมเพลตการส่งมอบ</h1>
            <p className="mt-1 text-sm text-fg-muted">
              รูปแบบข้อความที่ใช้ซ้ำได้ต่อสินค้า — เก็บเฉพาะรูปแบบ ไม่เก็บรหัสผ่านจริง
            </p>
          </div>
          {canWrite && product && !featureOff && (
            <button
              type="button"
              onClick={() => setEditor({ template: null })}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-peach-500 px-4 text-sm font-semibold text-white"
            >
              <Plus size={16} /> สร้างเทมเพลต
            </button>
          )}
        </div>

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-start gap-2 rounded-lg border border-jade-500/40 bg-jade-500/15 px-3 py-2 text-sm text-fg-success"
          >
            <Check size={16} className="mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <p role="alert" className="mb-4 text-sm text-fg-error">
            {error}
          </p>
        )}

        {!canRead ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-sm text-fg-muted">
            บัญชีนี้ไม่มีสิทธิ์ดูเทมเพลต — ใช้การวางข้อความดิบหรือกรอกเป็นช่องที่หน้าคลังสินค้าได้ตามปกติ
          </div>
        ) : featureOff ? (
          <div className="rounded-xl border border-line bg-surface p-6">
            <p className="text-sm font-semibold text-fg">ฟีเจอร์เทมเพลตยังไม่เปิดใช้งาน</p>
            <p className="mt-1 text-sm text-fg-muted">
              การเพิ่มบัญชีแบบวางข้อความดิบและกรอกเป็นช่องยังใช้งานได้ตามปกติ
            </p>
            <Link
              href="/management/inventory"
              className="mt-3 inline-flex min-h-[40px] items-center rounded-lg border border-line px-3 text-sm font-semibold text-fg-brand"
            >
              ไปที่คลังสินค้า
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-fg-muted">
                สินค้า
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-line bg-surface px-3 text-sm text-fg"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inline-flex min-h-[40px] items-center gap-2 text-sm text-fg-muted">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                  className="h-4 w-4 accent-peach-600"
                />
                แสดงที่เก็บถาวร
              </label>
            </div>

            {loading ? (
              <p className="flex items-center gap-2 text-sm text-fg-muted">
                <Loader2 size={15} className="animate-spin" /> กำลังโหลด…
              </p>
            ) : templates.length === 0 ? (
              <div className="rounded-xl border border-line bg-surface p-6 text-sm text-fg-muted">
                ยังไม่มีเทมเพลตสำหรับสินค้านี้ — สร้างเทมเพลตเพื่อให้กรอกบัญชีได้เร็วขึ้น
              </div>
            ) : (
              <>
                {/* Cards below 1024 px, table above (accepted I04 convention). */}
                <ul className="space-y-2 lg:hidden">
                  {templates.map((template) => (
                    <li key={template.id} className="rounded-xl border border-line bg-surface p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-fg">{template.name}</p>
                          <p className="mt-0.5 text-xs text-fg-placeholder">
                            {template.variantId
                              ? product?.variants.find((v) => v.id === template.variantId)?.label ??
                                'แพ็กเกจเฉพาะ'
                              : 'ทุกแพ็กเกจ'}{' '}
                            · v{template.currentVersion}
                          </p>
                        </div>
                        {template.isArchived && (
                          <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-[11px] text-fg-placeholder">
                            เก็บถาวร
                          </span>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {canWrite && !template.isArchived && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditor({ template })}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-fg-brand"
                            >
                              <Pencil size={13} /> แก้ไข
                            </button>
                            <button
                              type="button"
                              onClick={() => setCopyFor(template)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-fg-brand"
                            >
                              <Copy size={13} /> คัดลอก
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setHistoryFor(template)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-fg-secondary"
                        >
                          <History size={13} /> ประวัติ
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => requestArchive(template)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-fg-secondary"
                          >
                            {template.isArchived ? (
                              <>
                                <ArchiveRestore size={13} /> เปิดใช้
                              </>
                            ) : (
                              <>
                                <Archive size={13} /> เก็บถาวร
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="hidden overflow-hidden rounded-xl border border-line bg-surface lg:block">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-sunken text-left text-xs text-fg-muted">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">ชื่อ</th>
                        <th className="px-4 py-2.5 font-semibold">ขอบเขต</th>
                        <th className="px-4 py-2.5 font-semibold">เวอร์ชัน</th>
                        <th className="px-4 py-2.5 font-semibold">แก้ไขล่าสุด</th>
                        <th className="px-4 py-2.5 text-right font-semibold">การจัดการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {templates.map((template) => (
                        <tr key={template.id} className="border-t border-line-subtle">
                          <td className="px-4 py-2.5 text-fg">
                            <span className="font-semibold">{template.name}</span>
                            {template.isArchived && (
                              <span className="ml-2 rounded-full bg-surface-sunken px-2 py-0.5 text-[11px] text-fg-placeholder">
                                เก็บถาวร
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-fg-secondary">
                            {template.variantId
                              ? product?.variants.find((v) => v.id === template.variantId)?.label ??
                                'แพ็กเกจเฉพาะ'
                              : 'ทุกแพ็กเกจ'}
                          </td>
                          <td className="px-4 py-2.5 text-fg-secondary">v{template.currentVersion}</td>
                          <td className="px-4 py-2.5 text-xs text-fg-placeholder">
                            {new Date(template.updatedAt).toLocaleString('th-TH')}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex justify-end gap-1">
                              {canWrite && !template.isArchived && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setEditor({ template })}
                                    aria-label={`แก้ไข ${template.name}`}
                                    className="rounded p-2 text-fg-muted hover:text-fg-brand"
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCopyFor(template)}
                                    aria-label={`คัดลอก ${template.name}`}
                                    className="rounded p-2 text-fg-muted hover:text-fg-brand"
                                  >
                                    <Copy size={14} />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => setHistoryFor(template)}
                                aria-label={`ประวัติ ${template.name}`}
                                className="rounded p-2 text-fg-muted hover:text-fg-secondary"
                              >
                                <History size={14} />
                              </button>
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => requestArchive(template)}
                                  aria-label={
                                    template.isArchived
                                      ? `เปิดใช้ ${template.name}`
                                      : `เก็บถาวร ${template.name}`
                                  }
                                  className="rounded p-2 text-fg-muted hover:text-fg-secondary"
                                >
                                  {template.isArchived ? (
                                    <ArchiveRestore size={14} />
                                  ) : (
                                    <Archive size={14} />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {editor && product && (
        <TemplateEditor
          product={product}
          existing={editor.template}
          canWrite={canWrite}
          onClose={() => setEditor(null)}
          onSaved={saved}
        />
      )}

      {historyFor && (
        <VersionHistory
          template={historyFor}
          canWrite={canWrite}
          onClose={() => setHistoryFor(null)}
          onRestored={(message) => {
            setHistoryFor(null);
            saved(message);
          }}
        />
      )}

      {archiveFor && (
        <ArchiveConfirm
          template={archiveFor}
          busy={archiving}
          onCancel={() => setArchiveFor(null)}
          onConfirm={() => void toggleArchive(archiveFor)}
        />
      )}

      {copyFor && product && (
        <CopyDialog
          template={copyFor}
          product={product}
          onClose={() => setCopyFor(null)}
          onCopied={(message) => {
            setCopyFor(null);
            saved(message);
          }}
        />
      )}
    </AdminShell>
  );
}
