/**
 * Delivery-record composition and validation (PIX-I03).
 *
 * Structured entry is a COMPOSER, not a second storage shape: it joins the
 * operator's fields into exactly the text the raw path would have pasted, and
 * the existing serializer encrypts that. These tests pin the parts that make
 * that claim true — deterministic joining, no trimming away the customer-facing
 * formatting, one validator shared by preview and apply — plus the caps and the
 * package-prefix rule the single-record surface enforces.
 */
import { describe, expect, it } from 'vitest';

import {
  composeStructuredRecord,
  findPackagePrefixConflict,
  isValidDestination,
  recordErrorMessage,
  validateDeliveryRecord,
} from '../src/lib/deliveryRecord';
import {
  MAX_RECORD_CHARS,
  MAX_RECORD_LINES,
  byteLength,
  checkRecordCaps,
} from '../src/lib/inventoryCaps';

describe('composeStructuredRecord — one text record, byte for byte', () => {
  it('joins header, `label : value` lines and notes exactly as a paste would', () => {
    const composed = composeStructuredRecord({
      header: '🔴 ➤ HBO MAX 4K  7 days 💜',
      fields: [
        { label: 'Mail', value: 'example@email.com' },
        { label: 'pass', value: 'demo-pass-123' },
      ],
      instructions: 'เข้าได้ 1 อุปกรณ์เท่านั้น',
    });
    expect(composed).toBe(
      '🔴 ➤ HBO MAX 4K  7 days 💜\nMail : example@email.com\npass : demo-pass-123\nเข้าได้ 1 อุปกรณ์เท่านั้น',
    );
  });

  it('preserves the caller’s inner spacing and multi-line values', () => {
    expect(
      composeStructuredRecord({
        fields: [{ label: 'รายละเอียด', value: 'บรรทัด 1\n    บรรทัด 2' }],
      }),
    ).toBe('รายละเอียด : บรรทัด 1\n    บรรทัด 2');
  });

  it('skips empty labels/values instead of writing a dangling separator', () => {
    expect(
      composeStructuredRecord({
        fields: [
          { label: 'Mail', value: 'a@b.co' },
          { label: '', value: 'ignored' },
          { label: 'pass', value: '   ' },
        ],
      }),
    ).toBe('Mail : a@b.co');
  });

  it('is deterministic — the same input always produces the same bytes', () => {
    const input = { fields: [{ label: 'โค้ด', value: 'ABC-123' }] };
    expect(composeStructuredRecord(input)).toBe(composeStructuredRecord(input));
  });

  it('CRLF in a value is normalised to LF, not carried into the record', () => {
    expect(
      composeStructuredRecord({ fields: [{ label: 'note', value: 'a\r\nb' }] }),
    ).toBe('note : a\nb');
  });
});

describe('destination rules by delivery method', () => {
  it('email needs a real-looking address', () => {
    expect(isValidDestination('email', 'someone@example.com')).toBe(true);
    expect(isValidDestination('email', 'not-an-email')).toBe(false);
    expect(isValidDestination('email', 'a@b')).toBe(false);
  });

  it('url requires http(s)', () => {
    expect(isValidDestination('url', 'https://example.com/redeem?x=1')).toBe(true);
    expect(isValidDestination('url', 'example.com')).toBe(false);
  });

  it('username and code refuse whitespace; free text accepts anything non-empty', () => {
    expect(isValidDestination('username', 'user_01')).toBe(true);
    expect(isValidDestination('username', 'user 01')).toBe(false);
    expect(isValidDestination('code', 'ABC-123')).toBe(true);
    expect(isValidDestination('code', 'ABC 123')).toBe(false);
    expect(isValidDestination('text', 'anything at all')).toBe(true);
    expect(isValidDestination('text', '   ')).toBe(false);
  });
});

describe('findPackagePrefixConflict — no doubled package heading', () => {
  it('flags a record whose first line starts with the chosen package label', () => {
    expect(findPackagePrefixConflict('30 วัน: mail: a@b.co', ['30 วัน'])).toBe('30 วัน');
    expect(findPackagePrefixConflict('30 วัน – mail: a@b.co', ['30 วัน'])).toBe('30 วัน');
  });

  it('matches case-insensitively', () => {
    expect(findPackagePrefixConflict('NETFLIX 30: x', ['Netflix 30'])).toBe('Netflix 30');
  });

  it('does not flag a label that merely shares a word prefix', () => {
    expect(findPackagePrefixConflict('Netflix30days: x', ['Netflix 30'])).toBeNull();
  });

  it('ignores blank leading lines and returns null when nothing matches', () => {
    expect(findPackagePrefixConflict('\n\n  \nother: x', ['30 วัน'])).toBeNull();
  });
});

describe('validateDeliveryRecord — preview and apply share one verdict', () => {
  it('accepts a well-formed structured record', () => {
    expect(
      validateDeliveryRecord({
        record: 'Mail : a@b.co\npass : x',
        method: 'email',
        destination: 'a@b.co',
        packageLabels: ['30 วัน'],
      }),
    ).toEqual({ ok: true });
  });

  it('rejects an invalid destination with a reason code and Thai copy', () => {
    const result = validateDeliveryRecord({
      record: 'Mail : nope',
      method: 'email',
      destination: 'nope',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('DESTINATION_INVALID');
    expect(result.message).not.toContain('DESTINATION_INVALID');
  });

  it('rejects a package-prefix conflict', () => {
    const result = validateDeliveryRecord({
      record: '30 วัน: user:pass',
      packageLabels: ['30 วัน'],
    });
    expect(result).toMatchObject({ ok: false, error: 'PACKAGE_PREFIX_CONFLICT' });
  });

  it('rejects an empty record and one over the character cap', () => {
    expect(validateDeliveryRecord({ record: '   ' }).error).toBe('RECORD_EMPTY');
    expect(
      validateDeliveryRecord({ record: 'x'.repeat(MAX_RECORD_CHARS + 1) }).error,
    ).toBe('RECORD_TOO_LONG');
  });
});

describe('record caps', () => {
  it('counts UTF-8 bytes, so a Thai paste cannot slip past a character ceiling', () => {
    expect(byteLength('ก')).toBe(3);
    expect(byteLength('abc')).toBe(3);
  });

  it('limits lines and refuses control characters but allows newline/tab', () => {
    expect(checkRecordCaps('a\nb\tc')).toBeNull();
    expect(checkRecordCaps(Array.from({ length: MAX_RECORD_LINES + 1 }, () => 'x').join('\n'))).toBe(
      'RECORD_TOO_MANY_LINES',
    );
    expect(checkRecordCaps('a\u0000b')).toBe('RECORD_CONTROL_CHARS');
    expect(checkRecordCaps('')).toBe('RECORD_EMPTY');
  });
});

describe('recordErrorMessage — never a raw code on screen', () => {
  it('maps a known reason to Thai', () => {
    expect(recordErrorMessage('PACKAGE_PREFIX_CONFLICT', 'fallback')).toContain('แพ็กเกจ');
  });

  it('falls back instead of leaking an unknown code', () => {
    expect(recordErrorMessage('SOMETHING_NEW', 'ลองใหม่')).toBe('ลองใหม่');
  });
});
