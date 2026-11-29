/**
 * Delivery-record composition and validation (PIX-I03).
 *
 * A stored account is a single opaque string: the long paste format keeps a
 * whole template (mail line, password line, expiry, terms) as ONE ciphertext.
 * That is the compatibility surface PIX-I03 must not change, so "structured
 * entry" is a COMPOSER only — it joins the operator's fields into exactly the
 * same text the raw path would have pasted, and the existing serializer
 * encrypts it. There is no schema, no enum and no second writer, which is why
 * historical delivery does not depend on a template table.
 *
 * Validation lives here rather than in the route for one reason: the preview
 * and the apply must give the same verdict. A record the preview accepts and
 * the apply rejects is the defect class that makes staff distrust the screen.
 */

import {
  MAX_FIELD_LABEL_CHARS,
  MAX_FIELD_VALUE_CHARS,
  MAX_RECORD_CHARS,
  MAX_RECORD_FIELDS,
  checkRecordCaps,
  type RecordCapError,
} from './inventoryCaps';

export type DeliveryMethod = 'email' | 'username' | 'url' | 'code' | 'text';

export interface DeliveryMethodOption {
  value: DeliveryMethod;
  label: string;
  /** Default field labels offered by the structured composer. */
  fields: string[];
  /** Whether the first field is validated as that method's destination. */
  destination: boolean;
}

export const DELIVERY_METHODS: readonly DeliveryMethodOption[] = [
  { value: 'email', label: 'อีเมล + รหัสผ่าน', fields: ['อีเมล', 'รหัสผ่าน'], destination: true },
  { value: 'username', label: 'ชื่อผู้ใช้ + รหัสผ่าน', fields: ['ชื่อผู้ใช้', 'รหัสผ่าน'], destination: true },
  { value: 'url', label: 'ลิงก์ / การ์ดเชิญ', fields: ['ลิงก์'], destination: true },
  { value: 'code', label: 'โค้ด / PIN', fields: ['โค้ด'], destination: true },
  { value: 'text', label: 'ข้อความอิสระ', fields: [], destination: false },
];

export function isDeliveryMethod(value: unknown): value is DeliveryMethod {
  return DELIVERY_METHODS.some((m) => m.value === value);
}

export function deliveryMethodOption(method: DeliveryMethod): DeliveryMethodOption {
  return DELIVERY_METHODS.find((m) => m.value === method) ?? DELIVERY_METHODS[4]!;
}

export interface StructuredField {
  label: string;
  value: string;
}

export interface StructuredInput {
  /** Optional first line (the product/plan heading the supplier uses). */
  header?: string;
  fields: StructuredField[];
  /** Optional trailing block (terms, expiry, how to use). */
  instructions?: string;
}

/**
 * Join a structured entry into the one text record that gets encrypted.
 *
 * Deterministic and lossless: `label : value` per line, header first, options
 * last, single `\n` separators, and the caller's own spacing inside each value
 * preserved. Pasting the same lines by hand therefore produces the exact same
 * bytes, which is the acceptance criterion for structured entry.
 */
export function composeStructuredRecord(input: StructuredInput): string {
  const lines: string[] = [];
  const header = (input.header ?? '').trim();
  if (header) lines.push(header);
  for (const field of input.fields) {
    const label = field.label.trim();
    const value = field.value.replace(/\r\n/g, '\n').trim();
    if (!label || !value) continue;
    lines.push(`${label} : ${value}`);
  }
  const instructions = (input.instructions ?? '').replace(/\r\n/g, '\n').trim();
  if (instructions) lines.push(instructions);
  return lines.join('\n');
}

export type RecordValidationError =
  | RecordCapError
  | 'DESTINATION_INVALID'
  | 'TOO_MANY_FIELDS'
  | 'FIELD_TOO_LONG'
  | 'PACKAGE_PREFIX_CONFLICT';

export interface RecordValidation {
  ok: boolean;
  error?: RecordValidationError;
  /** Human-readable Thai copy; never contains the record itself. */
  message?: string;
}

const MESSAGES: Record<RecordValidationError, string> = {
  RECORD_EMPTY: 'ยังไม่มีข้อความส่งมอบ',
  RECORD_TOO_LONG: `ข้อความยาวเกิน ${MAX_RECORD_CHARS} ตัวอักษร`,
  RECORD_TOO_MANY_LINES: 'ข้อความมีบรรทัดเกินกำหนด — แยกเป็นหลายรายการ',
  RECORD_CONTROL_CHARS: 'ข้อความมีอักขระควบคุมที่ใช้ไม่ได้',
  DESTINATION_INVALID: 'ปลายทางไม่ตรงกับช่องทางส่งมอบที่เลือก',
  TOO_MANY_FIELDS: `เพิ่มช่องข้อมูลได้ไม่เกิน ${MAX_RECORD_FIELDS} ช่อง`,
  FIELD_TOO_LONG: 'ชื่อหรือค่าของช่องข้อมูลยาวเกินกำหนด',
  PACKAGE_PREFIX_CONFLICT: 'ข้อความขึ้นต้นด้วยชื่อแพ็กเกจนี้อยู่แล้ว — ระบบจะแสดงชื่อแพ็กเกจให้ลูกค้าเอง',
};

/** Destination syntax by delivery method. Length-only for free text. */
export function isValidDestination(method: DeliveryMethod, value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  switch (method) {
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
    case 'url':
      return /^https?:\/\/\S+$/i.test(v);
    case 'code':
      return !/\s/.test(v);
    case 'username':
      return !/\s/.test(v);
    case 'text':
      return true;
  }
}

/**
 * A record that already opens with the chosen package label would show that
 * package twice (order line + message heading). Reject it instead of silently
 * duplicating or silently stripping text the operator can see.
 */
export function findPackagePrefixConflict(record: string, labels: readonly string[]): string | null {
  const firstLine = record
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l !== '');
  if (!firstLine) return null;
  const head = firstLine.toLowerCase();
  for (const rawLabel of labels) {
    const label = rawLabel.trim().toLowerCase();
    if (!label) continue;
    if (!head.startsWith(label)) continue;
    const rest = head.slice(label.length, label.length + 1);
    // Only a separator makes it a heading; "Netflix 30" must not block a record
    // that merely begins with the same word ("Netflix30days").
    if (rest === '' || /[\s:：\-–—|]/.test(rest)) return rawLabel;
  }
  return null;
}

export interface ValidateRecordInput {
  record: string;
  method?: DeliveryMethod;
  /** The destination value, when the entry used the structured composer. */
  destination?: string;
  /** Package labels of the chosen product, for the prefix check. */
  packageLabels?: readonly string[];
}

/**
 * One validator for preview and apply. Returns a reason code, never the record.
 */
export function validateDeliveryRecord(input: ValidateRecordInput): RecordValidation {
  const capError = checkRecordCaps(input.record);
  if (capError) return { ok: false, error: capError, message: MESSAGES[capError] };

  if (input.method && input.method !== 'text' && input.destination !== undefined) {
    if (!isValidDestination(input.method, input.destination)) {
      return { ok: false, error: 'DESTINATION_INVALID', message: MESSAGES.DESTINATION_INVALID };
    }
  }

  if (input.packageLabels && input.packageLabels.length > 0) {
    const conflict = findPackagePrefixConflict(input.record, input.packageLabels);
    if (conflict) {
      return {
        ok: false,
        error: 'PACKAGE_PREFIX_CONFLICT',
        message: `${MESSAGES.PACKAGE_PREFIX_CONFLICT}: “${conflict}”`,
      };
    }
  }

  return { ok: true };
}

/** Field-list caps for the structured composer (label + value lengths). */
export function checkStructuredFields(fields: readonly StructuredField[]): RecordValidation {
  if (fields.length > MAX_RECORD_FIELDS) {
    return { ok: false, error: 'TOO_MANY_FIELDS', message: MESSAGES.TOO_MANY_FIELDS };
  }
  for (const field of fields) {
    if (field.label.length > MAX_FIELD_LABEL_CHARS || field.value.length > MAX_FIELD_VALUE_CHARS) {
      return { ok: false, error: 'FIELD_TOO_LONG', message: MESSAGES.FIELD_TOO_LONG };
    }
  }
  return { ok: true };
}

/** Thai copy for a reason code (routes return the code; the UI shows this). */
export function recordErrorMessage(error: string | undefined, fallback: string): string {
  if (error && error in MESSAGES) return MESSAGES[error as RecordValidationError];
  return fallback;
}
