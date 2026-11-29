/**
 * Delivery templates — pure core acceptance (PIX-I05-A, AC-06/AC-07/AC-08).
 *
 * No database, no route: this file pins the contract that everything else
 * builds on. The three claims that matter most:
 *
 *  1. A template CANNOT be a credential store. `value`, `defaultValue`,
 *     `example`, `sample`, `secret`, a top-level `values` key and `{{…}}` are
 *     refused — not stripped.
 *  2. Rendering is BYTE-IDENTICAL to the accepted I03 structured composer, so
 *     the owner's ONED block normalises exactly the three ways R-3 records.
 *  3. Field keys are server-generated, stable and type-locked across history.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  MAX_COPY_TARGETS,
  MAX_TEMPLATE_CONTENT_BYTES,
  MAX_TEMPLATE_FIELDS,
  canonicalTemplateJson,
  checkFieldTypeHistory,
  collectTemplateValues,
  contentHash,
  credentialMaterialFindings,
  isTemplateFieldKey,
  newFieldKey,
  parseTemplateFields,
  renderTemplateRecord,
  templateFieldsFromJson,
  templateScopeKey,
  validateTemplateContent,
  type TemplateContent,
} from '../src/lib/deliveryTemplate';
import { composeStructuredRecord } from '../src/lib/deliveryRecord';
import { byteLength } from '../src/lib/inventoryCaps';

const ONED_HEADER = '✿シ 𝗢𝗡𝗘𝗗 𝟯𝟬 𝗱𝗮𝘆𝘀 [ไม่ชน]';
const ONED_INSTRUCTIONS =
  '✦ เข้าได้ 1 อุปกรณ์เท่านั้น\n✦ จอหารไม่ชน จอชนแจ้งยึด\n\nมีปัญหาแจ้งแอดมินได้เลย';

function onedContent(): TemplateContent {
  return {
    deliveryMethod: 'email',
    destinationKey: 'fld_7k2m9q4x1b8c',
    header: ONED_HEADER,
    fields: [
      { key: 'fld_7k2m9q4x1b8c', label: '𝗠𝗮𝗶𝗹', type: 'email', required: true },
      { key: 'fld_3v8n5r2t6wya', label: '𝗣𝗮𝘀𝘀', type: 'password', required: true },
      { key: 'fld_9c4j7h1s0pdx', label: '𝐄𝐱𝐩', type: 'text', required: true },
    ],
    instructions: ONED_INSTRUCTIONS,
  };
}

const ONED_VALUES = {
  fld_7k2m9q4x1b8c: 'demo.one@example.com',
  fld_3v8n5r2t6wya: 'Example-Pass-01',
  fld_9c4j7h1s0pdx: '4-9-26',
};

describe('field keys — server-generated, stable shape (AC-06)', () => {
  it('generates fld_ + 12 base-36 characters', () => {
    for (let i = 0; i < 200; i += 1) {
      const key = newFieldKey();
      expect(key).toMatch(/^fld_[a-z0-9]{12}$/);
      expect(isTemplateFieldKey(key)).toBe(true);
    }
  });

  it('does not collide across a realistic batch', () => {
    const keys = new Set(Array.from({ length: 1_000 }, () => newFieldKey()));
    expect(keys.size).toBe(1_000);
  });

  it('rejects a client-typed key of the wrong shape', () => {
    expect(isTemplateFieldKey('fld_short')).toBe(false);
    expect(isTemplateFieldKey('fld_ABCDEFGHIJKL')).toBe(false);
    expect(isTemplateFieldKey('key-1')).toBe(false);
  });
});

describe('strict body — a template is a format, not a credential store (AC-08)', () => {
  const base = () => ({
    deliveryMethod: 'email',
    destinationKey: 'fld_7k2m9q4x1b8c',
    header: 'หัวข้อ',
    fields: [
      { key: 'fld_7k2m9q4x1b8c', label: 'อีเมล', type: 'email', required: true },
      { key: 'fld_3v8n5r2t6wya', label: 'รหัสผ่าน', type: 'password', required: true },
    ],
    instructions: '',
  });

  it('accepts a plain definition', () => {
    const result = validateTemplateContent(base());
    expect(result.ok).toBe(true);
  });

  it('rejects a field carrying value/defaultValue/example/sample/secret', () => {
    for (const member of ['value', 'defaultValue', 'example', 'sample', 'secret']) {
      const body = base();
      (body.fields[0] as Record<string, unknown>)[member] = 'leaked';
      const result = validateTemplateContent(body);
      expect(result.ok, member).toBe(false);
      if (!result.ok) expect(result.error).toBe('STRICT_BODY');
    }
  });

  it('rejects a top-level values key instead of ignoring it', () => {
    const result = validateTemplateContent({ ...base(), values: { fld_7k2m9q4x1b8c: 'x@y.co' } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('STRICT_BODY');
  });

  it('rejects server-owned scope/identity members from a client', () => {
    for (const member of ['scopeKey', 'templateId', 'contentHash', 'version', 'name', 'isArchived']) {
      const result = validateTemplateContent({ ...base(), [member]: 'x' });
      expect(result.ok, member).toBe(false);
      if (!result.ok) expect(result.error).toBe('STRICT_BODY');
    }
  });

  it('rejects {{…}} interpolation in instructions and labels', () => {
    const withInstructions = validateTemplateContent({
      ...base(),
      instructions: 'mail {{mail}}',
    });
    expect(withInstructions.ok).toBe(false);
    if (!withInstructions.ok) expect(withInstructions.error).toBe('INTERPOLATION_NOT_ALLOWED');

    const body = base();
    body.fields[0]!.label = '{{mail}}';
    const withLabel = validateTemplateContent(body);
    expect(withLabel.ok).toBe(false);
    if (!withLabel.ok) expect(withLabel.error).toBe('INTERPOLATION_NOT_ALLOWED');
  });

  it('requires a known destination field for a non-text method', () => {
    const missing = validateTemplateContent({ ...base(), destinationKey: null });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toBe('DESTINATION_REQUIRED');

    const unknown = validateTemplateContent({ ...base(), destinationKey: 'fld_aaaaaaaaaaaa' });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error).toBe('DESTINATION_UNKNOWN');
  });

  it('allows free text with no destination and rejects a bad method', () => {
    expect(
      validateTemplateContent({
        deliveryMethod: 'text',
        fields: [],
        header: '',
        instructions: 'ข้อความ',
      }).ok,
    ).toBe(true);
    const bad = validateTemplateContent({ ...base(), deliveryMethod: 'carrier-pigeon' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toBe('INVALID_METHOD');
  });

  it('caps fields, labels and content size', () => {
    const tooMany = base();
    tooMany.fields = Array.from({ length: MAX_TEMPLATE_FIELDS + 1 }, (_, i) => ({
      key: newFieldKey(),
      label: `ช่อง ${i}`,
      type: 'text' as const,
      required: false,
    }));
    const many = validateTemplateContent(tooMany);
    expect(many.ok).toBe(false);
    if (!many.ok) expect(many.error).toBe('TOO_MANY_FIELDS');

    const longLabel = base();
    longLabel.fields[0]!.label = 'ก'.repeat(61);
    const labelResult = validateTemplateContent(longLabel);
    expect(labelResult.ok).toBe(false);
    if (!labelResult.ok) expect(labelResult.error).toBe('FIELD_TOO_LONG');

    const huge = base();
    huge.instructions = 'ก'.repeat(2_001);
    const hugeResult = validateTemplateContent(huge);
    expect(hugeResult.ok).toBe(false);
    if (!hugeResult.ok) expect(hugeResult.error).toBe('FIELD_TOO_LONG');
  });

  it('refuses control characters but allows newline and tab', () => {
    const tabs = validateTemplateContent({ ...base(), instructions: 'ก\tข\nค' });
    expect(tabs.ok).toBe(true);
    const nul = validateTemplateContent({ ...base(), instructions: 'ก\u0000ข' });
    expect(nul.ok).toBe(false);
  });
});

describe('credential screen — advisory, and honest about its misses (AC-08)', () => {
  it('flags a labelled secret value', () => {
    expect(credentialMaterialFindings('รหัสผ่าน : realpass')).toEqual([1]);
    expect(credentialMaterialFindings('pass: hunter2')).toEqual([1]);
    expect(credentialMaterialFindings('PIN=1234')).toEqual([1]);
  });

  it('allows an explicit placeholder', () => {
    expect(credentialMaterialFindings('รหัสผ่าน : (ระบุ)')).toEqual([]);
    expect(credentialMaterialFindings('pass : <ใส่รหัส>')).toEqual([]);
    expect(credentialMaterialFindings('code : ...')).toEqual([]);
  });

  it('reports the line number only, never the line text', () => {
    const result = validateTemplateContent({
      deliveryMethod: 'email',
      destinationKey: 'fld_7k2m9q4x1b8c',
      header: '',
      fields: [{ key: 'fld_7k2m9q4x1b8c', label: 'อีเมล', type: 'email', required: true }],
      instructions: 'บรรทัดแรก\npassword : leak-me',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('CREDENTIAL_MATERIAL');
      expect(result.location?.line).toBe(2);
      expect(JSON.stringify(result)).not.toContain('leak-me');
    }
  });

  it('documents a KNOWN MISS: an unlabelled secret is accepted', () => {
    // This is the limitation recorded in the review (§5.3), not a detector win:
    // an unlabelled value cannot be distinguished from ordinary copy.
    expect(credentialMaterialFindings('abc123XYZ')).toEqual([]);
    expect(validateTemplateContent({ ...onedContent(), instructions: 'abc123XYZ' }).ok).toBe(true);
  });
});

describe('type history — a field never changes type (AC-06)', () => {
  it('accepts a label edit and a new field', () => {
    const before = onedContent().fields;
    const next = before.map((f) =>
      f.key === 'fld_9c4j7h1s0pdx' ? { ...f, label: 'หมดอายุ' } : f,
    );
    expect(checkFieldTypeHistory([before], next)).toBeNull();
  });

  it('refuses a type change, including after remove-and-re-add', () => {
    const before = onedContent().fields;
    const changed = before.map((f) =>
      f.key === 'fld_3v8n5r2t6wya' ? { ...f, type: 'text' as const } : f,
    );
    expect(checkFieldTypeHistory([before], changed)).toEqual({
      key: 'fld_3v8n5r2t6wya',
      previous: 'password',
    });
    expect(checkFieldTypeHistory([before], [changed[1]!])).not.toBeNull();
  });

  it('is enforced by validateTemplateContent when history is supplied', () => {
    const history = [onedContent().fields];
    const result = validateTemplateContent(
      {
        ...onedContent(),
        fields: onedContent().fields.map((f) =>
          f.key === 'fld_3v8n5r2t6wya' ? { ...f, type: 'text' } : f,
        ),
      },
      history,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('FIELD_TYPE_CHANGED');
  });
});

describe('values and rendering — the ONED golden record (AC-07)', () => {
  it('renders exactly the composer’s bytes: 186 chars / 378 bytes / 8 lines', () => {
    const record = renderTemplateRecord(onedContent(), ONED_VALUES);

    expect(record).toBe(
      [
        '✿シ 𝗢𝗡𝗘𝗗 𝟯𝟬 𝗱𝗮𝘆𝘀 [ไม่ชน]',
        '𝗠𝗮𝗶𝗹 : demo.one@example.com',
        '𝗣𝗮𝘀𝘀 : Example-Pass-01',
        '𝐄𝐱𝐩 : 4-9-26',
        '✦ เข้าได้ 1 อุปกรณ์เท่านั้น',
        '✦ จอหารไม่ชน จอชนแจ้งยึด',
        '',
        'มีปัญหาแจ้งแอดมินได้เลย',
      ].join('\n'),
    );

    expect(record.length).toBe(186);
    expect(byteLength(record)).toBe(378);
    expect(record.split('\n').length).toBe(8);
    expect(record.endsWith('\n')).toBe(false);
  });

  it('normalises exactly the three supplier layout deltas (R-3)', () => {
    const record = renderTemplateRecord(onedContent(), ONED_VALUES);
    // The pasted block has a blank line after the header, a 4-space indent on
    // 𝐄𝐱𝐩, and a blank line before the ✦ block. The template has none of them.
    expect(record).not.toContain('ไม่ชน]\n\n𝗠𝗮𝗶𝗹');
    expect(record).not.toContain('    𝐄𝐱𝐩');
    expect(record).toContain('𝐄𝐱𝐩 : 4-9-26\n✦');
    // …while the blank line INSIDE the instructions survives.
    expect(record).toContain('จอชนแจ้งยึด\n\nมีปัญหา');
  });

  it('is byte-identical to composeStructuredRecord for every generated template', () => {
    for (let i = 0; i < 40; i += 1) {
      const fields = Array.from({ length: 1 + (i % 5) }, () => ({
        key: newFieldKey(),
        label: `ช่อง ${i}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'text' as const,
        required: false,
      }));
      const content: TemplateContent = {
        deliveryMethod: 'text',
        destinationKey: null,
        header: i % 3 === 0 ? `หัวข้อ ${i}` : '',
        fields,
        instructions: i % 2 === 0 ? `หมายเหตุ ${i}\n\nบรรทัดสอง` : '',
      };
      const values = Object.fromEntries(fields.map((f, n) => [f.key, `ค่า ${i}-${n}`]));
      const expected = composeStructuredRecord({
        header: content.header,
        fields: content.fields.map((f) => ({ label: f.label, value: values[f.key]! })),
        instructions: content.instructions,
      });
      expect(renderTemplateRecord(content, values)).toBe(expected);
    }
  });

  it('accepts stable keys and refuses unknown or missing values', () => {
    const content = onedContent();
    expect(collectTemplateValues(content, ONED_VALUES).ok).toBe(true);

    const unknown = collectTemplateValues(content, { ...ONED_VALUES, fld_zzzzzzzzzzzz: 'x' });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error).toBe('VALUE_UNKNOWN');

    const missing = collectTemplateValues(content, { ...ONED_VALUES, fld_3v8n5r2t6wya: '  ' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toBe('VALUE_MISSING');

    const tooLong = collectTemplateValues(content, {
      ...ONED_VALUES,
      fld_9c4j7h1s0pdx: 'x'.repeat(501),
    });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error).toBe('VALUE_TOO_LONG');
  });
});

describe('hashing and persistence helpers', () => {
  it('hashes canonically and deterministically', async () => {
    const a = await contentHash(onedContent());
    const b = await contentHash(onedContent());
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);

    const renamed = onedContent();
    renamed.fields[0]!.label = 'อีเมล';
    expect(await contentHash(renamed)).not.toBe(a);
  });

  it('canonical form is stable and bounded', () => {
    const json = canonicalTemplateJson(onedContent());
    expect(byteLength(json)).toBeLessThan(MAX_TEMPLATE_CONTENT_BYTES);
    expect(JSON.parse(json)).toMatchObject({ deliveryMethod: 'email', destinationKey: 'fld_7k2m9q4x1b8c' });
  });

  it('derives the scope key server-side', () => {
    expect(templateScopeKey('prod_1', null)).toBe('product:prod_1');
    expect(templateScopeKey('prod_1', 'var_1')).toBe('variant:var_1');
  });

  it('round-trips a stored fields column and rejects a corrupt one', () => {
    expect(templateFieldsFromJson(onedContent().fields)).toEqual(onedContent().fields);
    expect(templateFieldsFromJson([{ key: 'bad', label: 'x', type: 'text', required: true }])).toBeNull();
    expect(templateFieldsFromJson('nope')).toBeNull();
  });

  it('keeps a bounded copy limit', () => {
    expect(MAX_COPY_TARGETS).toBe(20);
  });
});

describe('migration — additive only, no backfill (AC-01/AC-02)', () => {
  const dir = path.join(__dirname, '..', 'prisma', 'migrations', '20261129120000_delivery_templates');
  const migration = readFileSync(path.join(dir, 'migration.sql'), 'utf8');
  const rollback = readFileSync(path.join(dir, 'rollback.sql'), 'utf8');
  const statements = migration
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);

  it('contains DDL only — never a data statement', () => {
    for (const statement of statements) {
      expect(statement.toUpperCase()).toMatch(/^(CREATE|ALTER) /);
    }
    // "ON DELETE SET NULL" and "ON UPDATE RESTRICT" are DDL clauses, so the
    // check is on statement LEADS, not on any occurrence of the word.
    expect(
      statements.filter((statement) => /^(UPDATE|INSERT|DELETE|REPLACE)\b/i.test(statement)),
    ).toEqual([]);
    expect(migration).not.toMatch(/\bINSERT\s+INTO\b/i);
  });

  it('every CREATE INDEX names its table', () => {
    // REHEARSAL CAUGHT THIS: `CREATE INDEX x(col)` parses as valid-looking DDL
    // but MySQL/MariaDB reject it at query 4 (1064) — the `ON <table>` clause
    // was missing, so `migrate deploy` failed on a fresh database. Static
    // review cannot see that; keep the shape asserted.
    for (const statement of statements.filter((s) => /^CREATE INDEX/i.test(s))) {
      expect(statement).toMatch(/^CREATE INDEX `[^`]+` ON `[^`]+`\(/);
    }
    expect(migration).toContain(
      'CREATE INDEX `CodeUploadBatch_deliveryTemplateVersionId_idx` ON `CodeUploadBatch`(`deliveryTemplateVersionId`);',
    );
  });

  it('creates the two tables and adds a NULLABLE provenance column', () => {
    expect(migration).toContain('CREATE TABLE `DeliveryTemplate`');
    expect(migration).toContain('CREATE TABLE `DeliveryTemplateVersion`');
    expect(migration).toMatch(/ADD COLUMN `deliveryTemplateVersionId` VARCHAR\(191\) NULL/);
    expect(migration).toContain(
      'FOREIGN KEY (`deliveryTemplateVersionId`) REFERENCES `DeliveryTemplateVersion`(`id`) ON DELETE SET NULL',
    );
    expect(migration).toContain('UNIQUE INDEX `DeliveryTemplate_scopeKey_name_key`');
    expect(migration).toContain('UNIQUE INDEX `DeliveryTemplateVersion_templateId_version_key`');
  });

  it('documents a reverse script that drops the column before the tables', () => {
    const columnAt = rollback.indexOf('DROP COLUMN `deliveryTemplateVersionId`');
    const versionTableAt = rollback.indexOf('DROP TABLE `DeliveryTemplateVersion`');
    const templateTableAt = rollback.indexOf('DROP TABLE `DeliveryTemplate`');
    expect(columnAt).toBeGreaterThan(-1);
    expect(columnAt).toBeLessThan(versionTableAt);
    expect(versionTableAt).toBeLessThan(templateTableAt);
    // Prisma has no down migrations: the ledger row must be removed too.
    expect(rollback).toContain("DELETE FROM `_prisma_migrations`");
    // The reverse never touches inventory or order tables.
    expect(rollback).not.toMatch(/`GiftCode`|`StockMove`|`OrderItem`/);
  });
});
