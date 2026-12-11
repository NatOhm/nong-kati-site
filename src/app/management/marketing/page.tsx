'use client';

/**
 * Admin 3.0 — การตลาด (Phase 06).
 *
 * One workspace for the two existing discount capabilities, in the approved V2
 * order:
 *   1. โปรโมชัน      — automatic discounts, applied without a code;
 *   2. คูปองส่วนลด   — codes the customer types at checkout.
 *
 * Read-only summary over `GET /api/v1/admin/promotions` and
 * `GET /api/v1/admin/coupons`. The editors at /management/promotions and
 * /management/coupons keep every create/edit/activate/delete handler; this page
 * never writes and never introduces a new discount engine.
 *
 * The rules printed here are the ones in `src/lib/promotions.ts`: the best
 * single automatic promotion applies per line, a coupon is subtracted after
 * promotions, and a coupon can be entered by the customer at checkout.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, RefreshCw, Sparkles, Ticket, Gift, Info } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  Admin3Button,
  Admin3EmptyState,
  Admin3ErrorState,
  Admin3LoadingState,
  Admin3PageHeader,
  Admin3PermissionNote,
  Admin3Status,
} from '@/components/admin3/shared';
import { adminJson } from '@/lib/adminSession';
import { formatThb } from '@/lib/pricing';
import { cn } from '@/utils/cn';

interface PromotionRow {
  id: string;
  name: string;
  description: string | null;
  scope: 'all' | 'selected';
  discountType: 'percent' | 'amount';
  discountValue: number;
  productIds: string[];
  minSpendThb: number | null;
  isActive: boolean;
  startsAt: string | null;
  expiresAt: string | null;
}

interface CouponRow {
  id: string;
  code: string;
  description: string | null;
  discountType: 'percent' | 'amount';
  discountValue: number;
  minSpendThb: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  usageCount: number;
  isActive: boolean;
  startsAt: string | null;
  expiresAt: string | null;
}

type PromotionState = 'active' | 'scheduled' | 'expired' | 'paused';
type CouponState = 'active' | 'scheduled' | 'expired' | 'paused' | 'used_up';

const PROMOTION_STATE: Record<PromotionState, { label: string; tone: 'success' | 'info' | 'error' | 'neutral' }> = {
  active: { label: 'กำลังใช้', tone: 'success' },
  scheduled: { label: 'รอเริ่ม', tone: 'info' },
  expired: { label: 'หมดอายุ', tone: 'error' },
  paused: { label: 'ปิดอยู่', tone: 'neutral' },
};

const COUPON_STATE: Record<CouponState, { label: string; tone: 'success' | 'info' | 'error' | 'neutral' }> = {
  active: { label: 'ใช้ได้', tone: 'success' },
  scheduled: { label: 'รอเริ่ม', tone: 'info' },
  expired: { label: 'หมดอายุ', tone: 'error' },
  paused: { label: 'ปิดอยู่', tone: 'neutral' },
  used_up: { label: 'ใช้ครบแล้ว', tone: 'error' },
};

function promotionState(row: PromotionRow, now: number): PromotionState {
  if (row.expiresAt && new Date(row.expiresAt).getTime() <= now) return 'expired';
  if (!row.isActive) return 'paused';
  if (row.startsAt && new Date(row.startsAt).getTime() > now) return 'scheduled';
  return 'active';
}

function couponState(row: CouponRow, now: number): CouponState {
  if (row.expiresAt && new Date(row.expiresAt).getTime() <= now) return 'expired';
  if (!row.isActive) return 'paused';
  if (row.usageLimit !== null && row.usageCount >= row.usageLimit) return 'used_up';
  if (row.startsAt && new Date(row.startsAt).getTime() > now) return 'scheduled';
  return 'active';
}

function discountText(type: 'percent' | 'amount', value: number): string {
  return type === 'percent' ? `${value}%` : formatThb(value);
}

function periodText(startsAt: string | null, expiresAt: string | null): string {
  const format = (iso: string): string =>
    new Date(iso).toLocaleString('th-TH', {
      timeZone: 'Asia/Bangkok',
      day: 'numeric',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  if (!startsAt && !expiresAt) return 'ไม่มีกำหนด — ใช้จนกว่าจะปิด';
  if (startsAt && expiresAt) return `${format(startsAt)} → ${format(expiresAt)}`;
  if (startsAt) return `เริ่ม ${format(startsAt)} · ไม่มีวันสิ้นสุด`;
  return `ถึง ${format(expiresAt as string)}`;
}

function CountTile({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: typeof Gift;
  label: string;
  value: number;
  note: string;
}): React.JSX.Element {
  return (
    <div className="rounded-[12px] border border-line-subtle bg-surface p-4">
      <p className="flex items-center gap-1.5 text-xs text-fg-muted">
        <Icon size={13} aria-hidden="true" />
        {label}
      </p>
      <p className="mt-[3px] text-[29px] font-bold leading-tight tracking-[-0.65px] tabular-nums text-fg">
        {value}
      </p>
      <p className="mt-1 text-xs text-fg-placeholder">{note}</p>
    </div>
  );
}

export default function AdminMarketingPage(): React.JSX.Element {
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [promotionsLoading, setPromotionsLoading] = useState(true);
  const [couponsLoading, setCouponsLoading] = useState(true);
  const [promotionsError, setPromotionsError] = useState<string | null>(null);
  const [couponsError, setCouponsError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async (): Promise<void> => {
    setPromotionsLoading(true);
    setCouponsLoading(true);
    setPromotionsError(null);
    setCouponsError(null);
    setNow(Date.now());

    const [promotionResult, couponResult] = await Promise.allSettled([
      adminJson<{ promotions: PromotionRow[] }>('/api/v1/admin/promotions'),
      adminJson<{ coupons: CouponRow[] }>('/api/v1/admin/coupons'),
    ]);

    if (promotionResult.status === 'fulfilled') {
      setPromotions(promotionResult.value.promotions);
    } else {
      const message = promotionResult.reason instanceof Error ? promotionResult.reason.message : '';
      setPromotionsError(
        message === 'FORBIDDEN' || message === 'INSUFFICIENT_PERMISSIONS'
          ? 'บทบาทนี้ไม่มีสิทธิ์ดูโปรโมชัน'
          : 'โหลดโปรโมชันไม่สำเร็จ',
      );
    }
    setPromotionsLoading(false);

    if (couponResult.status === 'fulfilled') {
      setCoupons(couponResult.value.coupons);
    } else {
      const message = couponResult.reason instanceof Error ? couponResult.reason.message : '';
      setCouponsError(
        message === 'FORBIDDEN' || message === 'INSUFFICIENT_PERMISSIONS'
          ? 'บทบาทนี้ไม่มีสิทธิ์ดูคูปอง'
          : 'โหลดคูปองไม่สำเร็จ',
      );
    }
    setCouponsLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const promotionCounts = useMemo(() => {
    const counts = { active: 0, scheduled: 0, expired: 0, paused: 0 };
    for (const row of promotions) counts[promotionState(row, now)] += 1;
    return counts;
  }, [promotions, now]);

  const couponCounts = useMemo(() => {
    const counts = { active: 0, scheduled: 0, expired: 0, paused: 0, used_up: 0, redemptions: 0 };
    for (const row of coupons) {
      counts[couponState(row, now)] += 1;
      counts.redemptions += row.usageCount;
    }
    return counts;
  }, [coupons, now]);

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'การตลาด' }]}>
      <div className="space-y-[15px]">
        <Admin3PageHeader
          eyebrow="การตลาด"
          title="การตลาด"
          description="โปรโมชันอัตโนมัติและคูปองส่วนลด — ดูสถานะ เงื่อนไข และช่วงเวลาก่อนแก้ไขที่หน้าจอเดิมของแต่ละส่วน"
          actions={
            <Admin3Button size="sm" onClick={() => void load()} loading={promotionsLoading || couponsLoading}>
              <RefreshCw size={14} aria-hidden="true" /> รีเฟรช
            </Admin3Button>
          }
        />

        {/* What each capability is. Two different mechanisms, stated plainly. */}
        <section
          aria-labelledby="marketing-difference"
          className="rounded-[12px] border border-line-subtle bg-surface p-4"
        >
          <h2 id="marketing-difference" className="flex items-center gap-2 text-base font-semibold text-fg">
            <Info size={16} className="text-fg-brand" aria-hidden="true" />
            โปรโมชันอัตโนมัติ กับ คูปอง ต่างกันอย่างไร
          </h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="rounded-[10px] border border-line-subtle bg-surface-base p-3">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                <Sparkles size={14} aria-hidden="true" /> โปรโมชันอัตโนมัติ
              </p>
              <p className="mt-1 text-sm text-fg-secondary">
                ลูกค้าไม่ต้องกรอกรหัส ระบบเลือกส่วนลดที่ดีที่สุดหนึ่งรายการต่อสินค้าในตะกร้าให้เอง
                ตามขอบเขตสินค้า ยอดซื้อขั้นต่ำ และช่วงเวลาที่ตั้งไว้
              </p>
            </div>
            <div className="rounded-[10px] border border-line-subtle bg-surface-base p-3">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                <Ticket size={14} aria-hidden="true" /> คูปองส่วนลด
              </p>
              <p className="mt-1 text-sm text-fg-secondary">
                ลูกค้าต้องพิมพ์รหัสตอนชำระเงิน ส่วนลดคูปองถูกหักหลังส่วนลดโปรโมชัน
                และนับการใช้ตามเพดานต่อคูปองและต่อลูกค้า
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-fg-placeholder">
            ทั้งสองแบบใช้ระบบคิดส่วนลดเดิมของร้าน ไม่มีเครื่องยนต์ส่วนลดใหม่ และไม่มีการใช้ร่วมแบบซ้อนเกินกว่าที่ระบบเดิมคำนวณ
          </p>
        </section>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <CountTile
            icon={Gift}
            label="โปรโมชันที่กำลังใช้"
            value={promotionCounts.active}
            note={`รอเริ่ม ${promotionCounts.scheduled} · หมดอายุ ${promotionCounts.expired}`}
          />
          <CountTile
            icon={Gift}
            label="โปรโมชันที่ปิดอยู่"
            value={promotionCounts.paused}
            note="ยังแก้ไขและเปิดใหม่ได้"
          />
          <CountTile
            icon={Ticket}
            label="คูปองที่ใช้ได้"
            value={couponCounts.active}
            note={`ใช้ครบแล้ว ${couponCounts.used_up} · หมดอายุ ${couponCounts.expired}`}
          />
          <CountTile
            icon={Ticket}
            label="จำนวนการใช้คูปองทั้งหมด"
            value={couponCounts.redemptions}
            note="นับจาก usageCount ของแต่ละคูปอง"
          />
        </div>

        {/* 1. Promotions */}
        <section aria-labelledby="marketing-promotions" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="marketing-promotions" className="text-lg font-semibold text-fg">
                โปรโมชัน
              </h2>
              <p className="mt-0.5 text-sm text-fg-muted">
                แคมเปญลดราคาอัตโนมัติ — สร้าง แก้ไข เปิด/ปิด และตั้งช่วงเวลาที่หน้าจอโปรโมชัน
              </p>
            </div>
            <Link
              href="/management/promotions"
              className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-line-subtle bg-surface px-3.5 text-sm font-semibold text-fg hover:bg-surface-base"
            >
              จัดการโปรโมชัน <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {promotionsLoading ? (
            <Admin3LoadingState label="กำลังโหลดโปรโมชัน" rows={3} />
          ) : promotionsError ? (
            <Admin3ErrorState
              title="โหลดโปรโมชันไม่สำเร็จ"
              message={promotionsError}
              {...(promotionsError.includes('สิทธิ์') ? {} : { onRetry: () => void load() })}
            />
          ) : promotions.length === 0 ? (
            <Admin3EmptyState
              subject="โปรโมชัน"
              description="ยังไม่มีแคมเปญอัตโนมัติ — เปิดหน้าจอโปรโมชันเพื่อสร้างรายการแรก"
              action={
                <Link
                  href="/management/promotions"
                  className="text-sm font-semibold text-fg-brand hover:underline"
                >
                  ไปสร้างโปรโมชัน →
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-[12px] border border-line-subtle">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <caption className="sr-only">รายการโปรโมชันอัตโนมัติ</caption>
                <thead>
                  <tr className="bg-surface-sunken text-left text-xs uppercase tracking-[0.04em] text-fg-muted">
                    <th scope="col" className="px-3 py-2 font-semibold">ชื่อโปรโมชัน</th>
                    <th scope="col" className="px-3 py-2 font-semibold">ส่วนลด</th>
                    <th scope="col" className="px-3 py-2 font-semibold">เงื่อนไข</th>
                    <th scope="col" className="px-3 py-2 font-semibold">ช่วงเวลา</th>
                    <th scope="col" className="px-3 py-2 font-semibold">สถานะ</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {promotions.map((row) => {
                    const state = promotionState(row, now);
                    return (
                      <tr key={row.id} className="border-t border-line-subtle hover:bg-surface">
                        <td className="px-3 py-2">
                          <p className="font-medium text-fg">{row.name}</p>
                          {row.description && (
                            <p className="mt-0.5 text-xs text-fg-muted">{row.description}</p>
                          )}
                        </td>
                        <td className="px-3 py-2 font-semibold text-fg-secondary">
                          {discountText(row.discountType, row.discountValue)}
                        </td>
                        <td className="px-3 py-2 text-fg-secondary">
                          {row.scope === 'all' ? 'ทั้งร้าน' : `เฉพาะ ${row.productIds.length} สินค้า`}
                          <span className="block text-xs text-fg-muted">
                            {row.minSpendThb === null
                              ? 'ไม่มีขั้นต่ำ'
                              : `ขั้นต่ำ ${formatThb(row.minSpendThb)}`}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-fg-secondary">
                          {periodText(row.startsAt, row.expiresAt)}
                        </td>
                        <td className="px-3 py-2">
                          <Admin3Status tone={PROMOTION_STATE[state].tone} label={PROMOTION_STATE[state].label} />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Link
                            href="/management/promotions"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-fg-brand hover:underline"
                          >
                            แก้ไข <ArrowUpRight size={12} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 2. Coupons */}
        <section aria-labelledby="marketing-coupons" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="marketing-coupons" className="text-lg font-semibold text-fg">
                คูปองส่วนลด
              </h2>
              <p className="mt-0.5 text-sm text-fg-muted">
                รหัสส่วนลดที่ลูกค้าใช้ตอนชำระเงิน — ดูเพดานการใช้และวันหมดอายุได้ที่นี่
              </p>
            </div>
            <Link
              href="/management/coupons"
              className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-line-subtle bg-surface px-3.5 text-sm font-semibold text-fg hover:bg-surface-base"
            >
              จัดการคูปอง <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {couponsLoading ? (
            <Admin3LoadingState label="กำลังโหลดคูปอง" rows={3} />
          ) : couponsError ? (
            <Admin3ErrorState
              title="โหลดคูปองไม่สำเร็จ"
              message={couponsError}
              {...(couponsError.includes('สิทธิ์') ? {} : { onRetry: () => void load() })}
            />
          ) : coupons.length === 0 ? (
            <Admin3EmptyState
              subject="คูปอง"
              description="ยังไม่มีรหัสส่วนลด — เปิดหน้าจอคูปองเพื่อสร้างรหัสแรก"
              action={
                <Link
                  href="/management/coupons"
                  className="text-sm font-semibold text-fg-brand hover:underline"
                >
                  ไปสร้างคูปอง →
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-[12px] border border-line-subtle">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <caption className="sr-only">รายการคูปองส่วนลด</caption>
                <thead>
                  <tr className="bg-surface-sunken text-left text-xs uppercase tracking-[0.04em] text-fg-muted">
                    <th scope="col" className="px-3 py-2 font-semibold">รหัส</th>
                    <th scope="col" className="px-3 py-2 font-semibold">ส่วนลด</th>
                    <th scope="col" className="px-3 py-2 font-semibold">เงื่อนไข</th>
                    <th scope="col" className="px-3 py-2 font-semibold">การใช้</th>
                    <th scope="col" className="px-3 py-2 font-semibold">วันหมดอายุ</th>
                    <th scope="col" className="px-3 py-2 font-semibold">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {coupons.map((row) => {
                    const state = couponState(row, now);
                    return (
                      <tr key={row.id} className="border-t border-line-subtle hover:bg-surface">
                        <td className="px-3 py-2">
                          <p className="font-mono font-semibold text-fg">{row.code}</p>
                          {row.description && (
                            <p className="mt-0.5 text-xs text-fg-muted">{row.description}</p>
                          )}
                        </td>
                        <td className="px-3 py-2 font-semibold text-fg-secondary">
                          {discountText(row.discountType, row.discountValue)}
                        </td>
                        <td className="px-3 py-2 text-fg-secondary">
                          {row.minSpendThb === null ? 'ไม่มีขั้นต่ำ' : `ขั้นต่ำ ${formatThb(row.minSpendThb)}`}
                          <span className="block text-xs text-fg-muted">
                            {row.perCustomerLimit === null
                              ? 'ไม่จำกัดต่อลูกค้า'
                              : `${row.perCustomerLimit} ครั้ง/ลูกค้า`}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-fg-secondary">
                          {row.usageCount}
                          {row.usageLimit === null ? ' ครั้ง (ไม่จำกัด)' : ` / ${row.usageLimit} ครั้ง`}
                        </td>
                        <td className="px-3 py-2 text-xs text-fg-secondary">
                          {periodText(row.startsAt, row.expiresAt)}
                        </td>
                        <td className="px-3 py-2">
                          <Admin3Status tone={COUPON_STATE[state].tone} label={COUPON_STATE[state].label} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Programme rules + who may edit */}
        <section className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-[12px] border border-line-subtle bg-surface p-4">
            <h2 className="text-base font-semibold text-fg">กติกาที่ระบบใช้จริง</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-secondary">
              <li>โปรโมชันอัตโนมัติเลือกส่วนลดที่ดีที่สุดหนึ่งรายการต่อสินค้า ไม่ทับซ้อนกันเอง</li>
              <li>คูปองถูกหักหลังส่วนลดโปรโมชัน และยอดรวมไม่ต่ำกว่าศูนย์</li>
              <li>ยอดซื้อขั้นต่ำคิดจากยอดรวมสินค้าที่เข้าเงื่อนไข ก่อนหักส่วนลด</li>
              <li>VAT คิดจากยอดที่ลูกค้าจ่ายจริงหลังหักส่วนลดแล้ว</li>
            </ul>
            <p className="mt-2 text-xs text-fg-placeholder">
              หน้านี้ไม่คำนวณส่วนลดเอง — ตัวเลขมาจากบริการเดิมและใช้เพื่อแสดงสถานะเท่านั้น
            </p>
          </div>
          <div className="space-y-2 rounded-[12px] border border-line-subtle bg-surface p-4">
            <h2 className="text-base font-semibold text-fg">ใครแก้ไขได้</h2>
            <div className="space-y-1">
              <Admin3PermissionNote permission="promotions:read" action="ดูโปรโมชัน" />
              <Admin3PermissionNote permission="promotions:write" action="สร้าง/แก้ไขโปรโมชัน" />
              <Admin3PermissionNote permission="promotions:delete" action="ลบโปรโมชัน" />
              <Admin3PermissionNote permission="coupons:read" action="ดูคูปอง" />
              <Admin3PermissionNote permission="coupons:write" action="สร้าง/แก้ไขคูปอง" />
            </div>
            <p className={cn('pt-1 text-xs text-fg-placeholder')}>
              การบันทึกจริงยังตรวจสิทธิ์ที่เซิร์ฟเวอร์เสมอ เมนูไม่ได้เป็นตัวตัดสินสิทธิ์
            </p>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
