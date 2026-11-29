/**
 * Server-side payload limits for the inventory write surfaces (PIX-I03, D4).
 *
 * Before this, `POST /admin/stock/bulk` hashed and encrypted an arbitrarily
 * large paste inside a transaction: one request could pin a worker and a DB
 * connection for as long as the client felt like sending bytes. These caps are
 * enforced on the server (the dialog checks the same constants so its own
 * estimate agrees), and they are deliberately generous — 5 000 records is ten
 * times a normal supplier file.
 *
 * Limits are counted in BYTES for the raw payload (a Thai character is 3 bytes
 * in UTF-8, so a character count would let a Thai paste through at triple the
 * intended ceiling) and in characters/lines for a single record.
 */

/** Maximum records accepted in one bulk paste. */
export const MAX_BULK_RECORDS = 5_000;

/** Maximum UTF-8 bytes of the raw paste in one request (1 MiB). */
export const MAX_BULK_RAW_BYTES = 1_048_576;

/** Maximum characters in one delivery record. */
export const MAX_RECORD_CHARS = 4_000;

/** Maximum lines in one delivery record (a long-format block). */
export const MAX_RECORD_LINES = 100;

/** Maximum UTF-8 bytes for a single-record add (matches the code-edit cap). */
export const MAX_SINGLE_RECORD_BYTES = 8_000;

/** Maximum repeatable custom fields in a structured single record. */
export const MAX_RECORD_FIELDS = 20;

/** Maximum characters in a custom field's label / value. */
export const MAX_FIELD_LABEL_CHARS = 60;
export const MAX_FIELD_VALUE_CHARS = 500;

/**
 * UTF-8 byte length, the unit the caps are expressed in. TextEncoder rather than
 * `Buffer` because the same constants are checked in the browser dialog — a
 * Node-only import would break the client bundle.
 */
export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export type BulkPayloadError = 'PAYLOAD_TOO_LARGE' | 'TOO_MANY_RECORDS';

/**
 * Reject an oversized bulk request before anything is parsed, hashed or
 * written. `recordCount` is the parsed count, so it is checked after parsing
 * but still before the dedupe queries and the transaction.
 */
export function checkBulkPayload(
  raw: string,
  recordCount: number,
):
  | { ok: true }
  | { ok: false; error: BulkPayloadError; limit: number; actual: number } {
  const bytes = byteLength(raw);
  if (bytes > MAX_BULK_RAW_BYTES) {
    return { ok: false, error: 'PAYLOAD_TOO_LARGE', limit: MAX_BULK_RAW_BYTES, actual: bytes };
  }
  if (recordCount > MAX_BULK_RECORDS) {
    return { ok: false, error: 'TOO_MANY_RECORDS', limit: MAX_BULK_RECORDS, actual: recordCount };
  }
  return { ok: true };
}

export type RecordCapError = 'RECORD_EMPTY' | 'RECORD_TOO_LONG' | 'RECORD_TOO_MANY_LINES' | 'RECORD_CONTROL_CHARS';

/**
 * Per-record caps. Control characters are refused because a stored credential
 * with a stray NUL or ANSI escape is unreadable to the customer and can corrupt
 * a CSV/terminal that reads it back. `\n`, `\r` and `\t` are legitimate — the
 * long format is multi-line by design.
 */
export function checkRecordCaps(record: string): RecordCapError | null {
  if (record.trim() === '') return 'RECORD_EMPTY';
  if (record.length > MAX_RECORD_CHARS) return 'RECORD_TOO_LONG';
  if (record.split('\n').length > MAX_RECORD_LINES) return 'RECORD_TOO_MANY_LINES';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(record)) return 'RECORD_CONTROL_CHARS';
  return null;
}
