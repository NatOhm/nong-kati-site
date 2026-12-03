'use client';

import { useCallback, useEffect, useState } from 'react';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  EditorFeedback,
  EditorField,
  EditorPage,
  EditorSaveButton,
  EditorSection,
  EnableField,
  PreviewFrame,
  type EditorSavePhase,
} from '@/components/admin/VisualEditor';
import { adminJson } from '@/lib/adminSession';
import { checkCtaDestination } from '@/lib/storefrontRoutes';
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
 *
 * T04: the page now uses the shared visual-editor surface. Save body, the
 * enabled-without-headline refusal and every field stay exactly as before.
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
  const phase: EditorSavePhase = saving ? 'saving' : saved ? 'saved' : 'idle';
  // Warn, never block: an unknown internal path still saves (the shop may add
  // that page), but the editor says the link answers 404 today instead of
  // letting the mistake reach the storefront.
  const ctaCheck = checkCtaDestination(form.ctaHref);
  const ctaWarning =
    form.ctaLabel.trim().length > 0 && ctaCheck.kind === 'unknown'
      ? `ปลายทาง “${ctaCheck.path}” ไม่ใช่หน้าที่มีอยู่ในร้านค้านี้ — บันทึกได้ แต่ปุ่มจะตอบ 404 จนกว่าหน้านั้นจะมีจริง (หน้าโปรโมชันของแอดมินคือ /management/promotions)`
      : null;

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
      <EditorPage
        title="แบนเนอร์โปรโมชัน"
        description="แบนเนอร์ช่วงล่างของหน้าแรก — ปิดไว้เป็นค่าเริ่มต้น ปิดแล้วไม่เหลือช่องว่างบนหน้าเว็บ"
        actions={
          <EditorSaveButton
            onSave={() => void handleSave()}
            phase={phase}
            disabled={!canSave}
            label="บันทึกแบนเนอร์"
          />
        }
      >
        <EditorFeedback error={error} onRetry={() => void load()} />

        {loading ? (
          <EditorSection title="การตั้งค่าแบนเนอร์">
            <p className="py-8 text-center text-sm text-fg-placeholder">กำลังโหลด…</p>
          </EditorSection>
        ) : (
          <>
            <EnableField
              label="แสดงแบนเนอร์ในหน้าแรก"
              description="เปิดแล้วต้องมีหัวข้อ — รูปภาพใช้ Sleeping V2 ที่อนุมัติแล้วเสมอ"
              checked={form.enabled}
              onChange={(v) => set('enabled', v)}
              disabled={saving}
              switchLabel="แสดงแบนเนอร์โปรโมชันในหน้าแรก"
            />

            <EditorSection
              title="ข้อความบนแบนเนอร์"
              description="ทุกช่องบันทึกพร้อมกันด้วยปุ่มด้านบน — ไม่มีช่องใดบันทึกเองทันที"
              badge={
                <span className="rounded-full border border-line bg-surface-sunken px-2 py-0.5 text-[11px] text-fg-muted">
                  {form.enabled ? 'เปิดใช้งาน' : 'ปิดอยู่'}
                </span>
              }
            >
              <EditorField
                label="หัวข้อ (จำเป็นเมื่อเปิด)"
                counter={`${form.headline.length}/${PROMO_HEADLINE_MAX}`}
              >
                <input
                  type="text"
                  value={form.headline}
                  onChange={(e) => set('headline', e.target.value)}
                  maxLength={PROMO_HEADLINE_MAX}
                  disabled={saving}
                  placeholder="เช่น ข้อความโปรโมชันที่อนุมัติแล้ว"
                  className={inputClass}
                />
              </EditorField>

              <EditorField
                label="ข้อความประกอบ (ไม่บังคับ)"
                counter={`${form.body.length}/${PROMO_BODY_MAX}`}
              >
                <textarea
                  value={form.body}
                  onChange={(e) => set('body', e.target.value)}
                  maxLength={PROMO_BODY_MAX}
                  rows={3}
                  disabled={saving}
                  className={inputClass}
                />
              </EditorField>

              <div className="grid gap-4 md:grid-cols-2">
                <EditorField
                  label="ข้อความปุ่ม (ไม่บังคับ)"
                  counter={`${form.ctaLabel.length}/${PROMO_CTA_LABEL_MAX}`}
                >
                  <input
                    type="text"
                    value={form.ctaLabel}
                    onChange={(e) => set('ctaLabel', e.target.value)}
                    maxLength={PROMO_CTA_LABEL_MAX}
                    disabled={saving}
                    placeholder="เช่น ช้อปเลย"
                    className={inputClass}
                  />
                </EditorField>
                <EditorField label="ปลายทางปุ่ม (ไม่บังคับ)">
                  <input
                    type="text"
                    value={form.ctaHref}
                    onChange={(e) => set('ctaHref', e.target.value)}
                    disabled={saving}
                    placeholder="/search หรือ https://…"
                    className={inputClass}
                  />
                </EditorField>
              </div>

              {ctaWarning && (
                <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  {ctaWarning}
                </p>
              )}

              <p className="text-xs text-fg-placeholder">
                ปุ่มจะแสดงเมื่อมีทั้งข้อความและปลายทางที่ถูกต้อง — ปลายทางภายในต้องขึ้นต้นด้วย “/”
                และลิงก์ภายนอกต้องเป็น http(s) เท่านั้น
              </p>

              <EditorField label="โทนพื้นหลัง">
                <select
                  value={form.tone}
                  onChange={(e) => set('tone', e.target.value as PromoBannerTone)}
                  disabled={saving}
                  className={inputClass}
                >
                  <option value="coral">คอรัล (ค่าเริ่มต้น)</option>
                  <option value="peach">พีช</option>
                </select>
              </EditorField>
            </EditorSection>

            <PreviewFrame
              label="ตัวอย่างแบนเนอร์"
              badge={form.enabled ? 'edited' : 'preview'}
              note="ตัวอย่างนี้แสดงเฉพาะข้อความและโทนสี — รูปประกอบจริงบนหน้าแรกคือ Sleeping V2 ที่อนุมัติแล้ว"
            >
              <div
                className={cn(
                  'rounded-xl border px-4 py-5 text-fg',
                  form.tone === 'coral'
                    ? 'border-coral-300 bg-surface'
                    : 'border-peach-300 bg-peach-500/10',
                )}
              >
                <p className="text-base font-bold">
                  {form.headline || (
                    <span className="font-normal text-fg-placeholder">(ยังไม่ได้กรอกหัวข้อ)</span>
                  )}
                </p>
                {form.body && <p className="mt-1 text-sm text-fg-secondary">{form.body}</p>}
                {form.ctaLabel && form.ctaHref && (
                  <span className="mt-3 inline-block rounded-lg bg-surface-brand px-4 py-1.5 text-sm font-semibold text-fg-inverse">
                    {form.ctaLabel}
                  </span>
                )}
              </div>
            </PreviewFrame>
          </>
        )}
      </EditorPage>
    </AdminShell>
  );
}
