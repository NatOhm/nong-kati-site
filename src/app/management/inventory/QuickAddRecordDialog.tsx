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
 * Quick Add — ONE delivery record into ONE explicitly chosen package (PIX-I03,
 * extended by PIX-I05).
 *
 * Three ways in, one stored shape: raw keeps the operator's bytes, structured
 * joins fields with the I03 composer, and template renders a PINNED version of a
 * reusable format with values supplied here. All three end in the same encrypted
 * record, so a template entry is indistinguishable from a structured one and
 * historical delivery cannot break.
 *
 * Template draft rules (R-1): the preview checks the template's binding; the
 * apply stores exactly the bytes that were previewed, even if the template was
 * moved in between (`templateRebound`). A newer version is REPORTED, never
 * substituted. An archived/unavailable template never blocks the account: the
 * dialog keeps every value and offers an explicit downgrade to structured entry.
 */

interface VariantOption {
  id: string;
  label: string;
  stock: number;
}

interface TemplateFieldDto {
  key: string;
  label: string;
  type: 'text' | 'email' | 'password' | 'url' | 'code';
  required: boolean;
  placeholder?: string;
}

interface TemplateVersionDto {
  version: number;
  deliveryMethod: DeliveryMethod;
  destinationKey: string | null;
  header: string;
  fields: TemplateFieldDto[];
  instructions: string;
  fieldsCorrupt?: boolean;
}

interface TemplateDto {
  id: string;
  name: string;
  variantId: string | null;
  isArchived: boolean;
  currentVersion: number;
  version: TemplateVersionDto | null;
}

interface PickedTemplate {
  id: string;
  name: string;
  /** The PINNED version this draft will render. */
  version: number;
  latestVersion: number;
  content: TemplateVersionDto | null;
}

interface PreviewResponse {
  product: { id: string; name: string };
  variant: { id: string; label: string; currentStock: number };
  count: number;
  masked: string;
  length: number;
  lines: number;
  deliveryMethod: DeliveryMethod;
  template?: { id: string; name: string; version: number };
  templateStale?: boolean;
  latestVersion?: number;
  error?: string;
  reason?: string;
  message?: string;
}

interface ApplyResponse extends PreviewResponse {
  added: number;
  duplicate: boolean;
  stockAfter?: number;
  templateRebound?: boolean;
}

const RAW_TEMPLATE = `✅ Mail : example@email.com
✅ pass : demo-pass-123
    Exp : 4-9-26`;

/**
 * Which template is "the package default" (AC-03).
 *
 * A package's own template wins over a product-wide default, and the list is
 * already newest-first. More than one candidate at the winning level is
 * AMBIGUOUS: picking one silently would apply a format the operator never
 * chose, so the dialog asks instead.
 */
export function chooseDefaultTemplate<T extends { id: string; variantId: string | null }>(
  templates: readonly T[],
  variantId: string,
): { kind: 'pick'; template: T } | { kind: 'ambiguous' } | { kind: 'none' } {
  const scoped = templates.filter((template) => template.variantId === variantId);
  if (scoped.length === 1) return { kind: 'pick', template: scoped[0]! };
  if (scoped.length > 1) return { kind: 'ambiguous' };
  const productWide = templates.filter((template) => template.variantId === null);
  if (productWide.length === 1) return { kind: 'pick', template: productWide[0]! };
  if (productWide.length > 1) return { kind: 'ambiguous' };
  return { kind: 'none' };
}

/**
 * Preview masking (AC-04). The dialog never asks the server for a value back, so
 * this is presentation only: it hides what a person should not read over a
 * shoulder in a busy back office. `text`/`url` stay readable on purpose — the
 * operator typed them and must be able to compare them at a glance.
 */
export function maskPreviewValue(type: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (type === 'password' || type === 'code') {
    return `${'•'.repeat(Math.min(trimmed.length, 10))}${trimmed.length > 10 ? '…' : ''}`;
  }
  if (type === 'email') {
    const at = trimmed.indexOf('@');
    if (at <= 0) return '•'.repeat(Math.min(trimmed.length, 8));
    const local = trimmed.slice(0, at);
    const domain = trimmed.slice(at + 1);
    return `${local.slice(0, 1)}${'•'.repeat(Math.max(1, Math.min(local.length - 1, 6)))}@${domain}`;
  }
  return trimmed.length > 48 ? `${trimmed.slice(0, 45)}…` : trimmed;
}

/** Thai copy for the template-specific failures. No code ever reaches the screen. */
const TEMPLATE_ERRORS: Record<string, string> = {
  TEMPLATE_ARCHIVED: 'เทมเพลตนี้ถูกเก็บถาวรแล้ว — ยังไม่ได้บันทึก ข้อความยังอยู่ครบ',
  TEMPLATE_NOT_FOUND: 'ไม่พบเทมเพลตนี้แล้ว — ข้อความยังอยู่ครบ',
  VERSION_NOT_FOUND: 'ไม่พบเวอร์ชันที่เลือก — ข้อความยังอยู่ครบ',
  TEMPLATE_SCOPE_MISMATCH: 'เทมเพลตถูกย้ายไปแพ็กเกจอื่น — เลือกเทมเพลตใหม่',
  TEMPLATE_VERSION_CORRUPT: 'เทมเพลตนี้เสียหาย — เลือกใหม่หรือบันทึกเป็นข้อความอิสระ',
  FEATURE_DISABLED: 'ฟีเจอร์เทมเพลตยังไม่เปิดใช้งาน',
  VALUE_MISSING: 'กรอกค่าให้ครบทุกช่องที่จำเป็น',
  VALUE_UNKNOWN: 'มีค่าของช่องที่เทมเพลตนี้ไม่รู้จัก',
  VALUE_TOO_LONG: 'ค่าของช่องยาวเกินกำหนด',
  TEMPLATE_CONFLICT: 'มีผู้แก้เทมเพลตพร้อมกัน — โหลดเวอร์ชันล่าสุดก่อน',
};

function templateErrorCopy(code: string | undefined, fallback: string): string {
  if (code && TEMPLATE_ERRORS[code]) return TEMPLATE_ERRORS[code]!;
  return recordErrorMessage(code, fallback);
}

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
  const [mode, setMode] = useState<'raw' | 'structured' | 'template'>('raw');
  const [raw, setRaw] = useState('');
  const [method, setMethod] = useState<DeliveryMethod>('email');
  const [header, setHeader] = useState('');
  const [fields, setFields] = useState<StructuredField[]>(() =>
    deliveryMethodOption('email').fields.map((label) => ({ label, value: '' })),
  );
  const [instructions, setInstructions] = useState('');
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [busy, setBusy] = useState<'preview' | 'save' | 'save-another' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // ── AC-02 / AC-03 / AC-04 state ──────────────────────────────────────────
  /** A change that would throw away typed values stops here for confirmation. */
  const [pendingDiscard, setPendingDiscard] = useState<{
    question: string;
    apply: () => void;
  } | null>(null);
  /** Mobile collapse for the formatted preview; desktop always shows it. */
  const [previewOpen, setPreviewOpen] = useState(false);
  /** Preview said the pinned template no longer covers this package. */
  const [scopeMismatch, setScopeMismatch] = useState(false);
  /** What the package default looks like right now — set explicitly, never guessed. */
  const [defaultStatus, setDefaultStatus] = useState<'picked' | 'ambiguous' | 'none' | null>(null);
  /** Bumped to refetch the list for the same package (after Save & add another). */
  const [reloadNonce, setReloadNonce] = useState(0);

  // ── Template draft ──────────────────────────────────────────────────────
  const [templatesAvailable, setTemplatesAvailable] = useState(false);
  const [templates, setTemplates] = useState<TemplateDto[]>([]);
  const [picked, setPicked] = useState<PickedTemplate | null>(null);
  const [templateValues, setTemplateValues] = useState<Record<string, string>>({});
  /** Set when the server says the pinned template is gone; offers the fallback. */
  const [templateGone, setTemplateGone] = useState(false);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  /**
   * R-1 amendment: the server refuses to store a record against a template
   * whose package binding moved after the draft opened until the operator
   * explicitly confirms. Holding it here is what makes that confirmation
   * something the person SEES, not a silent success notice afterwards.
   */
  const [reboundConfirm, setReboundConfirm] = useState<{
    templateName: string;
    movedToVariantId: string | null;
    keepOpen: boolean;
  } | null>(null);

  const [stockAfterAdd, setStockAfterAdd] = useState<Record<string, number>>({});
  const inFlight = useRef(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const firstValueRef = useRef<HTMLInputElement>(null);

  const variant = variants.find((v) => v.id === variantId) ?? null;
  const option = deliveryMethodOption(method);
  const stockFor = (v: VariantOption): number => stockAfterAdd[v.id] ?? v.stock;

  /** Same text the server will compose — shown so the operator can compare. */
  const composed = useMemo(() => {
    if (mode === 'raw') return raw;
    if (mode === 'structured') return composeStructuredRecord({ header, fields, instructions });
    const content = picked?.content;
    if (!content) return '';
    return [
      content.header.trim(),
      ...content.fields
        .filter((f) => (templateValues[f.key] ?? '').trim() !== '')
        .map((f) => `${f.label.trim()} : ${templateValues[f.key]!.trim()}`),
      content.instructions.trim(),
    ]
      .filter(Boolean)
      .join('\n');
  }, [mode, raw, header, fields, instructions, picked, templateValues]);

  /**
   * What may be submitted is the ACCOUNT, not the chrome around it. Header and
   * instructions are reusable context, so they are deliberately not enough.
   */
  const dirty =
    mode === 'raw'
      ? raw.trim() !== ''
      : mode === 'structured'
        ? fields.some((f) => f.value.trim() !== '') ||
          (method === 'text' && instructions.trim() !== '')
        : Object.values(templateValues).some((value) => value.trim() !== '');

  function hasTemplateValues(): boolean {
    return Object.values(templateValues).some((value) => value.trim() !== '');
  }

  /**
   * AC-02: the package select is a draft-losing control, so it asks first when
   * the draft holds anything. Declining leaves both the package and the draft
   * exactly as they were.
   */
  function requestVariantChange(nextId: string): void {
    if (nextId === variantId) return;
    if (dirty) {
      const label = variants.find((v) => v.id === nextId)?.label ?? 'แพ็กเกจใหม่';
      setPendingDiscard({
        question: `เปลี่ยนแพ็กเกจเป็น “${label}” และล้างค่าที่กรอกไว้?`,
        apply: () => {
          setPendingDiscard(null);
          setVariantId(nextId);
        },
      });
      return;
    }
    setVariantId(nextId);
  }

  async function fetchTemplateVersion(
    templateId: string,
    version: number,
  ): Promise<TemplateVersionDto | null> {
    try {
      const res = await adminFetch(
        `/api/v1/admin/delivery-templates/${encodeURIComponent(templateId)}/versions/${version}`,
      );
      if (!res.ok) return null;
      const data = await safeJson<{ version?: TemplateVersionDto }>(res);
      return data?.version ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Load the picker. A non-2xx (flag off, no permission) hides the mode; a
   * package change reloads for the new package and lets the default selection
   * run again. Switching MODES never refetches and never clears a draft.
   */
  useEffect(() => {
    let cancelled = false;
    setPicked(null);
    setTemplateValues({});
    setTemplateGone(false);
    setScopeMismatch(false);
    setDefaultStatus(null);
    setPreview(null);
    setTemplatesAvailable(false);
    setTemplates([]);

    void (async () => {
      try {
        const res = await adminFetch(
          `/api/v1/admin/delivery-templates?productId=${encodeURIComponent(productId)}&variantId=${encodeURIComponent(variantId)}`,
        );
        if (cancelled) return;
        if (!res.ok) {
          // Template mode is genuinely unavailable; tell the user by dropping
          // out of it rather than leaving an empty picker.
          if (mode === 'template') setMode('raw');
          return;
        }
        const data = await safeJson<{ templates?: TemplateDto[] }>(res);
        if (cancelled) return;
        setTemplatesAvailable(true);
        setTemplates(data?.templates ?? []);
      } catch {
        // A network failure is not a reason to throw away typed values: the
        // draft stays and raw/structured remain usable.
        if (!cancelled) setError('โหลดรายการเทมเพลตไม่สำเร็จ — ข้อความที่กรอกยังอยู่ครบ');
      }
    })();

    return () => {
      cancelled = true;
    };
    // `mode` is intentionally not a dependency: switching modes must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, variantId, reloadNonce]);

  /** Adopt a template version. Values are only cleared by an explicit change. */
  async function applyPickTemplate(template: TemplateDto): Promise<void> {
    setLoadingTemplate(true);
    setError(null);
    setTemplateGone(false);
    setScopeMismatch(false);
    try {
      const version = template.currentVersion;
      const content =
        template.version && template.version.version === version
          ? template.version
          : await fetchTemplateVersion(template.id, version);
      if (!content || content.fieldsCorrupt) {
        setError(TEMPLATE_ERRORS['TEMPLATE_VERSION_CORRUPT']!);
        return;
      }
      const sameTemplate = picked?.id === template.id && picked.version === version;
      setPicked({
        id: template.id,
        name: template.name,
        version,
        latestVersion: template.currentVersion,
        content,
      });
      // Re-selecting the same template keeps every value; a different template
      // starts clean, which only happens after the operator confirmed the loss.
      if (!sameTemplate) setTemplateValues({});
      setPreview(null);
    } finally {
      setLoadingTemplate(false);
    }
  }

  /**
   * AC-02: a template change is a draft-losing change, so it is a question, not
   * an action. The picker keeps showing the old choice until it is answered.
   */
  function requestPickTemplate(template: TemplateDto): void {
    if (picked?.id === template.id) return;
    if (hasTemplateValues()) {
      setPendingDiscard({
        question: `เปลี่ยนเป็นเทมเพลต “${template.name}” และล้างค่าที่กรอกไว้?`,
        apply: () => {
          setPendingDiscard(null);
          void applyPickTemplate(template);
        },
      });
      return;
    }
    void applyPickTemplate(template);
  }

  // The package default is selected for the operator; ambiguity is reported,
  // never resolved by guessing (AC-03).
  useEffect(() => {
    if (!templatesAvailable || picked || templates.length === 0) return;
    const choice = chooseDefaultTemplate(templates, variantId);
    if (choice.kind === 'pick') {
      if (!choice.template.version) return;
      setDefaultStatus('picked');
      void applyPickTemplate(choice.template as TemplateDto);
      return;
    }
    setDefaultStatus(choice.kind === 'ambiguous' ? 'ambiguous' : 'none');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templatesAvailable, templates, picked, variantId]);

  // A newer version while the draft is open is REPORTED — never applied.
  useEffect(() => {
    if (!picked) return;
    const live = templates.find((t) => t.id === picked.id);
    if (!live || live.currentVersion <= picked.version) return;
    setPicked((current) =>
      current && current.latestVersion !== live.currentVersion
        ? { ...current, latestVersion: live.currentVersion }
        : current,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, picked?.id]);

  /** Explicit reload: adopt the newer version, keep values by stable field key. */
  async function reloadTemplate(): Promise<void> {
    if (!picked) return;
    setLoadingTemplate(true);
    try {
      const live = templates.find((t) => t.id === picked.id);
      // The server response can be ahead of the last list read; take the newest
      // version either source knows about.
      const target = Math.max(live?.currentVersion ?? 0, picked.latestVersion);
      const content = await fetchTemplateVersion(picked.id, target);
      if (!content || content.fieldsCorrupt) {
        setError(TEMPLATE_ERRORS['TEMPLATE_VERSION_CORRUPT']!);
        return;
      }
      const allowed = new Set(content.fields.map((f) => f.key));
      const kept = Object.fromEntries(
        Object.entries(templateValues).filter(([key]) => allowed.has(key)),
      );
      const dropped = Object.keys(templateValues).filter((key) => !allowed.has(key)).length;
      setPicked({ ...picked, version: target, latestVersion: target, content });
      setTemplateValues(kept);
      setNotice(
        dropped > 0
          ? `โหลด v${target} แล้ว — ค่าของ ${dropped} ช่องที่ถูกนำออกถูกละไว้`
          : `โหลด v${target} แล้ว — ค่าที่กรอกยังอยู่ครบ`,
      );
      setPreview(null);
    } finally {
      setLoadingTemplate(false);
    }
  }

  /**
   * The ONLY way typed credentials survive an archived/gone template: an
   * explicit, visible downgrade to the existing structured path. Never automatic.
   */
  function downgradeToStructured(): void {
    const content = picked?.content;
    if (!content) return;
    setMode('structured');
    setMethod(content.deliveryMethod);
    setHeader(content.header);
    setFields(content.fields.map((f) => ({ label: f.label, value: templateValues[f.key] ?? '' })));
    setInstructions(content.instructions);
    setTemplateGone(false);
    setPreview(null);
    setError(null);
    setNotice('สลับเป็นข้อความอิสระแล้ว — ตรวจตัวอย่างอีกครั้งก่อนบันทึก');
  }

  function changeMethod(next: DeliveryMethod): void {
    setMethod(next);
    setFields(deliveryMethodOption(next).fields.map((label) => ({ label, value: '' })));
    setPreview(null);
  }

  function patchField(index: number, patch: Partial<StructuredField>): void {
    setFields((arr) => arr.map((f, i) => (i === index ? { ...f, ...patch } : f)));
    setPreview(null);
  }

  function body(apply: boolean, confirmRebound = false): Record<string, unknown> {
    if (mode === 'template' && picked) {
      return {
        productId,
        variantId,
        mode: 'template',
        templateId: picked.id,
        templateVersion: picked.version,
        templateValues,
        apply,
        ...(confirmRebound ? { confirmRebound: true } : {}),
      };
    }
    return {
      productId,
      variantId,
      mode,
      ...(mode === 'raw'
        ? { raw }
        : {
            structured: { header, fields, instructions },
            deliveryMethod: method,
          }),
      apply,
    };
  }

  /**
   * Clear only what belongs to the account that was just stored: the record
   * itself (and its values). The chosen product, package, template/version,
   * delivery method, header and reusable instructions survive. Nothing is
   * cleared until the server has confirmed `added === 1`.
   */
  function clearAccountFields(): void {
    if (mode === 'raw') {
      setRaw('');
      window.setTimeout(() => rawRef.current?.focus(), 0);
      return;
    }
    if (mode === 'template') {
      setTemplateValues((prev) => Object.fromEntries(Object.keys(prev).map((key) => [key, ''])));
      return;
    }
    setFields((arr) => arr.map((f) => ({ ...f, value: '' })));
    window.setTimeout(() => firstValueRef.current?.focus(), 0);
  }

  async function send(apply: boolean, keepOpen = false, confirmRebound = false): Promise<void> {
    if (inFlight.current) return;
    if (!variant) {
      setError('เลือกแพ็กเกจก่อนบันทึก');
      return;
    }
    if (mode === 'template' && (!picked || !picked.content)) {
      setError('เลือกเทมเพลตก่อนบันทึก');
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
        body: JSON.stringify(body(apply, confirmRebound)),
      });
      const data = await safeJson<
        (PreviewResponse & Partial<ApplyResponse>) & { error?: string; reason?: string }
      >(res);
      if (!res.ok) {
        // Nothing is cleared here: a rejected record must stay on screen so a
        // typo can be corrected instead of retyped.
        const code = data.reason ?? data.error;
        setError(templateErrorCopy(code, data.message ?? 'บันทึกบัญชีไม่สำเร็จ'));
        if (
          code === 'TEMPLATE_ARCHIVED' ||
          code === 'TEMPLATE_NOT_FOUND' ||
          code === 'VERSION_NOT_FOUND'
        ) {
          setTemplateGone(true);
        }
        if (code === 'TEMPLATE_SCOPE_MISMATCH') {
          // AC-02: the pinned template no longer covers this package, but the
          // typed account is intact. Keep the template and every value on
          // screen; the operator chooses another template deliberately (which
          // runs through the discard confirmation).
          setScopeMismatch(true);
        }
        if (code === 'TEMPLATE_REBOUND_CONFIRM') {
          const moved = data as typeof data & {
            template?: { name?: string };
            movedToVariantId?: string | null;
          };
          setReboundConfirm({
            templateName: moved.template?.name ?? picked?.name ?? 'เทมเพลตนี้',
            movedToVariantId: moved.movedToVariantId ?? null,
            keepOpen,
          });
        }
        return;
      }
      setPreview(data);
      // A preview/apply response is the authoritative staleness signal: the
      // version we pinned is no longer the latest. Report it; never substitute.
      if (data.templateStale && typeof data.latestVersion === 'number') {
        const latest = data.latestVersion;
        setPicked((current) =>
          current && latest > current.version ? { ...current, latestVersion: latest } : current,
        );
      }
      if (!apply) return;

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

      // R-1: the record stored is the one previewed, even if the template was
      // reassigned in between. Say so instead of pretending nothing changed.
      if (data.templateRebound) {
        setNotice(`${success} · เทมเพลตถูกย้ายแพ็กเกจหลังตรวจตัวอย่าง — บันทึกตามเวอร์ชันที่เลือก`);
      }

      if (keepOpen) {
        // AC-03: clear the account, drop the one-account override and give the
        // package its default template back. A failed or duplicate submission
        // never reaches here, so an existing draft always survives.
        clearAccountFields();
        setPreview(null);
        setReboundConfirm(null);
        setScopeMismatch(false);
        setPendingDiscard(null);
        setPicked(null);
        setTemplateValues({});
        setDefaultStatus(null);
        // "Save and add another" returns the draft to the package it was
        // opened for, so the next account cannot be filed under a package the
        // operator picked for the previous one.
        const fallback = defaultVariantId ?? variants[0]?.id ?? '';
        if (variantId !== fallback) setVariantId(fallback);
        setReloadNonce((nonce) => nonce + 1);
        setNotice(`${success} · กรอกบัญชีถัดไปได้เลย`);
        onAdded?.(success);
        return;
      }

      setDone(true);
      onSaved(success);
    } catch {
      setError('เชื่อมต่อไม่สำเร็จ — ข้อความยังอยู่ครบ ลองอีกครั้ง');
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  // Escape closes, unless a save is in flight.
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const templateStale = picked !== null && picked.latestVersion > picked.version;

  // ── Formatted preview model (AC-04) ──────────────────────────────────────
  // Structure comes from the pinned definition; values are masked HERE, in the
  // browser. The server never sends a rendered value back, so there is nothing
  // to echo.
  const previewHeader =
    mode === 'template' ? (picked?.content?.header ?? '') : mode === 'structured' ? header : '';
  const previewInstructions =
    mode === 'template'
      ? (picked?.content?.instructions ?? '')
      : mode === 'structured'
        ? instructions
        : '';
  const previewRows =
    mode === 'template' && picked?.content
      ? picked.content.fields.map((field) => ({
          key: field.key,
          label: field.label,
          type: field.type as string,
          value: templateValues[field.key] ?? '',
          required: field.required,
        }))
      : mode === 'structured'
        ? fields.map((field, index) => ({
            key: `row-${index}`,
            label: field.label,
            type: 'text',
            value: field.value,
            required: true,
          }))
        : [];

  const previewPanel = (
    <aside className="min-w-0 lg:sticky lg:top-0">
      <button
        type="button"
        onClick={() => setPreviewOpen((open) => !open)}
        aria-expanded={previewOpen}
        aria-controls="qa-preview"
        className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-line px-3 text-sm font-semibold text-fg lg:hidden"
      >
        ตัวอย่างการส่งมอบ
        <span className="text-xs text-fg-placeholder">{previewOpen ? 'ซ่อน' : 'แสดง'}</span>
      </button>
      <div
        id="qa-preview"
        className={cn('mt-2 lg:mt-0 lg:block', previewOpen ? 'block' : 'hidden')}
      >
        <div className="rounded-xl border border-line-subtle bg-surface p-3">
          <h3 className="text-sm font-semibold text-fg">ตัวอย่างการส่งมอบ</h3>
          <p className="mt-0.5 text-[11px] text-fg-placeholder">
            แสดงหัวข้อ ช่องข้อมูล และหมายเหตุ — ค่ารหัสผ่าน/อีเมลถูกปิดบังในหน้านี้
          </p>

          {mode === 'raw' ? (
            <p className="mt-2 rounded-lg bg-surface-sunken px-2 py-2 text-xs text-fg-muted">
              โหมดข้อความดิบ: ระบบเก็บตามที่พิมพ์ รวมบรรทัดว่างและการเว้นวรรค —
              ข้อความเต็มอยู่ในช่องกรอกด้านซ้าย
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {previewHeader.trim() && (
                <p className="whitespace-pre-wrap break-words rounded bg-surface-sunken px-2 py-1.5 font-mono text-xs text-fg-secondary">
                  {previewHeader}
                </p>
              )}
              {previewRows.length === 0 ? (
                <p className="text-xs text-fg-placeholder">ยังไม่มีช่องข้อมูล</p>
              ) : (
                <dl className="space-y-1.5">
                  {previewRows.map((row) => {
                    const masked = maskPreviewValue(row.type, row.value);
                    return (
                      <div key={row.key} className="grid grid-cols-[minmax(0,7rem)_1fr] gap-2">
                        <dt className="truncate text-xs text-fg-muted">
                          {row.label.trim() || '—'}
                          {row.required && <span className="text-fg-error"> *</span>}
                        </dt>
                        <dd
                          className={cn(
                            'break-words font-mono text-xs',
                            masked ? 'text-fg-secondary' : 'text-fg-placeholder',
                          )}
                        >
                          {masked || '(ยังไม่ได้กรอก)'}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}
              {previewInstructions.trim() && (
                <p className="whitespace-pre-wrap break-words rounded bg-surface-sunken px-2 py-1.5 text-xs text-fg-muted">
                  {previewInstructions}
                </p>
              )}
            </div>
          )}

          {preview && (
            <div className="mt-3 border-t border-line-subtle pt-2">
              <p className="text-xs font-semibold text-fg">
                ผลตรวจจากเซิร์ฟเวอร์ · {preview.count} รายการ → {preview.variant.label}
              </p>
              <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded bg-surface-sunken px-2 py-1.5 font-mono text-[11px] text-fg-secondary">
                {preview.masked}
              </pre>
              <p className="mt-1 text-[11px] text-fg-placeholder">
                {preview.lines} บรรทัด · {preview.length} ตัวอักษร · ข้อความเต็มไม่ถูกส่งกลับมา
                {preview.template ? ` · เทมเพลต v${preview.template.version}` : ''}
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`เพิ่มบัญชีด่วน ${productName}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-t-2xl border border-line bg-surface-elevated sm:rounded-2xl">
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

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="qa-product" className="mb-1.5 block text-sm font-medium text-fg-muted">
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
              <label htmlFor="qa-variant" className="mb-1.5 block text-sm font-medium text-fg-muted">
                แพ็กเกจ *
              </label>
              <select
                id="qa-variant"
                value={variantId}
                onChange={(e) => requestVariantChange(e.target.value)}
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
              {templatesAvailable && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-fg-secondary">
                  <input
                    type="radio"
                    name="qa-mode"
                    checked={mode === 'template'}
                    onChange={() => {
                      setMode('template');
                      setPreview(null);
                    }}
                    className="h-4 w-4 accent-peach-600"
                  />
                  ใช้เทมเพลต
                </label>
              )}
            </div>
          </fieldset>

          {mode === 'raw' ? (
            <div>
              <label htmlFor="qa-raw" className="mb-1.5 block text-sm font-semibold text-fg">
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
          ) : mode === 'structured' ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="qa-method" className="mb-1.5 block text-sm font-medium text-fg-muted">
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
                <label htmlFor="qa-header" className="mb-1.5 block text-sm font-medium text-fg-muted">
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
                            option.destination && i === 0
                              ? 'ปลายทาง เช่น name@email.com'
                              : 'ค่าที่จะส่งให้ลูกค้า'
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
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="qa-template" className="mb-1.5 block text-sm font-medium text-fg-muted">
                  เทมเพลต *
                </label>
                <select
                  id="qa-template"
                  value={picked?.id ?? ''}
                  onChange={(e) => {
                    const next = templates.find((t) => t.id === e.target.value);
                    if (next) requestPickTemplate(next);
                  }}
                  disabled={loadingTemplate}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-peach-500 disabled:opacity-60"
                >
                  <option value="">— เลือกเทมเพลต —</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.variantId ? '' : ' · ทั้งสินค้า'} · v{t.currentVersion}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-fg-placeholder">
                  เทมเพลตเก็บเฉพาะรูปแบบ ไม่เก็บรหัสผ่านจริง — ค่าที่กรอกจะถูกเข้ารหัสกับบัญชีนี้เท่านั้น
                </p>
                {defaultStatus === 'picked' && picked && (
                  <p className="mt-1 text-xs text-fg-placeholder">
                    ใช้เทมเพลตเริ่มต้น “{picked.name}” v{picked.version} — เปลี่ยนได้ก่อนบันทึก
                  </p>
                )}
                {defaultStatus === 'ambiguous' && !picked && (
                  <p role="status" className="mt-2 rounded-lg border border-line-subtle bg-surface px-3 py-2 text-xs text-fg-muted">
                    มีเทมเพลตเริ่มต้นหลายรายการสำหรับแพ็กเกจนี้ — เลือกเองเพื่อไม่ให้ใช้ผิด
                  </p>
                )}
                {defaultStatus === 'none' && !picked && (
                  <p role="status" className="mt-2 rounded-lg border border-line-subtle bg-surface px-3 py-2 text-xs text-fg-muted">
                    แพ็กเกจนี้ยังไม่มีเทมเพลตที่ใช้งานได้ (อาจถูกเก็บถาวร) — เลือกเทมเพลตเอง
                    หรือใช้การวางข้อความ/กรอกเป็นช่อง
                  </p>
                )}
              </div>

              {templates.length === 0 && (
                <p className="rounded-lg border border-line-subtle bg-surface px-3 py-2 text-sm text-fg-muted">
                  ยังไม่มีเทมเพลตสำหรับแพ็กเกจนี้ — ใช้การวางข้อความดิบหรือกรอกเป็นช่องได้ตามเดิม
                </p>
              )}

              {templateStale && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-lg border border-jade-500/40 bg-jade-500/15 px-3 py-2 text-sm text-fg-success"
                >
                  <p className="font-semibold">
                    มีเทมเพลตเวอร์ชันใหม่ (v{picked?.latestVersion})
                  </p>
                  <p className="mt-0.5 text-xs">
                    ระบบจะบันทึกตาม v{picked?.version} ที่ตรวจตัวอย่างไว้ จนกว่าจะเลือกโหลดใหม่
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void reloadTemplate()}
                      className="min-h-[36px] rounded-lg border border-line-brand px-3 text-xs font-semibold text-fg-brand"
                    >
                      โหลด v{picked?.latestVersion} ใหม่
                    </button>
                    <span className="inline-flex items-center px-1 text-xs text-fg-muted">
                      ใช้เวอร์ชันที่เลือก (v{picked?.version})
                    </span>
                  </div>
                </div>
              )}

              {picked?.content && (
                <div className="space-y-2">
                  {picked.content.header.trim() && (
                    <p className="rounded-lg bg-surface-sunken px-3 py-2 font-mono text-xs text-fg-secondary">
                      {picked.content.header}
                    </p>
                  )}
                  {picked.content.fields.map((field) => (
                    <label key={field.key} className="block">
                      <span className="mb-0.5 block text-sm font-medium text-fg-muted">
                        {field.label}
                        {field.required && <span className="text-fg-error"> *</span>}
                      </span>
                      <input
                        type={field.type === 'password' ? 'password' : field.type === 'email' ? 'email' : 'text'}
                        value={templateValues[field.key] ?? ''}
                        onChange={(e) => {
                          setTemplateValues((prev) => ({ ...prev, [field.key]: e.target.value }));
                          setPreview(null);
                        }}
                        placeholder={field.placeholder ?? ''}
                        spellCheck={false}
                        autoComplete="off"
                        className="w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-sm text-fg placeholder:text-fg-placeholder focus:outline-none focus:ring-2 focus:ring-peach-500"
                      />
                    </label>
                  ))}
                  {picked.content.instructions.trim() && (
                    <p className="whitespace-pre-wrap rounded-lg bg-surface-sunken px-3 py-2 text-xs text-fg-muted">
                      {picked.content.instructions}
                    </p>
                  )}
                </div>
              )}

              {scopeMismatch && (
                <div className="rounded-lg border border-oat-200 bg-[var(--bg-warning)] px-3 py-2 text-sm text-fg-warning dark:border-amber-700">
                  <p className="font-semibold">เทมเพลตนี้ถูกย้ายไปแพ็กเกจอื่นแล้ว</p>
                  <p className="mt-0.5 text-xs">
                    ค่าที่กรอกยังอยู่ครบทุกช่อง — เลือกเทมเพลตที่ตรงกับแพ็กเกจนี้
                    (ระบบจะถามก่อนล้างค่า) หรือเปลี่ยนแพ็กเกจกลับ
                  </p>
                </div>
              )}

              {templateGone && (
                <div className="rounded-lg border border-error bg-error px-3 py-2 text-sm text-fg-error">
                  <p>เทมเพลตนี้ใช้ไม่ได้แล้ว — ค่าที่กรอกยังอยู่ครบ</p>
                  <button
                    type="button"
                    onClick={downgradeToStructured}
                    className="mt-2 min-h-[36px] rounded-lg border border-line px-3 text-xs font-semibold"
                  >
                    บันทึกเป็นข้อความอิสระ
                  </button>
                </div>
              )}
            </div>
          )}

          </div>

          {previewPanel}
          </div>

          {/* AC-02 — one confirmation for every draft-losing change. */}
          {pendingDiscard && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-oat-200 bg-[var(--bg-warning)] px-3 py-2 text-sm text-fg-warning dark:border-amber-700"
            >
              <p className="font-semibold">{pendingDiscard.question}</p>
              <p className="mt-0.5 text-xs">ยังไม่มีอะไรถูกเปลี่ยน — ค่าที่กรอกอยู่ครบ</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={pendingDiscard.apply}
                  disabled={busy !== null}
                  className="min-h-[36px] rounded-lg bg-peach-500 px-3 text-xs font-semibold text-white disabled:opacity-50"
                >
                  ยืนยัน เปลี่ยนและล้างค่า
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDiscard(null)}
                  disabled={busy !== null}
                  className="min-h-[36px] rounded-lg border border-line px-3 text-xs font-semibold text-fg-secondary disabled:opacity-50"
                >
                  ไม่เปลี่ยน เก็บค่าต่อ
                </button>
              </div>
            </div>
          )}

          {notice && (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 flex items-start gap-2 rounded-lg border border-jade-500/40 bg-jade-500/15 px-3 py-2 text-sm text-fg-success"
            >
              <Check size={16} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{notice}</span>
            </div>
          )}

          {reboundConfirm && (
            <div
              role="alert"
              className="rounded-lg border border-oat-200 bg-[var(--bg-warning)] px-3 py-2 text-sm text-fg-warning dark:border-amber-700"
            >
              <p className="font-semibold">
                เทมเพลต “{reboundConfirm.templateName}” ถูกย้ายไป
                {(() => {
                  const moved = variants.find(
                    (v) => v.id === reboundConfirm.movedToVariantId,
                  );
                  if (moved) return `แพ็กเกจ ${moved.label}`;
                  return reboundConfirm.movedToVariantId ? 'แพ็กเกจอื่น' : 'ทั้งสินค้า';
                })()}
                หลังตรวจตัวอย่าง
              </p>
              <p className="mt-0.5 text-xs text-fg-warning">
                ยังไม่ได้บันทึกอะไร — ยืนยันเพื่อบันทึกตาม v{picked?.version} ที่ตรวจไว้ หรือ
                ยกเลิกแล้วเลือกใหม่
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const keepOpen = reboundConfirm.keepOpen;
                    setReboundConfirm(null);
                    void send(true, keepOpen, true);
                  }}
                  disabled={busy !== null}
                  className="min-h-[36px] rounded-lg bg-peach-500 px-3 text-xs font-semibold text-white disabled:opacity-50"
                >
                  ยืนยัน บันทึกตามเวอร์ชันที่เลือก
                </button>
                <button
                  type="button"
                  onClick={() => setReboundConfirm(null)}
                  disabled={busy !== null}
                  className="min-h-[36px] rounded-lg border border-line px-3 text-xs font-semibold text-fg-secondary disabled:opacity-50"
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-error bg-error px-3 py-2 text-sm text-fg-error">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}
        </div>

        {/* Footer: stacked on a phone so none is squeezed. */}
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
