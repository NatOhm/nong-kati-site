'use client';

/**
 * Admin 3.0 — จัดการหน้าร้าน (Phase 06).
 *
 * One workspace over the storefront capabilities that already exist, in the
 * approved V2 order:
 *   1. แบนเนอร์และประกาศ   — announcement bar, homepage carousel, promo banner
 *   2. หน้าตาร้านค้า        — theme + animation, product frames
 *   3. เนื้อหาที่ลูกค้าเห็น  — FAQ, trust badges, share card (OG), patch notes
 *
 * Read-only: every value comes from the existing settings endpoints and every
 * editor link goes to the screen that already owns the save handler. This page
 * does not change the customer storefront and does not integrate the separate
 * Living Hero prototype.
 *
 * Each card states the same four facts the task requires: what the setting
 * controls, where the customer sees it, whether it is enabled now, and what
 * happens when an administrator saves or disables it.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CheckCircle2,
  Image as ImageIcon,
  Info,
  LayoutTemplate,
  Megaphone,
  RefreshCw,
  Share2,
  Sparkles,
  Star,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  Admin3Button,
  Admin3ErrorState,
  Admin3LoadingState,
  Admin3PageHeader,
  Admin3PermissionNote,
  Admin3Status,
} from '@/components/admin3/shared';
import { adminJson } from '@/lib/adminSession';
import { cn } from '@/utils/cn';

interface Announcement {
  message: string;
  href: string | null;
  enabled: boolean;
}

interface PromoBanner {
  enabled: boolean;
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  tone: 'coral' | 'peach';
}

interface HeroSlide {
  id: string;
  imageUrl: string | null;
  label: string | null;
  isActive: boolean;
}

interface ProductFrames {
  enabled: boolean;
  defaultPresetId: string;
  activation: 'default' | 'manual' | 'scheduled';
  schedules: unknown[];
  overrides: Record<string, unknown>;
}

interface Appearance {
  accent?: string | null;
  speed?: string;
  mascotUrl?: string | null;
}

interface Faq {
  enabled: boolean;
  items: { question: string }[];
}

interface TrustBadges {
  enabled: boolean;
  title: string;
  items: { title: string }[];
}

interface OgShare {
  headingLine1: string;
  headingLine2: string;
  channels: string;
  ogTitle: string;
  ogDescription: string;
  imageUrl: string | null;
}

interface Loaded {
  announcement: Announcement | null;
  promoBanner: PromoBanner | null;
  hero: HeroSlide[];
  frames: ProductFrames | null;
  appearance: Appearance | null;
  faq: Faq | null;
  trust: TrustBadges | null;
  og: OgShare | null;
}

const SPEED_LABEL: Record<string, string> = {
  slow: 'ช้า',
  normal: 'ปกติ',
  fast: 'เร็ว',
  off: 'ปิดแอนิเมชัน',
};

const ACTIVATION_LABEL: Record<ProductFrames['activation'], string> = {
  default: 'ใช้กรอบเริ่มต้น',
  manual: 'ใช้กรอบที่เลือกไว้',
  scheduled: 'ตามตารางเวลา',
};

/** One storefront setting, with the four facts and a preview slot. */
function SettingCard({
  icon: Icon,
  title,
  href,
  status,
  controls,
  location,
  onSave,
  detail,
  preview,
}: {
  icon: typeof Megaphone;
  title: string;
  href: string;
  status: { on: boolean; label: string };
  controls: string;
  location: string;
  onSave: string;
  detail?: string | undefined;
  preview?: React.ReactNode | undefined;
}): React.JSX.Element {
  return (
    <article className="flex flex-col rounded-[12px] border border-line-subtle bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold text-fg">
          <Icon size={16} className="shrink-0 text-fg-brand" aria-hidden="true" />
          {title}
        </h3>
        <Admin3Status
          tone={status.on ? 'success' : 'neutral'}
          label={status.label}
        />
      </div>

      <dl className="mt-3 space-y-2 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.03em] text-fg-placeholder">
            ควบคุมอะไร
          </dt>
          <dd className="text-fg-secondary">{controls}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.03em] text-fg-placeholder">
            ลูกค้าเห็นที่ไหน
          </dt>
          <dd className="text-fg-secondary">{location}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.03em] text-fg-placeholder">
            เมื่อบันทึกหรือปิด
          </dt>
          <dd className="text-fg-secondary">{onSave}</dd>
        </div>
      </dl>

      {detail && <p className="mt-2 text-xs text-fg-muted">{detail}</p>}
      {preview && <div className="mt-3">{preview}</div>}

      <div className="mt-auto pt-3">
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-sm font-semibold text-fg-brand hover:underline"
        >
          เปิดหน้าจอตั้งค่า <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

function SectionHeading({
  id,
  title,
  description,
}: {
  id: string;
  title: string;
  description: string;
}): React.JSX.Element {
  return (
    <div>
      <h2 id={id} className="text-lg font-semibold text-fg">
        {title}
      </h2>
      <p className="mt-0.5 text-sm text-fg-muted">{description}</p>
    </div>
  );
}

export default function AdminStorefrontPage(): React.JSX.Element {
  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErrors([]);
    const problems: string[] = [];

    async function get<T>(path: string, label: string): Promise<T | null> {
      try {
        return await adminJson<T>(path);
      } catch (e) {
        const message = e instanceof Error ? e.message : '';
        problems.push(
          message === 'FORBIDDEN' || message === 'INSUFFICIENT_PERMISSIONS'
            ? `ไม่มีสิทธิ์อ่าน${label}`
            : `อ่าน${label}ไม่สำเร็จ`,
        );
        return null;
      }
    }

    const [announcement, promoBanner, hero, frames, appearance, faq, trust, og] = await Promise.all([
      get<Announcement>('/api/v1/admin/announcement', 'แถบประกาศ'),
      get<PromoBanner>('/api/v1/admin/settings/promo-banner', 'แบนเนอร์โปรโมชัน'),
      get<{ slides: HeroSlide[] }>('/api/v1/admin/hero-slides', 'สไลด์หน้าแรก'),
      get<ProductFrames>('/api/v1/admin/settings/product-frames', 'กรอบรูปสินค้า'),
      get<Appearance>('/api/v1/admin/settings/appearance', 'ธีมและแอนิเมชัน'),
      get<Faq>('/api/v1/admin/settings/faq', 'คำถามที่พบบ่อย'),
      get<TrustBadges>('/api/v1/admin/settings/trust-badges', 'ป้ายความน่าเชื่อถือ'),
      get<OgShare>('/api/v1/admin/settings/og-share', 'รูปแชร์ลิงก์'),
    ]);

    setData({
      announcement,
      promoBanner,
      hero: hero?.slides ?? [],
      frames,
      appearance,
      faq,
      trust,
      og,
    });
    setErrors([...new Set(problems)]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeSlides = data?.hero.filter((slide) => slide.isActive).length ?? 0;
  const faqCount = data?.faq?.items.length ?? 0;
  const trustCount = data?.trust?.items.length ?? 0;

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'จัดการหน้าร้าน' }]}>
      <div className="space-y-[15px]">
        <Admin3PageHeader
          eyebrow="จัดการหน้าร้าน"
          title="จัดการหน้าร้าน"
          description="ทุกอย่างที่ลูกค้าเห็นบนหน้าร้าน — เปิดหน้าจอเดิมของแต่ละส่วนเพื่อแก้ไข หน้านี้เป็นแผนที่และสถานะปัจจุบัน ไม่ได้แก้หน้าร้านโดยตรง"
          actions={
            <Admin3Button size="sm" onClick={() => void load()} loading={loading}>
              <RefreshCw size={14} aria-hidden="true" /> รีเฟรช
            </Admin3Button>
          }
        />

        <div className="flex items-start gap-2 rounded-[12px] border border-line-subtle bg-surface-sunken px-4 py-3 text-sm text-fg-secondary">
          <Info size={16} className="mt-0.5 shrink-0 text-fg-brand" aria-hidden="true" />
          <p>
            หน้านี้ไม่ใช่หน้าตั้งค่าใหม่ — ปุ่มในแต่ละการ์ดเปิดหน้าจอที่รองรับการบันทึกอยู่แล้ว
            และทุกการเปลี่ยนแปลงยังต้องผ่านสิทธิ์ <code>settings:write</code> ที่เซิร์ฟเวอร์
          </p>
        </div>

        {errors.length > 0 && (
          <Admin3ErrorState
            title="อ่านการตั้งค่าบางส่วนไม่สำเร็จ"
            message={errors.join(' · ')}
            onRetry={() => void load()}
          />
        )}

        {loading && !data ? (
          <Admin3LoadingState label="กำลังโหลดการตั้งค่าหน้าร้าน" rows={5} />
        ) : (
          data && (
            <>
              {/* 1. Banners and announcements */}
              <section aria-labelledby="storefront-banners" className="space-y-3">
                <SectionHeading
                  id="storefront-banners"
                  title="แบนเนอร์และประกาศ"
                  description="ข้อความและภาพที่อยู่ด้านบนของหน้าร้าน"
                />
                <div className="grid gap-3 lg:grid-cols-2">
                  <SettingCard
                    icon={Megaphone}
                    title="แถบประกาศหน้าเว็บ"
                    href="/management/settings?tab=announcement"
                    status={{
                      on: Boolean(data.announcement?.enabled),
                      label: data.announcement ? (data.announcement.enabled ? 'เปิดอยู่' : 'ปิดอยู่') : 'ไม่มีข้อมูล',
                    }}
                    controls="ข้อความสั้นและลิงก์ปลายทางบนแถบด้านบนสุดของทุกหน้า"
                    location="ด้านบนสุดของหน้าร้าน ทุกหน้า"
                    onSave="บันทึกแล้วมีผลทันทีกับทุกหน้า — ปิดแล้วซ่อนทั้งแถบ แต่ข้อความที่บันทึกไว้ยังอยู่"
                    preview={
                      <div
                        className={cn(
                          'truncate rounded-lg bg-gradient-to-r from-peach-400 via-peach-300 to-peach-400 px-3 py-2 text-center text-xs font-medium text-fg',
                          !data.announcement?.enabled && 'opacity-50',
                        )}
                      >
                        {data.announcement?.message || '(ยังไม่มีข้อความประกาศ)'}
                      </div>
                    }
                  />

                  <SettingCard
                    icon={ImageIcon}
                    title="แบนเนอร์หน้าแรก (Carousel)"
                    href="/management/settings?tab=banner"
                    status={{
                      on: activeSlides > 0,
                      label: `${activeSlides} สไลด์ที่แสดง`,
                    }}
                    controls="ภาพหรือข้อความโปรโมชัน เลื่อนลำดับ และลิงก์เมื่อกดภาพ"
                    location="ส่วนบนของหน้าแรก"
                    onSave="แต่ละสไลด์บันทึกเองทันที — ปิดสไลด์แล้วซ่อนจากหน้าแรกโดยไม่ลบภาพ"
                    detail={`ทั้งหมด ${data.hero.length} สไลด์ · เปิดใช้งาน ${activeSlides} สไลด์`}
                  />

                  <SettingCard
                    icon={Sparkles}
                    title="แบนเนอร์โปรโมชัน"
                    href="/management/promo-banner"
                    status={{
                      on: Boolean(data.promoBanner?.enabled),
                      label: data.promoBanner ? (data.promoBanner.enabled ? 'เปิดอยู่' : 'ปิดอยู่') : 'ไม่มีข้อมูล',
                    }}
                    controls="หัวข้อ ข้อความปุ่ม ปลายทางปุ่ม และโทนสีของแบนเนอร์ช่วงล่างหน้าแรก"
                    location="ช่วงล่างของหน้าแรก"
                    onSave="ปิดไว้เป็นค่าเริ่มต้น — เปิดแล้วต้องมีหัวข้อ และปิดแล้วไม่เหลือช่องว่างบนหน้าเว็บ"
                    preview={
                      <div
                        className={cn(
                          'rounded-lg border px-3 py-2 text-xs',
                          data.promoBanner?.tone === 'peach'
                            ? 'border-peach-300 bg-peach-500/10'
                            : 'border-coral-300 bg-surface',
                          !data.promoBanner?.enabled && 'opacity-50',
                        )}
                      >
                        <p className="font-semibold text-fg">
                          {data.promoBanner?.headline || '(ยังไม่มีหัวข้อ)'}
                        </p>
                        {data.promoBanner?.ctaLabel && (
                          <p className="mt-0.5 text-fg-muted">ปุ่ม: {data.promoBanner.ctaLabel}</p>
                        )}
                      </div>
                    }
                  />
                </div>
              </section>

              {/* 2. Store appearance */}
              <section aria-labelledby="storefront-appearance" className="space-y-3">
                <SectionHeading
                  id="storefront-appearance"
                  title="หน้าตาร้านค้า"
                  description="สี การเคลื่อนไหว และกรอบภาพสินค้า"
                />
                <div className="grid gap-3 lg:grid-cols-2">
                  <SettingCard
                    icon={LayoutTemplate}
                    title="ธีมและแอนิเมชัน"
                    href="/management/settings?tab=appearance"
                    status={{
                      on: Boolean(data.appearance && (data.appearance.accent || data.appearance.speed)),
                      label: data.appearance ? 'ตั้งค่าแล้ว' : 'ไม่มีข้อมูล',
                    }}
                    controls="สีหลักของปุ่มและไฮไลต์ ความเร็วแอนิเมชัน และรูปมาสคอต"
                    location="ทุกหน้าของหน้าร้าน รวมปุ่มซื้อและแถบเมนู"
                    onSave="บันทึกธีมแล้วมีผลทันทีกับทุกหน้า — การเปลี่ยนรูปมาสคอตบันทึกแยกทันทีเช่นกัน"
                    detail={`สีหลัก ${data.appearance?.accent ?? 'ค่าเริ่มต้น'} · ความเร็ว ${
                      SPEED_LABEL[data.appearance?.speed ?? 'normal'] ?? data.appearance?.speed ?? 'ปกติ'
                    }`}
                  />

                  <SettingCard
                    icon={ImageIcon}
                    title="กรอบรูปสินค้า"
                    href="/management/product-frames"
                    status={{
                      on: Boolean(data.frames?.enabled),
                      label: data.frames?.enabled ? 'เปิดอยู่' : 'ปิดอยู่',
                    }}
                    controls="กรอบตกแต่งรอบภาพสินค้า การเปิด/ปิดทั้งระบบ ตารางเวลา และข้อยกเว้นรายสินค้า"
                    location="การ์ดสินค้าและหน้ารายละเอียดสินค้า"
                    onSave="ปิดทั้งระบบแล้วกรอบทุกแบบหายจากหน้าร้านทันที — ตารางเวลาและข้อยกเว้นยังถูกเก็บไว้"
                    detail={
                      data.frames
                        ? `${ACTIVATION_LABEL[data.frames.activation]} · ตารางเวลา ${data.frames.schedules.length} ช่วง · ข้อยกเว้น ${Object.keys(data.frames.overrides).length} สินค้า`
                        : undefined
                    }
                  />
                </div>
              </section>

              {/* 3. Customer-facing content */}
              <section aria-labelledby="storefront-content" className="space-y-3">
                <SectionHeading
                  id="storefront-content"
                  title="เนื้อหาที่ลูกค้าเห็น"
                  description="คำตอบ ข้อความสร้างความน่าเชื่อถือ และภาพเมื่อแชร์ลิงก์"
                />
                <div className="grid gap-3 lg:grid-cols-2">
                  <SettingCard
                    icon={Star}
                    title="คำถามที่พบบ่อย (FAQ)"
                    href="/management/faq"
                    status={{
                      on: Boolean(data.faq?.enabled),
                      label: data.faq?.enabled ? 'เปิดอยู่' : 'ปิดอยู่',
                    }}
                    controls="คำถาม คำตอบ และลำดับการแสดงผล"
                    location="ส่วนคำถามที่พบบ่อยบนหน้าแรกหรือหน้าช่วยเหลือ"
                    onSave="บันทึกแล้วแสดงรายการล่าสุด — ปิดส่วนนี้แล้วซ่อนทั้งบล็อกโดยไม่ลบคำถาม"
                    detail={`${faqCount} คำถาม`}
                  />

                  <SettingCard
                    icon={CheckCircle2}
                    title="ป้ายความน่าเชื่อถือ"
                    href="/management/trust-badges"
                    status={{
                      on: Boolean(data.trust?.enabled),
                      label: data.trust?.enabled ? 'เปิดอยู่' : 'ปิดอยู่',
                    }}
                    controls="หัวข้อและรายการเหตุผลที่ลูกค้าควรซื้อ"
                    location="ส่วน “ทำไมต้อง Nong-Kati?” บนหน้าแรก"
                    onSave="บันทึกแล้วแสดงข้อความใหม่ — ปิดแล้วซ่อนทั้งส่วนโดยไม่ลบรายการ"
                    detail={data.trust ? `${trustCount} ป้าย · “${data.trust.title}”` : undefined}
                  />

                  <SettingCard
                    icon={Share2}
                    title="รูปแชร์ลิงก์ (OG)"
                    href="/management/og-share"
                    status={{
                      on: Boolean(data.og),
                      label: data.og ? 'ตั้งค่าแล้ว' : 'ไม่มีข้อมูล',
                    }}
                    controls="หัวข้อ ข้อความ และภาพที่แสดงเมื่อแชร์ลิงก์ร้านบนโซเชียล"
                    location="การ์ดพรีวิวลิงก์ (Facebook, LINE, X) และแท็ก og:title / og:description"
                    onSave="บันทึกแล้วใช้กับลิงก์ที่แชร์ครั้งถัดไป — เบราว์เซอร์และโซเชียลอาจใช้ภาพที่แคชไว้ระยะหนึ่ง"
                    detail={
                      data.og
                        ? `${data.og.headingLine1} ${data.og.headingLine2} · ${data.og.channels}`
                        : undefined
                    }
                  />

                  <SettingCard
                    icon={Info}
                    title="บันทึกแพตช์"
                    href="/management/patch-notes"
                    status={{ on: true, label: 'เปิดใช้งาน' }}
                    controls="รายการสิ่งที่เปลี่ยนในแต่ละเวอร์ชันของร้าน"
                    location="หน้าที่ลูกค้าและทีมใช้ตรวจสอบการอัปเดต"
                    onSave="บันทึกแล้วเผยแพร่รายการใหม่ — ไม่กระทบการซื้อหรือการชำระเงิน"
                  />
                </div>
              </section>

              <div className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-[12px] border border-line-subtle bg-surface p-4">
                  <h2 className="text-base font-semibold text-fg">สิ่งที่หน้านี้ไม่ทำ</h2>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-secondary">
                    <li>ไม่แก้ไขหรือออกแบบหน้าร้านของลูกค้าใหม่</li>
                    <li>ไม่เชื่อมต่อ Living Hero หรือต้นแบบแยกต่างหาก</li>
                    <li>ไม่เปิดใช้งานความสามารถที่ปิดไว้อยู่แล้ว</li>
                  </ul>
                </div>
                <div className="space-y-1 rounded-[12px] border border-line-subtle bg-surface p-4">
                  <h2 className="text-base font-semibold text-fg">ใครแก้ไขได้</h2>
                  <Admin3PermissionNote permission="settings:read" action="ดูการตั้งค่าหน้าร้าน" />
                  <Admin3PermissionNote permission="settings:write" action="บันทึกการตั้งค่าหน้าร้าน" />
                  <p className="pt-1 text-xs text-fg-placeholder">
                    หน้านี้แสดงเฉพาะสถานะ — การบันทึกจริงอยู่ในหน้าจอเดิมของแต่ละส่วน
                  </p>
                </div>
              </div>
            </>
          )
        )}
      </div>
    </AdminShell>
  );
}
