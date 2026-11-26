'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Toggle } from '@/components/ui/Toggle';
import { adminJson } from '@/lib/adminSession';
import {
  DEFAULT_PROMO_BANNER,
  PROMO_BODY_MAX,
  PROMO_CTA_LABEL_MAX,
  PROMO_HEADLINE_MAX,
  type PromoBannerSettings,
  type PromoBannerTone,
} from '@/lib/promoBanner';
import { cn } from '@/utils/cn';

const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500 disabled:opacity-60';

/**
 * Promotional banner editor (D16). One settings row (`promoBanner`), the same
 * settings:read/write guard as its trust-badge sibling, and no save path of
 * its own — the API normalizes and refuses an enabled banner with no headline.
 */
export default function AdminPromoBannerPage(): React.JSX.Element {
  const [form, setForm] = useState<PromoBannerSettings>({ ...DEFAULT_PROMO_BANNER });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminJson<PromoBannerSettings>('/api/v1/admin/settings/promo-banner');
      setForm({ ...DEFAULT_PROMO_BANNER, ...data });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function set<K extends keyof PromoBannerSettings>(key: K, value: PromoBannerSettings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const canSave = !loading && !saving && (!form.enabled || form.headline.trim().length > 0);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await adminJson('/api/v1/admin/settings/promo-banner', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: form.enabled,
          headline: form.headline.trim(),
          body: form.body.trim(),
          ctaLabel: form.ctaLabel.trim(),
          ctaHref: form.ctaHref.trim(),
          tone: form.tone,
        }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      await load();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ';
      setError(message === 'HEADLINE_REQUIRED' ? 'ต้องกรอกหัวข้อก่อนเปิดแบนเนอร์' : message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      staffRole="super_admin"
      breadcrumbs={[
        { label: 'ตั้งค่า', href: '/management/settings' },
        { label: 'แบนเนอร์โปรโมชัน' },
      ]}
    >
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-fg">แบนเนอร์โปรโมชัน</h1>
            <p className="mt-1 text-sm text-fg-placeholder">
              แบนเนอร์ช่วงล่างของหน้าแรก — ปิดไว้เป็นค่าเริ่มต้น ปิดแล้วไม่เหลือช่องว่างบนหน้าเว็บ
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
            {saving ? 'กำลังบันทึก…' : saved ? 'บันทึกแล้ว!' : 'บันทึกแบนเนอร์'}
          </button>
        </div>

        {error && (
          <div className="border-error bg-error flex items-center gap-2 rounded-lg border px-4 py-3 text-sm text-fg-error">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-4 rounded-xl border border-line-subtle bg-surface px-4 py-3">
          <div>
            <p className="text-sm font-medium text-fg">แสดงแบนเนอร์ในหน้าแรก</p>
            <p className="mt-0.5 text-xs text-fg-placeholder">
              เปิดแล้วต้องมีหัวข้อ — รูปภาพใช้ Sleeping V2 ที่อนุมัติแล้วเสมอ
            </p>
          </div>
          <Toggle
            checked={form.enabled}
            onChange={(v) => set('enabled', v)}
            label="แสดงแบนเนอร์โปรโมชันในหน้าแรก"
            disabled={loading || saving}
          />
        </div>

        <div className="space-y-5 rounded-xl border border-line-subtle bg-surface p-6">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">
              หัวข้อ (จำเป็นเมื่อเปิด)
            </label>
            <input
              type="text"
              value={form.headline}
              onChange={(e) => set('headline', e.target.value)}
              maxLength={PROMO_HEADLINE_MAX}
              disabled={loading || saving}
              placeholder="เช่น ข้อความโปรโมชันที่อนุมัติแล้ว"
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">
              ข้อความประกอบ (ไม่บังคับ)
            </label>
            <textarea
              value={form.body}
              onChange={(e) => set('body', e.target.value)}
              maxLength={PROMO_BODY_MAX}
              rows={3}
              disabled={loading || saving}
              className={inputClass}
            />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-fg-muted">
                ข้อความปุ่ม (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={form.ctaLabel}
                onChange={(e) => set('ctaLabel', e.target.value)}
                maxLength={PROMO_CTA_LABEL_MAX}
                disabled={loading || saving}
                placeholder="เช่น ช้อปเลย"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-fg-muted">
                ปลายทางปุ่ม (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={form.ctaHref}
                onChange={(e) => set('ctaHref', e.target.value)}
                disabled={loading || saving}
                placeholder="/search หรือ https://…"
                className={inputClass}
              />
            </div>
          </div>
          <p className="text-xs text-fg-placeholder">
            ปุ่มจะแสดงเมื่อมีทั้งข้อความและปลายทางที่ถูกต้อง — ปลายทางภายในต้องขึ้นต้นด้วย “/”
            และลิงก์ภายนอกต้องเป็น http(s) เท่านั้น
          </p>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-fg-muted">โทนพื้นหลัง</label>
            <select
              value={form.tone}
              onChange={(e) => set('tone', e.target.value as PromoBannerTone)}
              disabled={loading || saving}
              className={inputClass}
            >
              <option value="coral">คอรัล (ค่าเริ่มต้น)</option>
              <option value="peach">พีช</option>
            </select>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
