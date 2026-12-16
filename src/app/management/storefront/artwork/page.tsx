'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  EditorFeedback, EditorField, EditorPage, EditorSaveButton, EditorSection, EditorState, EnableField, ImageField,
  PreviewFrame, type EditorSavePhase,
} from '@/components/admin/VisualEditor';
import { CategoryShowcase } from '@/components/home/CategoryShowcase';
import homeArt from '@/lib/homepageV2Art.json';
import { AnnouncementPopupBody } from '@/components/home/AnnouncementPopup';
import { adminFetch, adminJson } from '@/lib/adminSession';
import { MAX_IMAGE_BYTES } from '@/lib/imageValidation';
import {
  STOREFRONT_CONTENT_ENDPOINT,
  STOREFRONT_UPLOAD_ENDPOINT,
  type StorefrontContent,
} from '@/lib/storefrontContent';

interface CategoryOption {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

interface Settings {
  content: StorefrontContent;
  revision: string | null;
  categories: CategoryOption[];
  canWrite: boolean;
}

type Slot = 'hero' | 'promo' | 'popup' | `category:${string}`;

const FIELD = 'w-full min-w-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg';

function imageOf(content: StorefrontContent, slot: Slot): string | null {
  if (slot === 'hero') return content.heroImage;
  if (slot === 'promo') return content.promoImage;
  if (slot === 'popup') return content.popup.image;
  return content.categoryImages[slot.slice('category:'.length)] ?? null;
}

function withImage(content: StorefrontContent, slot: Slot, src: string | null): StorefrontContent {
  if (slot === 'hero') return { ...content, heroImage: src };
  if (slot === 'promo') return { ...content, promoImage: src };
  if (slot === 'popup') return { ...content, popup: { ...content.popup, image: src } };
  const id = slot.slice('category:'.length);
  const categoryImages = { ...content.categoryImages };
  if (src) categoryImages[id] = src;
  else delete categoryImages[id];
  return { ...content, categoryImages };
}

export default function StorefrontArtworkPage(): React.JSX.Element {
  const id = useId();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<StorefrontContent | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [phase, setPhase] = useState<EditorSavePhase>('idle');
  const [uploading, setUploading] = useState<Slot | null>(null);
  const [uploadError, setUploadError] = useState<{ slot: Slot; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const loadRequest = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadRequest.current?.abort();
    const request = new AbortController();
    loadRequest.current = request;
    setError(null);
    setPhase('idle');
    try {
      const next = await adminJson<Settings>(STOREFRONT_CONTENT_ENDPOINT, { signal: request.signal });
      if (request.signal.aborted) return;
      setSettings(next);
      setDraft(next.content);
      setCategoryId(next.categories[0]?.id ?? '');
    } catch {
      if (!request.signal.aborted) setError('อ่านการตั้งค่าภาพหน้าร้านไม่สำเร็จ');
    }
  }, []);

  useEffect(() => {
    void load();
    return () => loadRequest.current?.abort();
  }, [load]);

  const busy = Boolean(uploading) || phase === 'saving';

  async function request(path: string, init: RequestInit): Promise<Response> {
    const res = await adminFetch(path, init);
    if (!res.ok) {
      const payload = await res.json().catch(() => null) as { message?: string } | null;
      throw new Error(payload?.message || 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
    return res;
  }

  function update(transform: (previous: StorefrontContent) => StorefrontContent): void {
    setPhase('idle');
    setDraft((previous) => previous && transform(previous));
  }

  async function upload(slot: Slot, file: File): Promise<void> {
    if (busy || !settings?.canWrite) return;
    setUploadError(null);
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError({ slot, message: 'รูปภาพต้องไม่เกิน 5 MB' });
      return;
    }
    setUploading(slot);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await request(STOREFRONT_UPLOAD_ENDPOINT, { method: 'POST', body: form });
      const result = await res.json() as { path: string };
      update((previous) => withImage(previous, slot, result.path));
    } catch (error) {
      setUploadError({ slot, message: error instanceof Error ? error.message : 'อัปโหลดไม่สำเร็จ' });
    } finally {
      setUploading(null);
    }
  }

  async function save(): Promise<void> {
    if (!draft || !settings?.canWrite || busy) return;
    setPhase('saving');
    setError(null);
    try {
      const res = await request(STOREFRONT_CONTENT_ENDPOINT, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: draft, revision: settings.revision }),
      });
      const result = await res.json() as Pick<Settings, 'content' | 'revision'>;
      setDraft(result.content);
      setSettings({ ...settings, ...result });
      setPhase('saved');
    } catch (error) {
      setPhase('idle');
      setError(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ');
    }
  }

  const category = settings?.categories.find((item) => item.id === categoryId);

  function imageField(slot: Slot, label: string, guidance: string): React.JSX.Element | null {
    if (!draft) return null;
    const src = imageOf(draft, slot);
    const scene = slot === 'hero' || slot === 'promo' ? slot : null;
    const defaultScene = scene && homeArt[theme][`${scene}-${device}`].src;
    return (
      <div className="space-y-2">
        <p className="text-xs text-fg-muted">{guidance} · PNG, JPG, WebP · ไม่เกิน 5 MB</p>
        <ImageField
          label={label}
          value={src}
          alt={label}
          emptyLabel={slot === 'popup' ? 'ไม่มีรูปประกาศ' : 'ใช้ภาพเดิมของร้าน'}
          onFile={(file) => void upload(slot, file)}
          onRemove={() => {
            setUploadError(null);
            update((previous) => withImage(previous, slot, null));
          }}
          removeLabel={slot === 'popup' ? 'นำรูปออก' : 'คืนภาพเริ่มต้น'}
          disabled={!settings?.canWrite || busy}
          busy={uploading === slot}
          thumbnailClassName={device === 'mobile' ? 'w-28 !object-contain' : 'w-44 !object-contain'}
          aspectClassName={device === 'mobile' ? 'aspect-square' : 'aspect-[4/3]'}
        />
        {uploadError?.slot === slot && <EditorFeedback error={uploadError.message} />}
        {slot !== 'popup' && (
          <PreviewFrame label="ตัวอย่างการจัดวางภาพ" badge="preview">
            <div
              data-theme={theme}
              data-preview-device={device}
              className={`nk-type nk-artwork-preview mx-auto rounded-xl ${device === 'mobile' ? 'max-w-[320px]' : 'max-w-lg'}`}
            >
              {scene && defaultScene ? (
                <div className="relative isolate flex aspect-[2/1] items-center overflow-hidden rounded-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element -- approved artwork or validated local upload */}
                  <img
                    src={src ?? defaultScene}
                    alt=""
                    className={src
                      ? `absolute inset-y-0 h-full w-[46%] object-contain ${scene === 'hero' ? 'right-0' : 'left-0'}`
                      : 'absolute inset-0 size-full object-contain'}
                  />
                  {src && (
                    <span className={`relative w-1/2 p-3 text-sm font-bold ${scene === 'promo' ? 'ml-auto text-right' : ''}`}>
                      {scene === 'hero' ? 'น้องกะทิ แอพพรีเมียม' : 'หัวข้อโปรโมชัน'}
                    </span>
                  )}
                </div>
              ) : category && (
                <div inert>
                  <CategoryShowcase items={[{ ...category, bannerImage: src }]} />
                </div>
              )}
            </div>
          </PreviewFrame>
        )}
      </div>
    );
  }

  const popup = draft?.popup;

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'จัดการหน้าร้าน', href: '/management/storefront' }, { label: 'ภาพและป๊อปอัป' }]}>
      <EditorPage
        title="ภาพหน้าร้านและป๊อปอัป"
        description="เลือกภาพนิ่งแยกตามตำแหน่ง และตั้งค่าป๊อปอัปประกาศ"
        wide
        actions={<Link href="/management/storefront" className="text-sm font-semibold text-fg-brand hover:underline">กลับไปจัดการหน้าร้าน</Link>}
      >
        {!settings || !draft || !popup ? (
          <EditorState kind={error ? 'error' : 'loading'} {...(error ? { title: error, onRetry: () => void load() } : {})} />
        ) : (
          <>
            {settings.canWrite || <EditorFeedback note="บัญชีนี้ดูตัวอย่างได้เท่านั้น" />}
            <div className="flex flex-wrap items-end gap-3">
              <EditorField label="ขนาดตัวอย่าง" htmlFor={id + '-device'}>
                <select id={id + '-device'} className={FIELD} value={device} onChange={(e) => setDevice(e.target.value === 'mobile' ? 'mobile' : 'desktop')}>
                  <option value="desktop">เดสก์ท็อป</option>
                  <option value="mobile">มือถือ</option>
                </select>
              </EditorField>
              <EditorField label="ธีมตัวอย่าง" htmlFor={id + '-theme'}>
                <select id={id + '-theme'} className={FIELD} value={theme} onChange={(e) => setTheme(e.target.value === 'dark' ? 'dark' : 'light')}>
                  <option value="light">Cozy Day</option>
                  <option value="dark">Movie Night</option>
                </select>
              </EditorField>
            </div>
            <EditorSection title="ภาพแบนเนอร์หมวดหมู่" description="ภาพจะแสดงด้านข้างชื่อหมวดหมู่และจำนวนสินค้าจริง">
              {category ? (
                <>
                  <EditorField label="หมวดหมู่สินค้า" htmlFor={id + '-category'}>
                    <select id={id + '-category'} className={FIELD} value={categoryId} disabled={busy} onChange={(e) => setCategoryId(e.target.value)}>
                      {settings.categories.map((item) => (
                        <option key={item.id} value={item.id}>{item.name}{item.isActive ? '' : ' (ซ่อนอยู่)'}</option>
                      ))}
                    </select>
                  </EditorField>
                  {imageField(`category:${category.id}`, 'ภาพหมวดหมู่ ' + category.name, 'แนะนำ 600 × 700 พิกเซล พื้นหลังโปร่งใส')}
                </>
              ) : <p className="text-sm text-fg-muted">ยังไม่มีหมวดหมู่สินค้า</p>}
            </EditorSection>

            <EditorSection title="ภาพหลักหน้าแรก" description="ภาพนิ่งสำหรับโหมด Original และผู้ใช้ที่ลดการเคลื่อนไหว ส่วนโหมด Enhanced, Hyper Alive และ Extreme ใช้มาสคอตเคลื่อนไหวของร้าน">
              {imageField('hero', 'ภาพหลักหน้าแรก', 'แนะนำ 960 × 960 พิกเซล พื้นหลังโปร่งใส')}
            </EditorSection>

            <EditorSection title="ภาพแบนเนอร์โปรโมชัน" description="ใช้กับแบนเนอร์โปรโมชันเดิมเมื่อเปิดใช้งาน ชื่อและปุ่มจัดการจากหน้าแบนเนอร์โปรโมชัน">
              {imageField('promo', 'ภาพแบนเนอร์โปรโมชัน', 'แนะนำ 960 × 840 พิกเซล พื้นหลังโปร่งใส')}
            </EditorSection>

            <EditorSection title="ป๊อปอัปประกาศ" description="เมื่อเปิดใช้งาน ลูกค้าจะเห็นหนึ่งครั้งต่อเซสชันบนหน้าค้นหาสินค้าและหน้าร้านที่รองรับ">
              <fieldset disabled={!settings.canWrite || busy} className="space-y-3">
                <EnableField
                  checked={popup.enabled}
                  onChange={(enabled) => update((content) => ({ ...content, popup: { ...content.popup, enabled } }))}
                  label="แสดงป๊อปอัปประกาศ"
                  description="แสดงในหน้าแรก ค้นหา หมวดหมู่ และรายละเอียดสินค้า"
                  switchLabel="เปิดป๊อปอัปประกาศ"
                />
                {([
                  ['title', 'หัวข้อประกาศ', 100],
                  ['text', 'ข้อความประกาศ', 700],
                  ['imageAlt', 'คำอธิบายรูปประกาศ', 160],
                  ['actionLabel', 'ข้อความปุ่ม (ไม่บังคับ)', 40],
                  ['actionHref', 'ลิงก์ปลายทาง (ไม่บังคับ)', 512],
                ] as const).map(([key, label, limit]) => {
                  const control = {
                    id: id + '-' + key,
                    maxLength: limit,
                    value: popup[key],
                    className: FIELD,
                    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                      const value = event.target.value;
                      update((content) => ({ ...content, popup: { ...content.popup, [key]: value } }));
                    },
                  };
                  return (
                    <EditorField key={key} label={label} htmlFor={control.id}>
                      {key === 'text' ? <textarea {...control} rows={4} /> : <input {...control} />}
                    </EditorField>
                  );
                })}
              </fieldset>
              {imageField('popup', 'รูปประกาศ', 'แนะนำ 960 × 720 พิกเซล ควรอธิบายข้อมูลสำคัญในข้อความหรือคำอธิบายรูป')}
              <PreviewFrame label="ตัวอย่างป๊อปอัป" badge="preview">
                <div data-theme={theme} className={`nk-artwork-preview mx-auto space-y-3 rounded-2xl border border-line p-4 ${device === 'mobile' ? 'max-w-[320px]' : 'max-w-lg'}`}>
                  {popup.title || popup.text || popup.image ? (
                    <AnnouncementPopupBody popup={popup} preview />
                  ) : <p className="text-sm text-fg-muted">เพิ่มเนื้อหาเพื่อดูตัวอย่าง</p>}
                </div>
              </PreviewFrame>
              <EditorFeedback error={error} />
              <EditorSaveButton label="บันทึกภาพและป๊อปอัป" phase={phase} disabled={!settings.canWrite || busy} onSave={() => void save()} />
            </EditorSection>
          </>
        )}
      </EditorPage>
    </AdminShell>
  );
}
