/**
 * Product-frame settings, campaign scheduling and image precedence (P4).
 *
 * Three properties matter more than the shape of the JSON:
 *
 *   1. Fail-closed. No row, a malformed row or a read failure means "feature
 *      off"; nothing here can turn the storefront's frames on by accident.
 *   2. Bangkok wall clock. Administrators pick calendar dates; storage is UTC.
 *      Windows are half-open ([start, end)) and the editor's end date is
 *      inclusive, so a campaign cannot end a day early or start a day late.
 *   3. Precedence. Global off beats every product override; a product is only
 *      eligible when an administrator asserted it (never inferred); an explicit
 *      preset beats the campaign, which beats the default.
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PRODUCT_FRAME_SETTINGS,
  activeCampaignPreset,
  bangkokDateEndExclusiveMs,
  bangkokDateStartMs,
  normalizeProductFrameSettings,
  parseProductFrameSettings,
  resolveProductFrame,
  resolvePublicProductFrame,
  toBangkokDate,
  toBangkokDateTime,
  toPublicProductFrameConfig,
  type ProductFrameSettings,
} from '@/lib/productFrames';

const PF01 = 'product-frame-pf-01' as const;
const PF02 = 'product-frame-pf-02' as const;
const PF03 = 'product-frame-pf-03' as const;

function settings(patch: Partial<ProductFrameSettings>): ProductFrameSettings {
  return { ...DEFAULT_PRODUCT_FRAME_SETTINGS, overrides: {}, ...patch };
}

describe('product-frame settings — fail-closed defaults', () => {
  it('ships disabled with the Everyday preset and no overrides', () => {
    expect(DEFAULT_PRODUCT_FRAME_SETTINGS.enabled).toBe(false);
    expect(DEFAULT_PRODUCT_FRAME_SETTINGS.defaultPresetId).toBe(PF01);
    expect(DEFAULT_PRODUCT_FRAME_SETTINGS.schedules).toEqual([]);
    expect(DEFAULT_PRODUCT_FRAME_SETTINGS.overrides).toEqual({});
  });

  it('parse never throws: bad JSON, wrong shape and unknown ids fall back to the default', () => {
    expect(parseProductFrameSettings('{')).toEqual(DEFAULT_PRODUCT_FRAME_SETTINGS);
    expect(parseProductFrameSettings('null')).toEqual(DEFAULT_PRODUCT_FRAME_SETTINGS);
    expect(parseProductFrameSettings('[]')).toEqual(DEFAULT_PRODUCT_FRAME_SETTINGS);
    expect(parseProductFrameSettings('"x"')).toEqual(DEFAULT_PRODUCT_FRAME_SETTINGS);

    const parsed = parseProductFrameSettings(
      JSON.stringify({
        enabled: 'yes',
        defaultPresetId: 'product-frame-pf-99',
        activation: 'sometimes',
        manualPresetId: 'nope',
        schedules: [{ presetId: 'nope', startAt: 'x', endAt: 'y' }],
        overrides: { p1: { mode: 'weird' }, p2: { mode: 'preset', presetId: 'bad' } },
      }),
    );
    expect(parsed.enabled).toBe(false);
    expect(parsed.defaultPresetId).toBe(PF01);
    expect(parsed.activation).toBe('default');
    expect(parsed.manualPresetId).toBeNull();
    expect(parsed.schedules).toEqual([]);
    expect(parsed.overrides).toEqual({});
  });

  it('drops an inverted stored window but keeps a valid one', () => {
    const parsed = parseProductFrameSettings(
      JSON.stringify({
        enabled: true,
        schedules: [
          {
            id: 'bad',
            presetId: PF02,
            startAt: '2026-12-31T00:00:00.000Z',
            endAt: '2026-12-01T00:00:00.000Z',
          },
          {
            id: 'ok',
            presetId: PF03,
            startAt: '2026-04-10T00:00:00.000Z',
            endAt: '2026-04-20T00:00:00.000Z',
          },
        ],
      }),
    );
    expect(parsed.schedules).toHaveLength(1);
    expect(parsed.schedules[0]!.presetId).toBe(PF03);
  });
});

describe('product-frame settings — Bangkok calendar semantics', () => {
  it('starts a campaign at Bangkok midnight, not UTC midnight', () => {
    expect(new Date(bangkokDateStartMs('2026-12-24')!).toISOString()).toBe('2026-12-23T17:00:00.000Z');
    expect(bangkokDateStartMs('24/12/2026')).toBeNull();
  });

  it('treats the editor’s end date as inclusive (next Bangkok midnight, exclusive)', () => {
    // Christmas Day 2026 inclusive → ends 2025-12-26T00:00 Bangkok = 25T17:00Z
    expect(new Date(bangkokDateEndExclusiveMs('2026-12-25')!).toISOString()).toBe(
      '2026-12-25T17:00:00.000Z',
    );
  });

  it('round-trips a UTC instant back to Bangkok date and time for display', () => {
    expect(toBangkokDate('2026-12-23T17:00:00.000Z')).toBe('2026-12-24');
    expect(toBangkokDateTime('2026-12-23T17:30:00.000Z')).toBe('2026-12-24 00:30');
    expect(toBangkokDate('not-a-date')).toBeNull();
  });
});

describe('product-frame settings — validation', () => {
  const current = settings({ enabled: false });

  it('rejects an unknown preset id', () => {
    expect(normalizeProductFrameSettings({ defaultPresetId: 'pf-99' }, current)).toEqual({
      ok: false,
      error: 'INVALID_PRESET',
    });
  });

  it('rejects an unknown activation mode and a non-boolean enabled', () => {
    expect(normalizeProductFrameSettings({ activation: 'auto' }, current)).toEqual({
      ok: false,
      error: 'INVALID_ACTIVATION',
    });
    expect(normalizeProductFrameSettings({ enabled: 'true' }, current)).toEqual({
      ok: false,
      error: 'INVALID_ACTIVATION',
    });
  });

  it('rejects unparseable timestamps and an end before the start', () => {
    expect(
      normalizeProductFrameSettings(
        { schedules: [{ presetId: PF01, startAt: 'soon', endAt: '2026-01-02T00:00:00.000Z' }] },
        current,
      ),
    ).toEqual({ ok: false, error: 'INVALID_SCHEDULE' });

    expect(
      normalizeProductFrameSettings(
        {
          schedules: [
            {
              presetId: PF01,
              startAt: '2026-01-05T00:00:00.000Z',
              endAt: '2026-01-02T00:00:00.000Z',
            },
          ],
        },
        current,
      ),
    ).toEqual({ ok: false, error: 'SCHEDULE_ORDER' });
  });

  it('rejects overlapping windows, including one nested inside another', () => {
    const overlap = normalizeProductFrameSettings(
      {
        schedules: [
          { presetId: PF01, startAt: '2026-04-01T00:00:00.000Z', endAt: '2026-04-20T00:00:00.000Z' },
          { presetId: PF02, startAt: '2026-04-10T00:00:00.000Z', endAt: '2026-04-12T00:00:00.000Z' },
        ],
      },
      current,
    );
    expect(overlap).toEqual({ ok: false, error: 'OVERLAPPING_SCHEDULE' });
  });

  it('accepts windows that merely touch (end-exclusive makes this unambiguous)', () => {
    const result = normalizeProductFrameSettings(
      {
        schedules: [
          { presetId: PF01, startAt: '2026-04-01T00:00:00.000Z', endAt: '2026-04-10T00:00:00.000Z' },
          { presetId: PF02, startAt: '2026-04-10T00:00:00.000Z', endAt: '2026-04-20T00:00:00.000Z' },
        ],
      },
      current,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.settings.schedules).toHaveLength(2);
  });

  it('keeps stored values for fields the body omits', () => {
    const stored = settings({ enabled: true, defaultPresetId: PF02 });
    const result = normalizeProductFrameSettings({ manualPresetId: PF03 }, stored);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.settings.enabled).toBe(true);
      expect(result.settings.defaultPresetId).toBe(PF02);
      expect(result.settings.manualPresetId).toBe(PF03);
    }
  });
});

describe('product-frame settings — campaign resolution', () => {
  const window = {
    id: 'christmas',
    presetId: PF02,
    startAt: '2026-12-24T17:00:00.000Z', // 2026-12-25 00:00 Bangkok
    endAt: '2026-12-31T17:00:00.000Z', // 2027-01-01 00:00 Bangkok
  };
  const scheduled = settings({
    enabled: true,
    defaultPresetId: PF01,
    activation: 'scheduled',
    schedules: [window],
  });

  it('uses the window while it is running, inclusive of the start instant', () => {
    expect(activeCampaignPreset(scheduled, Date.parse(window.startAt))?.presetId).toBe(PF02);
    expect(activeCampaignPreset(scheduled, Date.parse('2026-12-28T00:00:00.000Z'))?.presetId).toBe(PF02);
    expect(activeCampaignPreset(scheduled, Date.parse(window.startAt))?.source).toBe('schedule');
  });

  it('excludes the end instant and never stays stuck on an expired campaign', () => {
    const after = activeCampaignPreset(scheduled, Date.parse(window.endAt));
    expect(after?.presetId).toBe(PF01);
    expect(after?.source).toBe('default');
    expect(activeCampaignPreset(scheduled, Date.parse('2027-06-01T00:00:00.000Z'))?.presetId).toBe(PF01);
  });

  it('falls back to the default before the window starts', () => {
    expect(activeCampaignPreset(scheduled, Date.parse('2026-12-01T00:00:00.000Z'))?.presetId).toBe(PF01);
  });

  it('manual mode wins over a running window; default mode ignores both', () => {
    const manual = settings({
      enabled: true,
      activation: 'manual',
      manualPresetId: PF03,
      schedules: [window],
    });
    expect(activeCampaignPreset(manual, Date.parse('2026-12-28T00:00:00.000Z'))?.presetId).toBe(PF03);

    const plain = settings({ enabled: true, activation: 'default', schedules: [window] });
    expect(activeCampaignPreset(plain, Date.parse('2026-12-28T00:00:00.000Z'))?.presetId).toBe(PF01);
  });

  it('answers null when the feature is off, whatever else is configured', () => {
    const off = { ...scheduled, enabled: false };
    expect(activeCampaignPreset(off, Date.parse('2026-12-28T00:00:00.000Z'))).toBeNull();
  });
});

describe('product-frame settings — image precedence', () => {
  const during = Date.parse('2026-12-28T00:00:00.000Z');

  it('frames nothing while globally disabled — the master switch beats every override', () => {
    const off = settings({
      enabled: false,
      activation: 'manual',
      manualPresetId: PF02,
      overrides: { p1: { mode: 'preset', presetId: PF03, logo: true } },
    });
    expect(resolveProductFrame('p1', off, during)).toBeNull();
  });

  it('never frames a product without an explicit logo assertion', () => {
    const on = settings({ enabled: true });
    expect(resolveProductFrame('p1', on, during)).toBeNull();
    expect(resolveProductFrame('p1', settings({ enabled: true, overrides: { p1: { mode: 'inherit', presetId: null, logo: false } } }), during)).toBeNull();
  });

  it('honours opt-out, explicit preset, and inherit-to-campaign in that order', () => {
    const base = settings({
      enabled: true,
      activation: 'manual',
      manualPresetId: PF02,
      overrides: {
        off: { mode: 'off', presetId: null, logo: true },
        pinned: { mode: 'preset', presetId: PF03, logo: true },
        inherit: { mode: 'inherit', presetId: null, logo: true },
      },
    });
    expect(resolveProductFrame('off', base, during)).toBeNull();
    expect(resolveProductFrame('pinned', base, during)).toBe(PF03);
    expect(resolveProductFrame('inherit', base, during)).toBe(PF02);
    expect(resolveProductFrame('untouched', base, during)).toBeNull();
  });

  it('falls back to the campaign when an explicit preset id is not in the registry', () => {
    const base = settings({
      enabled: true,
      overrides: {
        p1: { mode: 'preset', presetId: 'product-frame-pf-99' as never, logo: true },
      },
    });
    expect(resolveProductFrame('p1', base, during)).toBe(PF01);
  });

  it('publishes only eligible products to the storefront config', () => {
    const full = settings({
      enabled: true,
      overrides: {
        eligible: { mode: 'inherit', presetId: null, logo: true },
        ineligible: { mode: 'preset', presetId: PF02, logo: false },
      },
    });
    const config = toPublicProductFrameConfig(full);
    expect(Object.keys(config.eligible)).toEqual(['eligible']);
    expect(config.enabled).toBe(true);
    expect(resolvePublicProductFrame('eligible', config, during)).toBe(PF01);
    expect(resolvePublicProductFrame('ineligible', config, during)).toBeNull();
    expect(resolvePublicProductFrame('unknown', config, during)).toBeNull();
  });

  it('the public resolver follows the same window boundaries', () => {
    const config = toPublicProductFrameConfig(
      settings({
        enabled: true,
        activation: 'scheduled',
        schedules: [
          {
            id: 'songkran',
            presetId: PF03,
            startAt: '2026-04-12T17:00:00.000Z',
            endAt: '2026-04-15T17:00:00.000Z',
          },
        ],
        overrides: { p1: { mode: 'inherit', presetId: null, logo: true } },
      }),
    );
    expect(resolvePublicProductFrame('p1', config, Date.parse('2026-04-13T00:00:00.000Z'))).toBe(PF03);
    expect(resolvePublicProductFrame('p1', config, Date.parse('2026-04-16T00:00:00.000Z'))).toBe(PF01);
  });
});
