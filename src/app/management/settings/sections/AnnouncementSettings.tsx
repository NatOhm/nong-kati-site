'use client';

import { useState, useEffect } from 'react';
import { Save, CheckCircle2 } from 'lucide-react';

import {
  EditorFeedback,
  EnableField,
  PreviewFrame,
} from '@/components/admin/VisualEditor';
import { adminFetch } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';

import { cn } from '@/utils/cn';

import { useSettingsSaver, type RegisterSaver, Section, Field } from '../shared';

// ─── Announcement Bar Settings ────────────────────────
export interface AnnouncementContent {
  message: string;
  href: string | null;
  enabled: boolean;
}

export function AnnouncementSettings({
  registerSaver,
}: {
  registerSaver: RegisterSaver;
}): React.JSX.Element {
  const [message, setMessage] = useState('');
  const [href, setHref] = useState('');
  const [enabled, setEnabled] = useState(true);
  /** Last loaded values — what the storefront renders right now. */
  const [baseline, setBaseline] = useState({ message: '', href: '', enabled: true });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/v1/admin/announcement')
      .then(async (r) => {
        if (!r.ok) throw new Error((await safeJson<{ error?: string }>(r)).error ?? `HTTP ${r.status}`);
        return r.json() as Promise<AnnouncementContent>;
      })
      .then((data) => {
        if (cancelled) return;
        setMessage(data.message);
        setHref(data.href ?? '');
        setEnabled(data.enabled);
        setBaseline({ message: data.message, href: data.href ?? '', enabled: data.enabled });
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const valuesRef = useSettingsSaver(registerSaver, { message, href, enabled }, saveToApi);

  async function saveToApi(): Promise<void> {
    const { message: m, href: h, enabled: en } = valuesRef.current;
    const res = await adminFetch('/api/v1/admin/announcement', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: m.trim(), href: h.trim() || null, enabled: en }),
    });
    if (!res.ok) {
      const data = await safeJson<{ error?: string }>(res);
      throw new Error(data.error ?? `HTTP ${res.status}`);
    }
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await saveToApi();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  const dirty =
    message !== baseline.message || href !== baseline.href || enabled !== baseline.enabled;

  return (
    <Section
      title="แถบประกาศหน้าเว็บ"
      subtitle="ข้อความที่แสดงในแถบด้านบนสุดของหน้าร้าน — บันทึกแล้วจะแสดงทุกหน้าทันที"
    >
      {loading ? (
        <p className="py-6 text-center text-sm text-fg-placeholder">กำลังโหลด…</p>
      ) : (
        <>
          <Field label="ข้อความประกาศ">
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="เช่น 🎉 โปรโมชั่นพิเศษ! HBO Max 7 วัน ลดเหลือ ฿25"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
            />
          </Field>
          <Field label="ลิงก์ (ไม่บังคับ) — เช่น /product/hbo-max-7-4k-4">
            <input
              value={href}
              onChange={(e) => setHref(e.target.value)}
              placeholder="/product/..."
              className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 font-mono text-sm text-fg placeholder:text-clay-400 focus:ring-2 focus:ring-peach-500"
            />
          </Field>
          <EnableField
            label="แสดงแถบประกาศ"
            description="ปิดเพื่อซ่อนแถบทั้งหมดชั่วคราว — ข้อความที่บันทึกไว้ยังอยู่"
            checked={enabled}
            onChange={setEnabled}
            switchLabel="แสดงแถบประกาศหน้าเว็บ"
          />

          <PreviewFrame
            label="ตัวอย่างแถบประกาศ"
            badge={enabled ? (dirty ? 'edited' : 'live') : 'preview'}
            note={
              enabled
                ? dirty
                  ? 'ยังไม่บันทึก — หน้าร้านยังแสดงข้อความเดิม'
                  : 'ตรงกับแถบที่หน้าร้านแสดงตอนนี้'
                : 'ปิดอยู่ — ตัวอย่างนี้จะไม่แสดงบนหน้าร้าน'
            }
          >
            <div
              className={cn(
                'rounded-lg bg-gradient-to-r from-peach-400 via-peach-300 to-peach-400 px-4 py-2 text-center',
                !enabled && 'opacity-50',
              )}
            >
              <p className="text-sm font-medium text-fg">
                {message || <span className="opacity-60">(ข้อความว่าง)</span>}
                {href && (
                  <>
                    {' — '}
                    <span className="font-bold underline">กดซื้อเลย!</span>
                  </>
                )}
              </p>
            </div>
          </PreviewFrame>

          <EditorFeedback error={error} />

          <div className="flex justify-end">
            <button
              onClick={handleSave}
              disabled={saving || loading}
              className="flex items-center gap-2 rounded-lg bg-peach-500 px-4 py-2 text-sm font-semibold text-fg transition-colors hover:bg-peach-400 disabled:opacity-50"
            >
              {saved ? <CheckCircle2 size={14} /> : <Save size={14} />}
              {saving ? 'กำลังบันทึก…' : saved ? 'บันทึกแล้ว!' : 'บันทึกประกาศ'}
            </button>
          </div>
        </>
      )}
    </Section>
  );
}
