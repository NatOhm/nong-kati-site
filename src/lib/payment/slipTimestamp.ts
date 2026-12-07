/**
 * Slip timestamp sanity — a stale or impossible transfer time must never be
 * treated as a fresh, auto-confirmable payment.
 *
 * The provider payload shape is not contractual (`data.dateTime` for Slip2Go,
 * `transTimestamp` on some plans), so this is deliberately tolerant: an
 * ABSENT or unparseable timestamp is not a verdict — the duplicate guard and
 * receiver policy still decide. Only a timestamp we could actually read and
 * that is clearly impossible (too far in the future) or older than the
 * top-up/settlement window is refused, and refusal always parks the slip for
 * a human instead of crediting.
 */

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Bank clocks drift; anything beyond this is not "just now". */
const MAX_FUTURE_MS = 15 * 60 * 1000;

export type SlipTimeProblem = 'SLIP_STALE' | 'SLIP_TIME_FUTURE';

function fromUnix(value: number): Date | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  // Provider APIs normally send seconds; a millisecond value is ~1000x larger.
  const ms = value > 10_000_000_000 ? value : value * 1000;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Parse the common provider spellings; null when no usable time was sent. */
export function parseSlipTime(value: unknown): Date | null {
  if (typeof value === 'number') return fromUnix(value);
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text === '') return null;

  // Thai bank / provider style: DD/MM/YYYY HH:mm[:ss]. Checked BEFORE a
  // generic Date parse because V8 reads `07/12/2026` as July 12 (US order),
  // which would silently swap the day and month.
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (dmy) {
    const [, dd, mm, yyyy, hh, mi, ss] = dmy;
    const d = new Date(
      `${yyyy}-${mm!.padStart(2, '0')}-${dd!.padStart(2, '0')}T${hh!.padStart(2, '0')}:${mi}:${ss ?? '00'}+07:00`,
    );
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // ISO 8601 (with or without a zone). Without a zone we assume Bangkok:
  // every slip this shop receives is a Thai transfer, and the provider prints
  // local time.
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return null;
  const iso = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(text)
    ? `${text.replace(' ', 'T')}+07:00`
    : text;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Pull the first parseable timestamp out of a provider payload. */
export function slipTimeFromPayload(raw: unknown): Date | null {
  if (raw === null || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const data = (root['data'] ?? {}) as Record<string, unknown>;
  const candidates: unknown[] = [
    data['dateTime'],
    data['transTimestamp'],
    data['transferAt'],
    root['dateTime'],
    root['transTimestamp'],
    root['transferAt'],
    root['paidAt'],
  ];
  for (const candidate of candidates) {
    const parsed = parseSlipTime(candidate);
    if (parsed) return parsed;
  }
  return null;
}

/**
 * `null` = no usable timestamp (proceed; other guards decide) or a sane one.
 * A verdict means the slip must be parked for manual review, never credited.
 */
export function slipTimeProblem(raw: unknown, now: Date = new Date()): SlipTimeProblem | null {
  const at = slipTimeFromPayload(raw);
  if (!at) return null;
  if (at.getTime() - now.getTime() > MAX_FUTURE_MS) return 'SLIP_TIME_FUTURE';
  if (now.getTime() - at.getTime() > MAX_AGE_MS) return 'SLIP_STALE';
  return null;
}
