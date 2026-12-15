/**
 * Validation and comparison for staff-maintained search aliases
 * (ProductAlias). Kept pure so the API and tests share one rule set.
 */

export const MAX_SEARCH_ALIAS_LENGTH = 191;

const ALLOWED_ALIAS = /^[\p{L}\p{N}\p{M}\s+._&'-]+$/u;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export type AliasInputResult =
  | { ok: true; alias: string }
  | { ok: false; error: 'ALIAS_REQUIRED' | 'ALIAS_TOO_LONG' | 'INVALID_ALIAS' };

/** Trim and collapse internal whitespace; keep Thai/Latin text intact. */
export function normalizeAliasInput(raw: unknown): AliasInputResult {
  if (typeof raw !== 'string') return { ok: false, error: 'ALIAS_REQUIRED' };
  const alias = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (alias === '') return { ok: false, error: 'ALIAS_REQUIRED' };
  if (alias.length > MAX_SEARCH_ALIAS_LENGTH) return { ok: false, error: 'ALIAS_TOO_LONG' };
  if (CONTROL_CHARS.test(alias) || !ALLOWED_ALIAS.test(alias)) {
    return { ok: false, error: 'INVALID_ALIAS' };
  }
  return { ok: true, alias };
}

/** ProductAlias uniqueness is per product; compare case-insensitively. */
export function aliasesMatch(a: string, b: string): boolean {
  return a.normalize('NFC').trim().toLocaleLowerCase('th') ===
    b.normalize('NFC').trim().toLocaleLowerCase('th');
}
