'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Save, Trash2 } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Toggle } from '@/components/ui/Toggle';
import { ProductFrame } from '@/components/product/ProductFrame';
import { adminJson } from '@/lib/adminSession';
import { BRAND_ILLUSTRATIONS } from '@/lib/brandIllustrations';
import { brandFallback } from '@/lib/brandAssets';
import {
  DEFAULT_PRODUCT_FRAME_SETTINGS,
  PRODUCT_FRAME_PRESETS,
  PRODUCT_FRAME_PRESET_IDS,
  activeCampaignPreset,
  bangkokDateEndExclusiveMs,
  bangkokDateStartMs,
  toBangkokDate,
  toBangkokDateTime,
  type ProductFrameActivation,
  type ProductFrameOverride,
  type ProductFramePresetId,
  type ProductFrameSchedule,
  type ProductFrameSettings,
} from '@/lib/productFrames';
import { cn } from '@/utils/cn';

const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500 disabled:opacity-60';

/** A real approved illustration stands in for "the product's own logo". */
const PREVIEW_LOGO = brandFallback(BRAND_ILLUSTRATIONS['category-streaming']).path;

const ERROR_TEXT: Record<string, string> = {
  INVALID_PRESET: 'ไม่พบธีมที่เลือก — เลือกได้เฉพาะ 4 ธีมที่อนุมัติแล้ว',
  INVALID_ACTIVATION: 'รูปแบบการเปิดใช้งานไม่ถูกต้อง',
  INVALID_SCHEDULE: 'ช่วงเวลาไม่ถูกต้อง — ต้องมีวันเริ่มและวันสิ้นสุด',
  SCHEDULE_ORDER: 'วันเริ่มต้องมาก่อนวันสิ้นสุด',
  OVERLAPPING_SCHEDULE: 'ช่วงเวลาแคมเปญซ้อนกัน — กรุณาแก้ให้ไม่ทับกัน',
  TOO_MANY_SCHEDULES: 'จำนวนช่วงเวลาแคมเปญเกินกำหนด',
  TOO_MANY_OVERRIDES: 'จำนวนสินค้าที่ตั้งค่าเกินกำหนด',
  INVALID_OVERRIDE: 'ค่ากรอบของสินค้าไม่ถูกต้อง',
};

interface AdminProductRow {
  id: string;
  name: string;
  imageUrl?: string | null;
}

function presetLabel(id: ProductFramePresetId): string {
  const preset = PRODUCT_FRAME_PRESETS[id];
  return `${preset.thaiName} · ${preset.englishName}`;
}

/**
 * Product-frame campaign editor.
 *
 * One SiteSetting row (`productFrames`), the same settings:read/write guard as
 * its promo-banner sibling, and no save path of its own — the API normalizes,
 * validates and refuses unknown presets, inverted windows and overlaps. Nothing
 * here changes the storefront until "เปิดใช้งานกรอบสินค้า" is on.
 */
export default function AdminProductFramesPage(): React.JSX.Element {
  const [form, setForm] = useState<ProductFrameSettings>({
    ...DEFAULT_PRODUCT_FRAME_SETTINGS,
    overrides: {},
  });
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const settings = await adminJson<ProductFrameSettings>(
        '/api/v1/admin/settings/product-frames',
      );
      setForm({ ...DEFAULT_PRODUCT_FRAME_SETTINGS, ...settings, overrides: settings.overrides ?? {} });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดการตั้งค่าไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    const collected: AdminProductRow[] = [];
    for (let page = 1; page <= 5; page += 1) {
      const res = await fetch(`/api/v1/products?limit=48&page=${page}`);
      if (!res.ok) break;
      const body = (await res.json()) as {
        products?: AdminProductRow[];
        hasMore?: boolean;
      };
      collected.push(...(body.products ?? []));
      if (!body.hasMore) break;
    }
    setProducts(collected);
  }, []);

  useEffect(() => {
    void load();
    void loadProducts().catch(() => setProducts([]));
  }, [load, loadProducts]);

  function set<K extends keyof ProductFrameSettings>(key: K, value: ProductFrameSettings[K]): void {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function setOverride(productId: string, patch: Partial<ProductFrameOverride>): void {
    setForm((prev) => {
      const current = prev.overrides[productId] ?? { mode: 'inherit', presetId: null, logo: false };
      return { ...prev, overrides: { ...prev.overrides, [productId]: { ...current, ...patch } } };
    });
  }

  function clearOverride(productId: string): void {
    setForm((prev) => {
      const next = { ...prev.overrides };
      delete next[productId];
      return { ...prev, overrides: next };
    });
  }

  function addSchedule(): void {
    setForm((prev) => ({
      ...prev,
      activation: 'scheduled',
      schedules: [
        ...prev.schedules,
        {
          id: `schedule-${Date.now()}`,
          presetId: prev.defaultPresetId,
          startAt: new Date().toISOString(),
          endAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      ],
    }));
  }

  function updateSchedule(id: string, patch: Partial<ProductFrameSchedule>): void {
    setForm((prev) => ({
      ...prev,
      schedules: prev.schedules.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }

  function removeSchedule(id: string): void {
    setForm((prev) => ({ ...prev, schedules: prev.schedules.filter((s) => s.id !== id) }));
  }

  // Only meaningful overrides are stored: an untouched product keeps no row,
  // so "absent" and "explicitly inherit, not a logo" stay distinguishable.
  const overridesToSave = useMemo(() => {
    const out: Record<string, ProductFrameOverride> = {};
    for (const [productId, override] of Object.entries(form.overrides)) {
      if (override.logo !== true && override.mode === 'inherit') continue;
      out[productId] = override;
    }
    return out;
  }, [form.overrides]);

  const effective = activeCampaignPreset({ ...form, overrides: overridesToSave }, Date.now());
  const previewPreset: ProductFramePresetId =
    effective?.presetId ?? form.defaultPresetId;

  const eligibleCount = Object.values(overridesToSave).filter((o) => o.logo).length;
  const visibleProducts = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return products;
    return products.filter((p) => p.name.toLowerCase().includes(needle) || p.id.includes(needle));
  }, [products, filter]);

  const canSave = !loading && !saving;

  async function handleSave(): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      await adminJson('/api/v1/admin/settings/product-frames', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: form.enabled,
          defaultPresetId: form.defaultPresetId,
          activation: form.activation,
          manualPresetId: form.manualPresetId,
          schedules: form.schedules,
          overrides: overridesToSave,
        }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      await load();
    } catch (e) {
      const raw = e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ';
      setError(ERROR_TEXT[raw] ?? raw);
    } finally {
      setSaving(false);
    }
  }

  const activationOptions: { value: ProductFrameActivation; label: string; hint: string }[] = [
    { value: 'default', label: 'ใช้ธีมเริ่มต้น', hint: 'ทุกสินค้าที่เข้าเกณฑ์ใช้ธีมเริ่มต้นตลอดเวลา' },
    { value: 'manual', label: 'เลือกธีมด้วยตนเอง', hint: 'กำหนดธีมที่ใช้อยู่ตอนนี้ด้วยมือ' },
    { value: 'scheduled', label: 'ตั้งเวลาแคมเปญ', hint: 'สลับธีมตามช่วงเวลาที่กำหนด (เวลาไทย)' },
  ];

  return (
    <AdminShell
      staffRole="super_admin"
      breadcrumbs={[{ label: 'ตั้งค่า', href: '/management/settings' }, { label: 'กรอบรูปสินค้า' }]}
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-fg">กรอบรูปสินค้า</h1>
            <p className="mt-1 text-sm text-fg-placeholder">
              กรอบเทศกาลสำหรับภาพโลโก้สินค้า — ปิดไว้เป็นค่าเริ่มต้น เปิดแล้วหน้าเว็บจะแสดงกรอบตามธีมที่เลือก
              (สว่าง/มืด) และเปลี่ยนตามช่วงเวลาแคมเปญ
            </p>
          </div>
          <button
            onClick={() => void handleSave()}
            disabled={!canSave}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
              canSave
                ? 'bg-peach-500 text-white hover:bg-peach-400'
                : 'cursor-not-allowed bg-surface text-fg-placeholder',
            )}
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {saving ? 'กำลังบันทึก…' : saved ? 'บันทึกแล้ว!' : 'บันทึกการตั้งค่า'}
          </button>
        </div>

        {error && (
          <div className="border-error bg-error rounded-lg border px-4 py-3 text-sm text-fg-error">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-fg-muted">
            <Loader2 size={16} className="animate-spin" /> กำลังโหลด…
          </div>
        ) : (
          <>
            {/* Master switch + current state */}
            <section className="space-y-3 rounded-xl border border-line-subtle bg-surface p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-fg">เปิดใช้งานกรอบสินค้า</p>
                  <p className="text-xs text-fg-placeholder">
                    สวิตช์หลัก — ปิดแล้วไม่มีกรอบบนหน้าเว็บเลย ไม่ว่าสินค้าจะตั้งค่าไว้อย่างไร
                  </p>
                </div>
                <Toggle
                  checked={form.enabled}
                  onChange={(next) => set('enabled', next)}
                  label="เปิดใช้งานกรอบสินค้า"
                />
              </div>
              <div className="rounded-lg bg-surface-sunken px-3 py-2 text-xs text-fg-muted">
                <p>
                  สถานะที่ใช้อยู่ตอนนี้:{' '}
                  <span className="font-semibold text-fg">
                    {effective ? presetLabel(effective.presetId) : 'ปิดใช้งาน — ไม่มีกรอบ'}
                  </span>
                </p>
                <p className="mt-1">
                  ที่มา: {effective?.source === 'schedule' ? 'ช่วงเวลาแคมเปญ' : effective?.source === 'manual' ? 'เลือกด้วยตนเอง' : 'ธีมเริ่มต้น'}
                  {effective?.schedule && (
                    <> · {toBangkokDateTime(effective.schedule.startAt)} ถึง {toBangkokDateTime(effective.schedule.endAt)} (เวลาไทย)</>
                  )}
                </p>
                <p className="mt-1 text-fg-placeholder">
                  สินค้าที่เข้าเกณฑ์ใส่กรอบ: {eligibleCount} รายการ
                </p>
              </div>
            </section>

            {/* Preset + activation */}
            <section className="space-y-4 rounded-xl border border-line-subtle bg-surface p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="text-sm font-semibold text-fg">ธีมเทศกาลเริ่มต้น</span>
                  <select
                    className={inputClass}
                    value={form.defaultPresetId}
                    onChange={(e) => set('defaultPresetId', e.target.value as ProductFramePresetId)}
                  >
                    {PRODUCT_FRAME_PRESET_IDS.map((id) => (
                      <option key={id} value={id}>
                        {presetLabel(id)}
                      </option>
                    ))}
                  </select>
                  <span className="block text-xs text-fg-placeholder">
                    ใช้เมื่อไม่มีแคมเปญที่กำลังทำงาน
                  </span>
                </label>

                <label className="space-y-1.5">
                  <span className="text-sm font-semibold text-fg">ธีมที่เลือกด้วยตนเอง</span>
                  <select
                    className={inputClass}
                    value={form.manualPresetId ?? ''}
                    disabled={form.activation !== 'manual'}
                    onChange={(e) =>
                      set('manualPresetId', (e.target.value || null) as ProductFramePresetId | null)
                    }
                  >
                    <option value="">— ใช้ธีมเริ่มต้น —</option>
                    {PRODUCT_FRAME_PRESET_IDS.map((id) => (
                      <option key={id} value={id}>
                        {presetLabel(id)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-fg">โหมดการทำงาน</p>
                {activationOptions.map((option) => (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-subtle px-3 py-2"
                  >
                    <input
                      type="radio"
                      name="product-frame-activation"
                      className="mt-1"
                      checked={form.activation === option.value}
                      onChange={() => set('activation', option.value)}
                    />
                    <span>
                      <span className="block text-sm font-medium text-fg">{option.label}</span>
                      <span className="block text-xs text-fg-placeholder">{option.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </section>

            {/* Schedules */}
            <section className="space-y-3 rounded-xl border border-line-subtle bg-surface p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-fg">ตั้งเวลาแคมเปญ</p>
                  <p className="text-xs text-fg-placeholder">
                    วันที่เป็นเวลาไทย · วันเริ่มรวมวันนั้นทั้งวัน และวันสิ้นสุดรวมวันนั้นทั้งวัน ·
                    ช่วงเวลาต้องไม่ทับกัน · เทศกาลที่วันเปลี่ยนทุกปี (เช่น ลอยกระทง) ต้องตั้งใหม่ทุกปี
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addSchedule}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg"
                >
                  <Plus size={14} /> เพิ่มช่วงเวลา
                </button>
              </div>

              {form.schedules.length === 0 ? (
                <p className="text-xs text-fg-placeholder">ยังไม่มีช่วงเวลาแคมเปญ</p>
              ) : (
                <div className="space-y-2">
                  {form.schedules.map((schedule) => {
                    const startDate = toBangkokDate(schedule.startAt) ?? '';
                    const endDate = toBangkokDate(new Date(Date.parse(schedule.endAt) - 1).toISOString()) ?? '';
                    return (
                      <div
                        key={schedule.id}
                        className="grid gap-2 rounded-lg border border-line-subtle p-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]"
                      >
                        <select
                          className={inputClass}
                          value={schedule.presetId}
                          onChange={(e) =>
                            updateSchedule(schedule.id, {
                              presetId: e.target.value as ProductFramePresetId,
                            })
                          }
                        >
                          {PRODUCT_FRAME_PRESET_IDS.map((id) => (
                            <option key={id} value={id}>
                              {presetLabel(id)}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          className={inputClass}
                          value={startDate}
                          onChange={(e) => {
                            const ms = bangkokDateStartMs(e.target.value);
                            if (ms !== null) {
                              updateSchedule(schedule.id, {
                                startAt: new Date(ms).toISOString(),
                              });
                            }
                          }}
                        />
                        <input
                          type="date"
                          className={inputClass}
                          value={endDate}
                          onChange={(e) => {
                            const ms = bangkokDateEndExclusiveMs(e.target.value);
                            if (ms !== null) {
                              updateSchedule(schedule.id, { endAt: new Date(ms).toISOString() });
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => removeSchedule(schedule.id)}
                          aria-label="ลบช่วงเวลา"
                          className="flex items-center justify-center rounded-lg border border-line px-3 text-fg-muted hover:text-fg-error"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Preview — real overlays, both themes */}
            <section className="space-y-3 rounded-xl border border-line-subtle bg-surface p-4">
              <div>
                <p className="text-sm font-semibold text-fg">ตัวอย่างกรอบจริง</p>
                <p className="text-xs text-fg-placeholder">
                  ใช้ไฟล์กรอบที่อนุมัติแล้วทั้งสองธีม — ธีมปัจจุบัน: {presetLabel(previewPreset)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {(['light', 'dark'] as const).map((theme) => (
                  <div key={theme} className="space-y-1.5">
                    <div
                      data-theme={theme}
                      className="overflow-hidden rounded-xl border border-line-subtle bg-surface"
                    >
                      <div className="aspect-square w-full">
                        <ProductFrame
                          presetId={previewPreset}
                          imageUrl={PREVIEW_LOGO}
                          alt="ตัวอย่างกรอบสินค้า"
                          sizes="200px"
                          themeOverride={theme}
                        />
                      </div>
                    </div>
                    <p className="text-center text-xs text-fg-placeholder">
                      {theme === 'light' ? 'โหมดสว่าง' : 'โหมดมืด'}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Product overrides */}
            <section className="space-y-3 rounded-xl border border-line-subtle bg-surface p-4">
              <div>
                <p className="text-sm font-semibold text-fg">กรอบเฉพาะสินค้า</p>
                <p className="text-xs text-fg-placeholder">
                  สินค้าจะใส่กรอบได้ต้องทำเครื่องหมาย “ภาพนี้เป็นโลโก้” ก่อน — ระบบไม่เดาจากชื่อไฟล์ ขนาด
                  หรือสี · สินค้าที่ไม่อยู่ในรายการใช้ภาพเดิมของร้าน
                </p>
              </div>
              <input
                type="search"
                className={inputClass}
                placeholder="ค้นหาชื่อสินค้า…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />

              <div className="max-h-[28rem] space-y-2 overflow-y-auto pr-1">
                {visibleProducts.length === 0 ? (
                  <p className="text-xs text-fg-placeholder">ไม่พบสินค้า</p>
                ) : (
                  visibleProducts.map((product) => {
                    const override = form.overrides[product.id] ?? {
                      mode: 'inherit' as const,
                      presetId: null,
                      logo: false,
                    };
                    const customised =
                      override.logo || override.mode !== 'inherit';
                    return (
                      <div
                        key={product.id}
                        className={cn(
                          'grid gap-2 rounded-lg border p-2.5 sm:grid-cols-[1.6fr_1.2fr_1.1fr_auto]',
                          customised ? 'border-line-strong bg-surface-sunken' : 'border-line-subtle',
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-fg">{product.name}</p>
                          <label className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted">
                            <input
                              type="checkbox"
                              checked={override.logo}
                              onChange={(e) => setOverride(product.id, { logo: e.target.checked })}
                            />
                            ภาพนี้เป็นโลโก้ (อนุญาตให้ใส่กรอบ)
                          </label>
                        </div>
                        <select
                          className={inputClass}
                          value={override.mode}
                          onChange={(e) =>
                            setOverride(product.id, {
                              mode: e.target.value as ProductFrameOverride['mode'],
                            })
                          }
                        >
                          <option value="inherit">ใช้ธีมตามร้านค้า</option>
                          <option value="off">ไม่ใช้กรอบ</option>
                          <option value="preset">เลือกกรอบเฉพาะสินค้า</option>
                        </select>
                        <select
                          className={inputClass}
                          value={override.presetId ?? ''}
                          disabled={override.mode !== 'preset'}
                          onChange={(e) =>
                            setOverride(product.id, {
                              presetId: (e.target.value || null) as ProductFramePresetId | null,
                            })
                          }
                        >
                          <option value="">— เลือกธีม —</option>
                          {PRODUCT_FRAME_PRESET_IDS.map((id) => (
                            <option key={id} value={id}>
                              {presetLabel(id)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => clearOverride(product.id)}
                          disabled={!customised}
                          aria-label="ล้างค่าของสินค้านี้"
                          className="flex items-center justify-center rounded-lg border border-line px-3 text-fg-muted disabled:opacity-40"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </AdminShell>
  );
}
