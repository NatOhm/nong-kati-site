/**
 * Delivery templates — the pure core (PIX-I05, stage I05-A).
 *
 * A template is a reusable FORMAT, not a credential store. This module is the
 * single place that decides what a template may contain, so the preview and the
 * apply cannot disagree and no route can invent a looser schema.
 *
 * The guarantees that make "a template can never hold an account" structural
 * rather than a promise:
 *
 *  - A field definition is `{ key, label, type, required, placeholder? }` and
 *    nothing else. `value`, `defaultValue`, `example`, `sample` and `secret` are
 *    REJECTED (STRICT_BODY), never stripped — a silently dropped key would let
 *    an operator believe they saved a default that does not exist.
 *  - Unknown top-level keys are rejected for the same reason. `values` on a
 *    create/version body is therefore impossible, not merely ignored.
 *  - `{{…}}` is rejected: labels and instructions are literal text, so a
 *    template cannot reference a value.
 *  - Rendering joins labels with the values supplied by ONE inventory request
 *    through `composeStructuredRecord()`, the accepted I03 composer. Nothing
 *    here writes, stores or echoes a value.
 *
 * Keys are server-generated (`fld_` + 12 base-36 chars) and stable across
 * versions, so a client can send `{ fld_…: "…" }` without ever knowing a label
 * and an edit that renames a label does not orphan a value.
 *
 * Formatting fidelity is the I03 contract: the rendered bytes equal what the
 * structured composer produces for the same header/fields/instructions. It is
 * deliberately NOT the supplier's pasted layout (R-3); arbitrary layout stays
 * in raw mode.
 */

import {
  MAX_FIELD_LABEL_CHARS,
  MAX_FIELD_VALUE_CHARS,
  MAX_RECORD_FIELDS,
  byteLength,
} from './inventoryCaps';
import {
  composeStructuredRecord,
  isDeliveryMethod,
  type DeliveryMethod,
} from './deliveryRecord';

/** Input types a field may declare. `password`/`code` are masked INPUT types. */
export const TEMPLATE_FIELD_TYPES = ['text', 'email', 'password', 'url', 'code'] as const;
export type TemplateFieldType = (typeof TEMPLATE_FIELD_TYPES)[number];

export interface TemplateField {
  /** `fld_` + 12 [a-z0-9] characters, generated server-side, stable forever. */
  key: string;
  label: string;
  type: TemplateFieldType;
  required: boolean;
  placeholder?: string;
}

export interface TemplateContent {
  deliveryMethod: DeliveryMethod;
  /** The field that carries the customer's destination, or null for `text`. */
  destinationKey: string | null;
  header: string;
  fields: TemplateField[];
  instructions: string;
}

/** Maximum fields per template (same ceiling as the I03 structured composer). */
export const MAX_TEMPLATE_FIELDS = MAX_RECORD_FIELDS;

/** Maximum characters in the header line. */
export const MAX_TEMPLATE_HEADER_CHARS = MAX_FIELD_VALUE_CHARS;

/** Maximum characters in the instructions block. */
export const MAX_TEMPLATE_INSTRUCTIONS_CHARS = 2_000;

/** Maximum characters in a field placeholder. */
export const MAX_TEMPLATE_PLACEHOLDER_CHARS = 200;

/** Maximum canonical JSON size of one version's definition (16 KiB). */
export const MAX_TEMPLATE_CONTENT_BYTES = 16_384;

/** Maximum packages one copy-to-packages request may create. */
export const MAX_COPY_TARGETS = 20;

const FIELD_KEY_RE = /^fld_[a-z0-9]{12}$/;

export type TemplateError =
  | 'STRICT_BODY'
  | 'INVALID_METHOD'
  | 'INVALID_FIELD'
  | 'TOO_MANY_FIELDS'
  | 'FIELD_TOO_LONG'
  | 'DUPLICATE_FIELD_KEY'
  | 'INVALID_FIELD_KEY'
  | 'DESTINATION_REQUIRED'
  | 'DESTINATION_UNKNOWN'
  | 'INTERPOLATION_NOT_ALLOWED'
  | 'CONTROL_CHARS'
  | 'TOO_LARGE'
  | 'CREDENTIAL_MATERIAL'
  | 'FIELD_TYPE_CHANGED'
  | 'VALUE_MISSING'
  | 'VALUE_UNKNOWN'
  | 'VALUE_TOO_LONG';

export interface TemplateIssue {
  ok: false;
  error: TemplateError;
  /** Thai copy for the operator. Never contains the offending text. */
  message: string;
  /** Where the screen should point, when it can be named safely. */
  location?: { field?: 'header' | 'instructions' | 'label' | 'placeholder'; index?: number; line?: number };
}

export type TemplateResult<T> = { ok: true; value: T } | TemplateIssue;

const MESSAGES: Record<TemplateError, string> = {
  STRICT_BODY: 'คำขอมีข้อมูลที่ไม่รองรับ — เทมเพลตเก็บได้เฉพาะรูปแบบ ไม่มีช่องสำหรับรหัสผ่าน',
  INVALID_METHOD: 'ช่องทางส่งมอบไม่ถูกต้อง',
  INVALID_FIELD: 'ช่องข้อมูลไม่ถูกต้อง',
  TOO_MANY_FIELDS: `เพิ่มช่องข้อมูลได้ไม่เกิน ${MAX_TEMPLATE_FIELDS} ช่อง`,
  FIELD_TOO_LONG: 'ชื่อช่อง ค่าเริ่มต้นตัวอย่าง หรือหมายเหตุยาวเกินกำหนด',
  DUPLICATE_FIELD_KEY: 'รหัสช่องข้อมูลซ้ำกัน',
  INVALID_FIELD_KEY: 'รหัสช่องข้อมูลไม่ถูกต้อง — ระบบสร้างรหัสให้เอง',
  DESTINATION_REQUIRED: 'เลือกช่องปลายทางสำหรับช่องทางส่งมอบนี้',
  DESTINATION_UNKNOWN: 'ช่องปลายทางต้องเป็นหนึ่งในช่องข้อมูลของเทมเพลต',
  INTERPOLATION_NOT_ALLOWED: 'ใช้ {{…}} ในเทมเพลตไม่ได้ — ข้อความเป็นข้อความจริงเท่านั้น',
  CONTROL_CHARS: 'มีอักขระควบคุมที่ใช้ไม่ได้',
  TOO_LARGE: 'เนื้อหาเทมเพลตใหญ่เกินกำหนด',
  CREDENTIAL_MATERIAL: 'พบข้อความที่ดูเหมือนรหัสผ่านจริง — เทมเพลตต้องเก็บเฉพาะรูปแบบ',
  FIELD_TYPE_CHANGED: 'เปลี่ยนชนิดของช่องที่มีอยู่ไม่ได้ — สร้างช่องใหม่แทน',
  VALUE_MISSING: 'กรอกค่าให้ครบทุกช่องที่จำเป็น',
  VALUE_UNKNOWN: 'มีค่าของช่องที่ไม่รู้จักในเทมเพลตนี้',
  VALUE_TOO_LONG: 'ค่าของช่องยาวเกินกำหนด',
};

const fail = (
  error: TemplateError,
  location?: TemplateIssue['location'],
): TemplateIssue => ({ ok: false, error, message: MESSAGES[error], ...(location ? { location } : {}) });

export function isTemplateFieldKey(value: unknown): value is string {
  return typeof value === 'string' && FIELD_KEY_RE.test(value);
}

const BASE36 = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** 36 × 7 = 252: reject the top four byte values so every char is uniform. */
const BASE36_MAX_BYTE = 252;

/**
 * Server-generated field key: `fld_` + 12 base-36 chars from a CSPRNG.
 *
 * Rejection sampling instead of `% 36` on every byte: 256 is not a multiple of
 * 36, so a plain modulo would make the first four alphabet characters ~12%
 * more likely. One extra draw is cheaper than a biased identifier.
 */
export function newFieldKey(): string {
  const key = new Uint8Array(12);
  let filled = 0;
  while (filled < key.length) {
    const draw = new Uint8Array(key.length);
    globalThis.crypto.getRandomValues(draw);
    for (const byte of draw) {
      if (byte >= BASE36_MAX_BYTE) continue;
      key[filled] = BASE36.charCodeAt(byte % 36);
      filled += 1;
      if (filled === key.length) break;
    }
  }
  return `fld_${String.fromCharCode(...key)}`;
}

const ALLOWED_FIELD_MEMBERS = new Set(['key', 'label', 'type', 'required', 'placeholder']);
const ALLOWED_CONTENT_MEMBERS = new Set([
  'deliveryMethod',
  'destinationKey',
  'destinationIndex',
  'header',
  'fields',
  'instructions',
]);

/** Reject any member the schema does not define — the credential-store guard. */
function hasUnknownMember(row: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(row).some((key) => !allowed.has(key));
}

function hasControlChars(value: string): boolean {
  // \n, \r and \t are legitimate (the record is multi-line by design).
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

/**
 * Parse a field array strictly. Anything unexpected is an error, never a
 * silent drop: the operator must learn that their `defaultValue` was refused.
 */
export function parseTemplateFields(raw: unknown): TemplateResult<TemplateField[]> {
  if (!Array.isArray(raw)) return fail('INVALID_FIELD');
  if (raw.length > MAX_TEMPLATE_FIELDS) return fail('TOO_MANY_FIELDS');

  const out: TemplateField[] = [];
  const seen = new Set<string>();

  for (let index = 0; index < raw.length; index += 1) {
    const entry = raw[index];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return fail('INVALID_FIELD', { index });
    }
    const row = entry as Record<string, unknown>;
    if (hasUnknownMember(row, ALLOWED_FIELD_MEMBERS)) return fail('STRICT_BODY', { index });

    const key = row['key'];
    if (!isTemplateFieldKey(key)) return fail('INVALID_FIELD_KEY', { index });
    if (seen.has(key)) return fail('DUPLICATE_FIELD_KEY', { index });
    seen.add(key);

    const label = typeof row['label'] === 'string' ? row['label'] : '';
    if (!label.trim()) return fail('INVALID_FIELD', { index, field: 'label' });
    if (label.length > MAX_FIELD_LABEL_CHARS) return fail('FIELD_TOO_LONG', { index, field: 'label' });
    if (hasControlChars(label)) return fail('CONTROL_CHARS', { index, field: 'label' });
    if (/\{\{|\}\}/.test(label)) {
      return fail('INTERPOLATION_NOT_ALLOWED', { index, field: 'label' });
    }

    const type = row['type'];
    if (typeof type !== 'string' || !(TEMPLATE_FIELD_TYPES as readonly string[]).includes(type)) {
      return fail('INVALID_FIELD', { index });
    }

    if (typeof row['required'] !== 'boolean') return fail('INVALID_FIELD', { index });

    const placeholder = row['placeholder'];
    if (placeholder !== undefined) {
      if (typeof placeholder !== 'string') return fail('INVALID_FIELD', { index });
      if (placeholder.length > MAX_TEMPLATE_PLACEHOLDER_CHARS) {
        return fail('FIELD_TOO_LONG', { index, field: 'placeholder' });
      }
      if (hasControlChars(placeholder)) {
        return fail('CONTROL_CHARS', { index, field: 'placeholder' });
      }
    }

    out.push({
      key,
      label,
      type: type as TemplateFieldType,
      required: row['required'],
      ...(placeholder !== undefined ? { placeholder: placeholder as string } : {}),
    });
  }

  return { ok: true, value: out };
}

/**
 * Assign server-generated keys to a submitted field list.
 *
 * Keys are never accepted from a client except as a REFERENCE to a key this
 * template already owns: an edit keeps its keys (labels may change, values stay
 * attached), a new field gets a fresh one, and a key from another template is
 * refused. This is what makes "stable identifiers" true rather than hoped for.
 */
export function assignFieldKeys(
  rawFields: unknown,
  history: readonly (readonly TemplateField[])[] = [],
): TemplateResult<TemplateField[]> {
  if (!Array.isArray(rawFields)) return fail('INVALID_FIELD');

  const owned = new Set(history.flatMap((version) => version.map((field) => field.key)));
  const used = new Set<string>();
  const out: unknown[] = [];

  for (let index = 0; index < rawFields.length; index += 1) {
    const entry = rawFields[index];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return fail('INVALID_FIELD', { index });
    }
    const row = { ...(entry as Record<string, unknown>) };
    const supplied = row['key'];
    if (supplied !== undefined) {
      if (!isTemplateFieldKey(supplied) || !owned.has(supplied) || used.has(supplied)) {
        return fail('INVALID_FIELD_KEY', { index });
      }
      used.add(supplied);
      out.push(row);
      continue;
    }
    let key = newFieldKey();
    while (owned.has(key) || used.has(key)) key = newFieldKey();
    used.add(key);
    out.push({ ...row, key });
  }

  return parseTemplateFields(out);
}

/**
 * A field whose type changed across versions would change how the SAME stored
 * form renders a value. Refuse it: add a new field instead. `history` is the
 * field list of every prior version, so a key removed and re-added cannot come
 * back with a different type either.
 */
export function checkFieldTypeHistory(
  history: readonly (readonly TemplateField[])[],
  next: readonly TemplateField[],
): { key: string; previous: TemplateFieldType } | null {
  const known = new Map<string, TemplateFieldType>();
  for (const version of history) {
    for (const field of version) {
      if (!known.has(field.key)) known.set(field.key, field.type);
    }
  }
  for (const field of next) {
    const previous = known.get(field.key);
    if (previous && previous !== field.type) return { key: field.key, previous };
  }
  return null;
}

/**
 * The advisory credential screen (R-4). It is NOT a security control — the
 * architecture is. It catches the one pattern an operator realistically pastes:
 * a credential keyword followed by a separator and a concrete value.
 *
 * Explicit placeholders are allowed: `รหัสผ่าน : (ระบุ)`, `<ใส่รหัส>`, `...`.
 * Returns line numbers only, never the line text, so a finding cannot echo the
 * secret into an error response or a log.
 */
const CREDENTIAL_LINE =
  /(pass(word)?|รหัสผ่าน|pin|otp|code|redeem|serial|คูปอง)\s*[:=：-]\s*(\S.*)$/i;
const PLACEHOLDER_VALUE = /^(\(ระบุ\)|\(.*ระบุ.*\)|<[^>]*>|\.{3,}|…+)$/u;

export function credentialMaterialFindings(text: string): number[] {
  if (!text) return [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const findings: number[] = [];
  lines.forEach((line, index) => {
    const match = CREDENTIAL_LINE.exec(line.trim());
    if (!match) return;
    const right = (match[3] ?? '').trim();
    if (!right || PLACEHOLDER_VALUE.test(right)) return;
    findings.push(index + 1);
  });
  return findings;
}

/**
 * Validate one version's definition. `history` is every earlier version's field
 * list (empty on create).
 *
 * Strict body: a client that sends `values`, `scopeKey`, `templateId`, `name`,
 * `contentHash` or any other member is refused — those are server-owned.
 */
export function validateTemplateContent(
  raw: unknown,
  history: readonly (readonly TemplateField[])[] = [],
): TemplateResult<TemplateContent> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return fail('STRICT_BODY');
  }
  const body = raw as Record<string, unknown>;
  if (hasUnknownMember(body, ALLOWED_CONTENT_MEMBERS)) return fail('STRICT_BODY');

  const method = body['deliveryMethod'];
  if (!isDeliveryMethod(method)) return fail('INVALID_METHOD');

  const header = typeof body['header'] === 'string' ? body['header'] : '';
  if (header.length > MAX_TEMPLATE_HEADER_CHARS) {
    return fail('FIELD_TOO_LONG', { field: 'header' });
  }
  if (hasControlChars(header)) return fail('CONTROL_CHARS', { field: 'header' });
  if (/\{\{|\}\}/.test(header)) return fail('INTERPOLATION_NOT_ALLOWED', { field: 'header' });

  const instructions = typeof body['instructions'] === 'string' ? body['instructions'] : '';
  if (instructions.length > MAX_TEMPLATE_INSTRUCTIONS_CHARS) {
    return fail('FIELD_TOO_LONG', { field: 'instructions' });
  }
  if (hasControlChars(instructions)) return fail('CONTROL_CHARS', { field: 'instructions' });
  if (/\{\{|\}\}/.test(instructions)) {
    return fail('INTERPOLATION_NOT_ALLOWED', { field: 'instructions' });
  }

  const parsed = parseTemplateFields(body['fields']);
  if (!parsed.ok) return parsed;

  const fields = parsed.value;
  const keys = new Set(fields.map((f) => f.key));

  // Keys are server-generated, so a CREATE cannot name the destination of a
  // brand-new field. `destinationIndex` is that one convenience: the server
  // resolves the index to the key it just assigned. Exactly one form is legal.
  const destinationRaw = body['destinationKey'];
  const destinationIndex = body['destinationIndex'];
  if (destinationRaw !== undefined && destinationRaw !== null && destinationIndex !== undefined) {
    return fail('STRICT_BODY');
  }

  let destinationKey: string | null = null;
  if (destinationRaw !== undefined && destinationRaw !== null) {
    if (typeof destinationRaw !== 'string' || !keys.has(destinationRaw)) {
      return fail('DESTINATION_UNKNOWN');
    }
    destinationKey = destinationRaw;
  } else if (destinationIndex !== undefined) {
    if (
      typeof destinationIndex !== 'number' ||
      !Number.isInteger(destinationIndex) ||
      destinationIndex < 0 ||
      destinationIndex >= fields.length
    ) {
      return fail('DESTINATION_UNKNOWN');
    }
    destinationKey = fields[destinationIndex]!.key;
  }
  if (method !== 'text' && !destinationKey) return fail('DESTINATION_REQUIRED');

  const changed = checkFieldTypeHistory(history, fields);
  if (changed) return fail('FIELD_TYPE_CHANGED');

  const content: TemplateContent = { deliveryMethod: method, destinationKey, header, fields, instructions };

  const findings = [
    ...credentialMaterialFindings(header).map((line) => ({ field: 'header' as const, line })),
    ...credentialMaterialFindings(instructions).map((line) => ({
      field: 'instructions' as const,
      line,
    })),
    ...fields.flatMap((field, index) => [
      ...credentialMaterialFindings(field.label).map((line) => ({
        field: 'label' as const,
        index,
        line,
      })),
      ...(field.placeholder
        ? credentialMaterialFindings(field.placeholder).map((line) => ({
            field: 'placeholder' as const,
            index,
            line,
          }))
        : []),
    ]),
  ];
  if (findings.length > 0) {
    const first = findings[0]!;
    return fail('CREDENTIAL_MATERIAL', {
      field: first.field,
      ...('index' in first ? { index: first.index } : {}),
      line: first.line,
    });
  }

  if (byteLength(canonicalTemplateJson(content)) > MAX_TEMPLATE_CONTENT_BYTES) {
    return fail('TOO_LARGE');
  }

  return { ok: true, value: content };
}

/**
 * Deterministic JSON for hashing. Explicit member order (not object order) so a
 * re-serialised row hashes identically on any runtime.
 */
export function canonicalTemplateJson(content: TemplateContent): string {
  return JSON.stringify({
    deliveryMethod: content.deliveryMethod,
    destinationKey: content.destinationKey,
    header: content.header,
    fields: content.fields.map((field) => ({
      key: field.key,
      label: field.label,
      type: field.type,
      required: field.required,
      ...(field.placeholder !== undefined ? { placeholder: field.placeholder } : {}),
    })),
    instructions: content.instructions,
  });
}

/**
 * SHA-256 hex of the canonical definition. WebCrypto so the same helper works
 * in the Node runtime and in a browser bundle; route handlers await it.
 */
export async function contentHash(content: TemplateContent): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalTemplateJson(content));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Derived scope key. Never accepted from a client (STRICT_BODY on writes). */
export function templateScopeKey(productId: string, variantId: string | null): string {
  return variantId ? `variant:${variantId}` : `product:${productId}`;
}

/**
 * Collect the values for one render. Unknown keys and missing required fields
 * are refused, so a stale client cannot silently apply a newer schema.
 */
export function collectTemplateValues(
  content: TemplateContent,
  raw: unknown,
): TemplateResult<Record<string, string>> {
  if (raw === undefined || raw === null) raw = {};
  if (typeof raw !== 'object' || Array.isArray(raw)) return fail('VALUE_UNKNOWN');

  const supplied = raw as Record<string, unknown>;
  const known = new Set(content.fields.map((field) => field.key));
  for (const key of Object.keys(supplied)) {
    if (!known.has(key)) return fail('VALUE_UNKNOWN');
    if (typeof supplied[key] !== 'string') return fail('VALUE_UNKNOWN');
  }

  const values: Record<string, string> = {};
  for (const field of content.fields) {
    const value = typeof supplied[field.key] === 'string' ? (supplied[field.key] as string) : '';
    if (value.length > MAX_FIELD_VALUE_CHARS) return fail('VALUE_TOO_LONG');
    if (field.required && !value.trim()) return fail('VALUE_MISSING');
    values[field.key] = value;
  }
  return { ok: true, value: values };
}

/**
 * The one renderer. Byte-identical to the I03 structured composer for the same
 * header/fields/instructions (R-3); the caller validates the result with the
 * existing `validateDeliveryRecord()`.
 */
export function renderTemplateRecord(
  content: TemplateContent,
  values: Record<string, string>,
): string {
  return composeStructuredRecord({
    header: content.header,
    fields: content.fields.map((field) => ({
      label: field.label,
      value: values[field.key] ?? '',
    })),
    instructions: content.instructions,
  });
}

/** The destination value for the existing destination validator. */
export function templateDestinationValue(
  content: TemplateContent,
  values: Record<string, string>,
): string | undefined {
  if (!content.destinationKey) return undefined;
  return values[content.destinationKey];
}

/** Read a stored `fields` JSON column back into typed fields, or null. */
export function templateFieldsFromJson(raw: unknown): TemplateField[] | null {
  const parsed = parseTemplateFields(raw);
  return parsed.ok ? parsed.value : null;
}
