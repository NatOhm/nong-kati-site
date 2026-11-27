'use client';

import { useCallback, useEffect, useState } from 'react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  EditorFeedback,
  EditorField,
  EditorPage,
  EditorSaveButton,
  EditorSection,
  ImageField,
  PreviewChip,
  PreviewFrame,
  type EditorSavePhase,
} from '@/components/admin/VisualEditor';
import { adminJson } from '@/lib/adminSession';
import {
  DEFAULT_OG_SHARE,
  OG_SHARE_CHANNEL_MAX,
  OG_SHARE_HEADING_MAX,
  OG_SHARE_META_DESC_MAX,
  OG_SHARE_META_TITLE_MAX,
  OG_SHARE_PILL_MAX,
  type OgShareSettings,
} from '@/lib/ogShareSettings';
import { cn } from '@/utils/cn';

type FieldKey = Exclude<keyof OgShareSettings, 'imageUrl'>;

interface FieldSpec {
  key: FieldKey;
  label: string;
  hint: string;
  max: number;
}

/** Left side of the card — headline, brand chips, trust pills. */
const CARD_FIELDS: FieldSpec[] = [
  { key: 'headingLine1', label: 'หัวข้อบรรทัดที่ 1', hint: 'เช่น แอคดูหนัง ซีรีส์', max: OG_SHARE_HEADING_MAX },
  { key: 'headingLine2', label: 'หัวข้อบรรทัดที่ 2', hint: 'เช่น ส่งถึงอีเมลทันที', max: OG_SHARE_HEADING_MAX },
  { key: 'channels', label: 'รายชื่อแอป (คั่นด้วย ·)', hint: 'เช่น Netflix · Spotify · YouTube', max: OG_SHARE_CHANNEL_MAX },
  { key: 'pill1', label: 'ป้ายที่ 1 (สีส้ม)', hint: 'เช่น โอนเงิน · ตรวจสลิป', max: OG_SHARE_PILL_MAX },
  { key: 'pill2', label: 'ป้ายที่ 2 (สีน้ำตาล)', hint: 'เช่น ส่งโค้ดทันที', max: OG_SHARE_PILL_MAX },
];

/** What LINE/Facebook/Discord show under the link (and what Google quotes). */
const META_FIELDS: FieldSpec[] = [
  { key: 'ogTitle', label: 'หัวข้อตอนแชร์ (og:title)', hint: 'ขึ้นต้นด้วยชื่อร้าน เช่น Nong-Kati — …', max: OG_SHARE_META_TITLE_MAX },
  { key: 'ogDescription', label: 'คำอธิบายตอนแชร์ (og:description)', hint: 'ประโยคขายของ 1 บรรทัด ใต้หัวข้อ', max: OG_SHARE_META_DESC_MAX },
];

function FieldRow({
  spec,
  value,
  disabled,
  onChange,
}: {
  spec: FieldSpec;
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}): React.JSX.Element {
  return (
    <EditorField
      label={spec.label}
      hint={spec.hint}
      htmlFor={`og-${spec.key}`}
      counter={`${value.length}/${spec.max}`}
    >
      <input
        id={`og-${spec.key}`}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={spec.max}
        disabled={disabled}
        placeholder={spec.hint}
        className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500 disabled:opacity-60"
      />
    </EditorField>
  );
}

export default function OgSharePage(): React.JSX.Element {
  const [form, setForm] = useState<OgShareSettings>({ ...DEFAULT_OG_SHARE });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Last loaded values — what the share card shows right now. */
  const [baseline, setBaseline] = useState<OgShareSettings>({ ...DEFAULT_OG_SHARE });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminJson<OgShareSettings>('/api/v1/admin/settings/og-share');
      setForm({ ...DEFAULT_OG_SHARE, ...data });
      setBaseline({ ...DEFAULT_OG_SHARE, ...data });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setField = (key: FieldKey, value: string): void => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const persist = (next: OgShareSettings): Promise<unknown> =>
    adminJson('/api/v1/admin/settings/og-share', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });

  async function handleSave(): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      await persist(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  /** The picture saves immediately — an image op, not part of the text save. */
  async function uploadCard(file: File): Promise<void> {
    setUploading(true);
    setError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'));
        reader.readAsDataURL(file);
      });
      const up = await adminJson<{ path: string }>('/api/v1/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, filename: file.name }),
      });
      const next: OgShareSettings = { ...form, imageUrl: up.path };
      await persist(next);
      setForm(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'อัปโหลดรูปการ์ดไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }

  async function removeCard(): Promise<void> {
    setUploading(true);
    setError(null);
    try {
      const next: OgShareSettings = { ...form, imageUrl: null };
      await persist(next);
      setForm(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ลบรูปการ์ดไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }

  const disabled = loading || saving;
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const phase: EditorSavePhase = saving ? 'saving' : saved ? 'saved' : 'idle';

  return (
    <AdminShell
      staffRole="super_admin"
      breadcrumbs={[
        { label: 'ตั้งค่า', href: '/management/settings' },
        { label: 'รูปแชร์ลิงก์ (OG)' },
      ]}
    >
      <EditorPage
        title="รูปแชร์ลิงก์ (OG)"
        description="การ์ดตอนแปะลิงก์ใน LINE / Facebook / Discord และหัวข้อตอนแชร์หน้าแรก — แก้แล้วบันทึก ใช้ทันที"
        actions={
          <EditorSaveButton
            onSave={() => void handleSave()}
            phase={phase}
            disabled={disabled}
            label="บันทึก"
          />
        }
      >
        <EditorFeedback error={error} onRetry={() => void load()} />

        {loading ? (
          <div className="space-y-4" aria-busy="true" aria-live="polite">
            <span className="sr-only">กำลังโหลดการตั้งค่ารูปแชร์ลิงก์…</span>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : (
          <>
            <EditorSection
              title="รูปการ์ด"
              description="แนะนำ 1200×630 px (PNG/JPG/WebP สูงสุด 5MB) — เว้นว่างไว้ = ใช้การ์ดที่ระบบวาดให้"
              badge={<PreviewChip badge={form.imageUrl ? 'live' : 'preview'} />}
            >
              <ImageField
                label="รูปการ์ดที่ใช้แชร์ลิงก์"
                value={form.imageUrl}
                alt="รูปการ์ดที่ใช้อยู่"
                emptyLabel="ยังไม่ได้อัปโหลด"
                onFile={(file) => void uploadCard(file)}
                onRemove={() => void removeCard()}
                removeLabel="ใช้การ์ดที่ระบบวาด"
                uploadLabel="อัปโหลดรูปการ์ด"
                replaceLabel="เปลี่ยนรูป"
                busy={uploading}
                disabled={loading}
                accept="image/png,image/jpeg,image/webp"
              />
              <p className="text-xs text-fg-placeholder">
                รูปบันทึกทันทีเมื่ออัปโหลด — เป็น image op แยกจากปุ่ม “บันทึก” ของข้อความ
              </p>
            </EditorSection>

            {/* Live preview — text-only mock of the 1200×630 card, not a screenshot. */}
            <PreviewFrame
              label="ตัวอย่างการ์ด"
              badge={dirty ? 'edited' : 'live'}
              note={
                dirty
                  ? 'ข้อความที่เห็นยังไม่บันทึก — การ์ดจริงที่ LINE/Facebook เห็นคือรูปที่อัปโหลดไว้หรือการ์ดที่ระบบวาด'
                  : 'ข้อความตรงกับค่าที่บันทึกไว้ — การ์ดจริงคือรูปที่อัปโหลดไว้หรือการ์ดที่ระบบวาด'
              }
            >
              <div
                aria-hidden="true"
                className="overflow-hidden rounded-lg p-6"
                style={{
                  background: 'linear-gradient(135deg, #FFF7ED 0%, #FFE8D0 48%, #FDBA74 100%)',
                }}
              >
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9A3412]">
                  ตัวอย่างการ์ด
                </p>
                <p className="mt-3 text-2xl font-bold leading-tight text-[#431407]">
                  {form.headingLine1}
                  <br />
                  {form.headingLine2}
                </p>
                <p className="mt-2 text-sm font-medium text-[#9A3412]">{form.channels}</p>
                <div className="mt-3 flex gap-2">
                  <span className="rounded-full bg-[#EA580C] px-4 py-1.5 text-xs font-semibold text-white">
                    {form.pill1}
                  </span>
                  <span className="rounded-full bg-[#4E3820] px-4 py-1.5 text-xs font-semibold text-[#FFEDD5]">
                    {form.pill2}
                  </span>
                </div>
              </div>
            </PreviewFrame>

            <EditorSection
              title="ข้อความในการ์ด"
              description="เว้นว่าง = ใช้ข้อความเริ่มต้นเดิม"
            >
              <div className="space-y-4">
                {CARD_FIELDS.map((spec) => (
                <FieldRow
                  key={spec.key}
                  spec={spec}
                  value={form[spec.key]}
                  disabled={disabled}
                    onChange={(v) => setField(spec.key, v)}
                  />
                ))}
              </div>
            </EditorSection>

            <EditorSection
              title="รายละเอียดตอนแชร์ลิงก์หน้าแรก"
              description="ขึ้นใน LINE / Facebook / Discord และค้นหา Google — เว้นว่าง = ใช้ข้อความเริ่มต้นเดิม"
            >
              <div className="space-y-4">
                {META_FIELDS.map((spec) => (
                  <FieldRow
                    key={spec.key}
                    spec={spec}
                    value={form[spec.key]}
                    disabled={disabled}
                    onChange={(v) => setField(spec.key, v)}
                  />
                ))}
              </div>
            </EditorSection>

            <p className="text-xs text-fg-placeholder">
              ตัวอย่างด้านบนเป็นข้อความล้วน — การ์ดจริงที่ LINE/Facebook เห็นคือรูปการ์ดที่อัปโหลดไว้
              (หรือการ์ดที่ระบบวาดให้เมื่อยังไม่ได้อัปโหลด)
            </p>
          </>
        )}
      </EditorPage>
    </AdminShell>
  );
}
