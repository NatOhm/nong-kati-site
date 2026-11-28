/**
 * Adaptive Product Frame System — settings, scheduling and resolution.
 *
 * One module owns every rule P4 depends on, so the admin API, the admin editor
 * and the storefront cannot drift:
 *
 *   parseProductFrameSettings   stored JSON → settings (never throws, fail-closed)
 *   normalizeProductFrameSettings  PUT body → settings, with validation errors
 *   activeCampaignPreset        settings + `now` → the preset a storefront shows
 *   resolveProductFrame         settings + product id + `now` → framed or not
 *
 * Storage: one SiteSetting row, key `productFrames`. `Product` has no metadata
 * column and adding one is a schema migration the brief reserves for separate
 * owner authorization, so product-level overrides live inside that row's JSON,
 * keyed by product id. Absent row === feature off, which is also the default:
 * deploying this code changes nothing until an administrator enables it.
 *
 * Time: administrators think in Asia/Bangkok wall-clock dates; storage and
 * comparison are UTC instants. Thailand has no DST, so the offset is a
 * constant +07:00. Campaign windows are HALF-OPEN — `startAt <= now < endAt` —
 * and the editor's end DATE is inclusive, normalized to the next Bangkok
 * midnight. Every schedule is [start, end); an empty or reversed window is
 * rejected, and two windows may not overlap (no priority model exists, so an
 * overlap would be ambiguous — refusing it is the honest answer).
 */

import {
  PRODUCT_FRAME_PRESETS,
  PRODUCT_FRAME_PRESET_IDS,
  PRODUCT_FRAME_TOTAL_BYTES,
  PRODUCT_FRAME_WIDTHS,
  type ProductFramePresetId,
  type ProductFrameSource,
  type ProductFrameTheme,
} from './productFrameAssets';

export type { ProductFramePresetId, ProductFrameTheme, ProductFrameSource };
export {
  PRODUCT_FRAME_PRESETS,
  PRODUCT_FRAME_PRESET_IDS,
  PRODUCT_FRAME_TOTAL_BYTES,
  PRODUCT_FRAME_WIDTHS,
};

/** Bangkok is UTC+7 with no daylight saving — a constant, not a tz database. */
export const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Upper bound on stored schedules; four festivals a year is the real usage. */
export const MAX_PRODUCT_FRAME_SCHEDULES = 8;
/** Upper bound on stored product overrides — a guard against a runaway payload. */
export const MAX_PRODUCT_FRAME_OVERRIDES = 500;

export interface ProductFrameSchedule {
  /** Stable local id so the editor can address a row. */
  id: string;
  presetId: ProductFramePresetId;
  /** Inclusive instant, ISO-8601 UTC. */
  startAt: string;
  /** Exclusive instant, ISO-8601 UTC. */
  endAt: string;
}

export type ProductFrameOverrideMode = 'inherit' | 'off' | 'preset';

export interface ProductFrameOverride {
  mode: ProductFrameOverrideMode;
  /** Only meaningful when `mode === 'preset'`. */
  presetId: ProductFramePresetId | null;
  /**
   * Explicit image eligibility. `true` means an administrator has asserted
   * that this product's image is a logo that may carry a frame; the resolver
   * never infers it from the name, filename, dimensions or colours.
   */
  logo: boolean;
}

export type ProductFrameActivation = 'default' | 'manual' | 'scheduled';

export interface ProductFrameSettings {
  /** Master kill switch. Off by default; off wins over every product override. */
  enabled: boolean;
  /** Used when no campaign is active, and as the safe fallback. */
  defaultPresetId: ProductFramePresetId;
  activation: ProductFrameActivation;
  /** Used when `activation === 'manual'`; null means "use the default". */
  manualPresetId: ProductFramePresetId | null;
  schedules: ProductFrameSchedule[];
  overrides: Record<string, ProductFrameOverride>;
}

export const DEFAULT_PRODUCT_FRAME_SETTINGS: ProductFrameSettings = {
  enabled: false,
  defaultPresetId: 'product-frame-pf-01',
  activation: 'default',
  manualPresetId: null,
  schedules: [],
  overrides: {},
};

export function isProductFramePresetId(value: unknown): value is ProductFramePresetId {
  return typeof value === 'string' && PRODUCT_FRAME_PRESET_IDS.includes(value as ProductFramePresetId);
}

/** `srcset` for one preset/theme — always the same five widths, one request per render. */
export function frameSrcSet(presetId: ProductFramePresetId, theme: ProductFrameTheme): string {
  return PRODUCT_FRAME_PRESETS[presetId].themes[theme]
    .map((source) => `${source.path} ${source.width}w`)
    .join(', ');
}

/**
 * The `<img src>` fallback. 256 px: large enough that a browser without
 * `srcset` support (or a slot measured wider than expected) still gets a sharp
 * overlay, small enough that it never becomes the accidental default for a
 * 128 px card — supporting browsers pick from `srcset`/`sizes` first.
 */
export function frameFallbackSource(
  presetId: ProductFramePresetId,
  theme: ProductFrameTheme,
): ProductFrameSource {
  const sources = PRODUCT_FRAME_PRESETS[presetId].themes[theme];
  return sources.find((source) => source.width === 256) ?? sources[sources.length - 1]!;
}

/** Intrinsic square size of the largest approved derivative. */
export const PRODUCT_FRAME_INTRINSIC_SIZE = 512;

/**
 * Theme-aware backing plate behind a framed logo.
 *
 * Literal Tailwind classes (not built at runtime) so the JIT scanner sees them,
 * and every one is a `light … dark:` pair, so the plate follows the theme in CSS
 * and cannot flash the wrong colour during hydration.
 *
 * The four dark values are PRESET-SPECIFIC on purpose (PF-R3). The cascade that
 * flattened them was `dark:bg-clay-900` on this one map: every preset selected
 * it, `bg-[#…]` was never declared, so all four resolved to the same #4D371F
 * cocoa and the approved seasonal distinction disappeared.
 *
 * Each value is the owner's reference for the approved V3 composition of that
 * preset, cross-checked against the dark master's own opaque colours (sampled in
 * `tmp/product-frames-review/sample-colors.mjs`) and the Concept 01 palette
 * direction (`product-frames-concepts-v1/README.md`):
 *
 *   PF-01 Everyday     #493326  warm cocoa       (master: terracotta/cocoa family)
 *   PF-02 Christmas    #39332A  festive brown    (gingerbread + muted ochre)
 *   PF-03 Songkran     #293D40  muted teal       (master: #359CA5 water family)
 *   PF-04 Loy Krathong #352D38  deep muted plum  (petal pink and gold over night)
 *
 * These are frame-local arbitrary values rather than new global tokens: the
 * refinement brief scopes colour changes to ProductFrame surfaces and asks that
 * the accepted global cocoa matte theme stay untouched.
 */
export const PRODUCT_FRAME_BACKGROUND_CLASS: Record<ProductFramePresetId, string> = {
  'product-frame-pf-01': 'bg-peach-50 dark:bg-[#493326]',
  'product-frame-pf-02': 'bg-blush-50 dark:bg-[#39332a]',
  'product-frame-pf-03': 'bg-mint dark:bg-[#293d40]',
  'product-frame-pf-04': 'bg-peach-100 dark:bg-[#352d38]',
};

/**
 * The same four plates, resolved per theme.
 *
 * The storefront keeps using the `light … dark:` pair above so the plate is
 * correct in CSS before hydration and cannot flash. The admin preview renders
 * BOTH themes side by side, so it cannot use the page's `dark` class at all —
 * PF-R05: a dark preview inside a light admin showed a light plate behind the
 * dark overlay. `ProductFrame` selects from this map only when a
 * `themeOverride` is supplied; the values are literal so the JIT scanner keeps
 * all eight classes.
 */
export const PRODUCT_FRAME_BACKGROUND_THEME_CLASS: Record<
  ProductFramePresetId,
  Record<ProductFrameTheme, string>
> = {
  'product-frame-pf-01': { light: 'bg-peach-50', dark: 'bg-[#493326]' },
  'product-frame-pf-02': { light: 'bg-blush-50', dark: 'bg-[#39332a]' },
  'product-frame-pf-03': { light: 'bg-mint', dark: 'bg-[#293d40]' },
  'product-frame-pf-04': { light: 'bg-peach-100', dark: 'bg-[#352d38]' },
};

/* ------------------------------------------------------------------ *
 * Time helpers — Bangkok wall clock ⇄ UTC instant
 * ------------------------------------------------------------------ */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `2026-12-24` → epoch ms of that Bangkok midnight (never the UTC midnight). */
export function bangkokDateStartMs(date: string): number | null {
  if (!DATE_RE.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00+07:00`);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * The editor's end date is INCLUSIVE: `2026-12-31` ends at Bangkok midnight
 * on 2027-01-01, and that instant is exclusive in the window.
 */
export function bangkokDateEndExclusiveMs(date: string): number | null {
  const start = bangkokDateStartMs(date);
  return start === null ? null : start + 24 * 60 * 60 * 1000;
}

/** UTC ISO → the Bangkok calendar date, for display in the editor. */
export function toBangkokDate(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC ISO → `YYYY-MM-DD HH:mm` on the Bangkok wall clock. */
export function toBangkokDateTime(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + BANGKOK_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');
}

function isIsoInstant(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms);
}

/* ------------------------------------------------------------------ *
 * Parse — stored row → settings (never throws)
 * ------------------------------------------------------------------ */

function normalizeOverride(value: unknown): ProductFrameOverride | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  const mode = r['mode'];
  if (mode !== 'inherit' && mode !== 'off' && mode !== 'preset') return null;
  if (mode === 'preset' && !isProductFramePresetId(r['presetId'])) return null;
  return {
    mode,
    presetId: isProductFramePresetId(r['presetId']) ? r['presetId'] : null,
    logo: r['logo'] === true,
  };
}

function normalizeSchedule(value: unknown): ProductFrameSchedule | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  if (!isProductFramePresetId(r['presetId'])) return null;
  if (!isIsoInstant(r['startAt']) || !isIsoInstant(r['endAt'])) return null;
  if (Date.parse(r['startAt']) >= Date.parse(r['endAt'])) return null;
  const id = typeof r['id'] === 'string' && r['id'].trim() ? r['id'].trim().slice(0, 64) : null;
  return {
    id: id ?? `${r['presetId']}:${r['startAt']}`,
    presetId: r['presetId'],
    startAt: new Date(Date.parse(r['startAt'])).toISOString(),
    endAt: new Date(Date.parse(r['endAt'])).toISOString(),
  };
}

/**
 * Parse the stored `productFrames` value. Never throws and never partially
 * trusts the row: an unknown preset, an inverted window or an unrecognised
 * mode is dropped, and an unreadable row falls back to "feature off".
 */
export function parseProductFrameSettings(value: string): ProductFrameSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { ...DEFAULT_PRODUCT_FRAME_SETTINGS };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_PRODUCT_FRAME_SETTINGS };
  }
  const r = parsed as Record<string, unknown>;
  const activation =
    r['activation'] === 'manual' || r['activation'] === 'scheduled' ? r['activation'] : 'default';

  const schedules: ProductFrameSchedule[] = [];
  if (Array.isArray(r['schedules'])) {
    for (const raw of r['schedules'].slice(0, MAX_PRODUCT_FRAME_SCHEDULES)) {
      const schedule = normalizeSchedule(raw);
      if (schedule) schedules.push(schedule);
    }
  }

  const overrides: Record<string, ProductFrameOverride> = {};
  if (r['overrides'] && typeof r['overrides'] === 'object' && !Array.isArray(r['overrides'])) {
    const entries = Object.entries(r['overrides'] as Record<string, unknown>).slice(
      0,
      MAX_PRODUCT_FRAME_OVERRIDES,
    );
    for (const [productId, raw] of entries) {
      if (!productId || productId.length > 191) continue;
      const override = normalizeOverride(raw);
      if (override) overrides[productId] = override;
    }
  }

  return {
    enabled: r['enabled'] === true,
    defaultPresetId: isProductFramePresetId(r['defaultPresetId'])
      ? r['defaultPresetId']
      : DEFAULT_PRODUCT_FRAME_SETTINGS.defaultPresetId,
    activation,
    manualPresetId: isProductFramePresetId(r['manualPresetId']) ? r['manualPresetId'] : null,
    schedules,
    overrides,
  };
}

/* ------------------------------------------------------------------ *
 * Validation — PUT body → settings
 * ------------------------------------------------------------------ */

export type ProductFrameNormalizeError =
  | 'INVALID_PRESET'
  | 'INVALID_ACTIVATION'
  | 'INVALID_SCHEDULE'
  | 'SCHEDULE_ORDER'
  | 'OVERLAPPING_SCHEDULE'
  | 'TOO_MANY_SCHEDULES'
  | 'TOO_MANY_OVERRIDES'
  | 'INVALID_OVERRIDE';

export type ProductFrameNormalizeResult =
  | { ok: true; settings: ProductFrameSettings }
  | { ok: false; error: ProductFrameNormalizeError };

function windowsOverlap(a: ProductFrameSchedule, b: ProductFrameSchedule): boolean {
  // Half-open windows: touching endpoints (a.end === b.start) do not overlap.
  return Date.parse(a.startAt) < Date.parse(b.startAt)
    ? Date.parse(a.endAt) > Date.parse(b.startAt)
    : Date.parse(b.endAt) > Date.parse(a.startAt);
}

/**
 * Build the settings a PUT accepts. Fields absent from the body keep their
 * stored value, so a partial save cannot silently disable the feature. An
 * unknown preset id, an unparseable timestamp, an inverted window or an
 * overlapping pair is a rejected save — never a silently repaired one.
 */
export function normalizeProductFrameSettings(
  body: Record<string, unknown>,
  current: ProductFrameSettings,
): ProductFrameNormalizeResult {
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);

  const enabled = has('enabled') ? body['enabled'] : current.enabled;
  if (typeof enabled !== 'boolean') return { ok: false, error: 'INVALID_ACTIVATION' };

  let defaultPresetId = current.defaultPresetId;
  if (has('defaultPresetId')) {
    if (!isProductFramePresetId(body['defaultPresetId'])) return { ok: false, error: 'INVALID_PRESET' };
    defaultPresetId = body['defaultPresetId'];
  }

  let activation = current.activation;
  if (has('activation')) {
    const value = body['activation'];
    if (value !== 'default' && value !== 'manual' && value !== 'scheduled') {
      return { ok: false, error: 'INVALID_ACTIVATION' };
    }
    activation = value;
  }

  let manualPresetId = current.manualPresetId;
  if (has('manualPresetId')) {
    const value = body['manualPresetId'];
    if (value === null || value === '') manualPresetId = null;
    else if (isProductFramePresetId(value)) manualPresetId = value;
    else return { ok: false, error: 'INVALID_PRESET' };
  }

  let schedules = current.schedules;
  if (has('schedules')) {
    const raw = body['schedules'];
    if (!Array.isArray(raw)) return { ok: false, error: 'INVALID_SCHEDULE' };
    if (raw.length > MAX_PRODUCT_FRAME_SCHEDULES) return { ok: false, error: 'TOO_MANY_SCHEDULES' };
    const next: ProductFrameSchedule[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return { ok: false, error: 'INVALID_SCHEDULE' };
      }
      const r = item as Record<string, unknown>;
      if (!isProductFramePresetId(r['presetId'])) return { ok: false, error: 'INVALID_PRESET' };
      if (!isIsoInstant(r['startAt']) || !isIsoInstant(r['endAt'])) {
        return { ok: false, error: 'INVALID_SCHEDULE' };
      }
      const startAt = Date.parse(r['startAt']);
      const endAt = Date.parse(r['endAt']);
      if (startAt >= endAt) return { ok: false, error: 'SCHEDULE_ORDER' };
      const id = typeof r['id'] === 'string' && r['id'].trim() ? r['id'].trim().slice(0, 64) : null;
      next.push({
        id: id ?? `schedule-${next.length + 1}`,
        presetId: r['presetId'],
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
      });
    }
    // No priority model exists, so two live windows at the same instant would
    // be ambiguous by construction. Refuse the save instead of guessing.
    for (let i = 0; i < next.length; i += 1) {
      for (let j = i + 1; j < next.length; j += 1) {
        if (windowsOverlap(next[i]!, next[j]!)) {
          return { ok: false, error: 'OVERLAPPING_SCHEDULE' };
        }
      }
    }
    schedules = next;
  }

  let overrides = current.overrides;
  if (has('overrides')) {
    const raw = body['overrides'];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'INVALID_OVERRIDE' };
    }
    const entries = Object.entries(raw as Record<string, unknown>);
    if (entries.length > MAX_PRODUCT_FRAME_OVERRIDES) return { ok: false, error: 'TOO_MANY_OVERRIDES' };
    const next: Record<string, ProductFrameOverride> = {};
    for (const [productId, item] of entries) {
      if (!productId || productId.length > 191) return { ok: false, error: 'INVALID_OVERRIDE' };
      const override = normalizeOverride(item);
      if (!override) return { ok: false, error: 'INVALID_OVERRIDE' };
      next[productId] = override;
    }
    overrides = next;
  }

  return { ok: true, settings: { enabled, defaultPresetId, activation, manualPresetId, schedules, overrides } };
}

/* ------------------------------------------------------------------ *
 * Resolution — what a storefront renders
 * ------------------------------------------------------------------ */

export interface ActiveCampaign {
  presetId: ProductFramePresetId;
  /** Where the preset came from — shown in the admin status line. */
  source: 'default' | 'manual' | 'schedule';
  /** The running window, when `source === 'schedule'`. */
  schedule: ProductFrameSchedule | null;
}

/**
 * The preset that applies right now, or null when the feature is off.
 *
 * A scheduled window that has ended is never "sticky": the answer depends only
 * on the settings and the timestamp passed in, so an expired campaign falls
 * back to the default on the next evaluation. The storefront re-evaluates on
 * mount, on theme change and on a one-minute tick, so a long-lived tab cannot
 * stay on a finished campaign.
 */
export function activeCampaignPreset(
  settings: ProductFrameSettings,
  now: Date | number = Date.now(),
): ActiveCampaign | null {
  if (!settings.enabled) return null;
  const t = typeof now === 'number' ? now : now.getTime();

  if (settings.activation === 'scheduled') {
    const running = settings.schedules.find(
      (schedule) => Date.parse(schedule.startAt) <= t && t < Date.parse(schedule.endAt),
    );
    if (running) return { presetId: running.presetId, source: 'schedule', schedule: running };
  }

  if (settings.activation === 'manual' && settings.manualPresetId) {
    return { presetId: settings.manualPresetId, source: 'manual', schedule: null };
  }

  return { presetId: settings.defaultPresetId, source: 'default', schedule: null };
}

/**
 * Frame decision for one product.
 *
 * Precedence, in order:
 *   1. global `enabled` — the master kill switch; off means "no frame, ever";
 *   2. the product must be explicitly eligible (`logo === true`) — an
 *      administrator's assertion, never an inference;
 *   3. `mode: 'off'` → no frame;
 *   4. `mode: 'preset'` with a valid preset → that preset;
 *   5. otherwise the active campaign, or the default when nothing is active.
 *
 * Returns null when the product must render its image exactly as it does today.
 */
export function resolveProductFrame(
  productId: string,
  settings: ProductFrameSettings,
  now: Date | number = Date.now(),
): ProductFramePresetId | null {
  if (!settings.enabled) return null;
  if (!productId) return null;

  const override = settings.overrides[productId];
  if (!override || override.logo !== true) return null;
  if (override.mode === 'off') return null;
  if (override.mode === 'preset' && isProductFramePresetId(override.presetId)) {
    return override.presetId;
  }
  return activeCampaignPreset(settings, now)?.presetId ?? settings.defaultPresetId;
}

/** Storefront-safe subset: the configuration a public client needs to render. */
export interface PublicProductFrameConfig {
  enabled: boolean;
  activation: ProductFrameActivation;
  defaultPresetId: ProductFramePresetId;
  manualPresetId: ProductFramePresetId | null;
  schedules: ProductFrameSchedule[];
  /** Only products an administrator marked as eligible — nothing else leaks. */
  eligible: Record<string, { mode: ProductFrameOverrideMode; presetId: ProductFramePresetId | null }>;
}

/**
 * Strip the settings down to what the storefront must know. Eligibility is
 * included (it decides whether a card is framed) but the full override map is
 * not: a product the administrator never touched is absent, not `{logo:false}`.
 */
export function toPublicProductFrameConfig(settings: ProductFrameSettings): PublicProductFrameConfig {
  const eligible: PublicProductFrameConfig['eligible'] = {};
  for (const [productId, override] of Object.entries(settings.overrides)) {
    if (override.logo !== true) continue;
    eligible[productId] = { mode: override.mode, presetId: override.presetId };
  }
  return {
    enabled: settings.enabled,
    activation: settings.activation,
    defaultPresetId: settings.defaultPresetId,
    manualPresetId: settings.manualPresetId,
    schedules: settings.schedules,
    eligible,
  };
}

/** Resolve against the public subset — the same precedence, no full settings. */
export function resolvePublicProductFrame(
  productId: string,
  config: PublicProductFrameConfig,
  now: Date | number = Date.now(),
): ProductFramePresetId | null {
  const eligible = config.eligible[productId];
  if (!eligible) return null;
  if (!config.enabled) return null;
  if (eligible.mode === 'off') return null;
  if (eligible.mode === 'preset' && isProductFramePresetId(eligible.presetId)) return eligible.presetId;

  const t = typeof now === 'number' ? now : now.getTime();
  if (config.activation === 'scheduled') {
    const running = config.schedules.find(
      (schedule) => Date.parse(schedule.startAt) <= t && t < Date.parse(schedule.endAt),
    );
    if (running) return running.presetId;
  }
  if (config.activation === 'manual' && config.manualPresetId) return config.manualPresetId;
  return config.defaultPresetId;
}
