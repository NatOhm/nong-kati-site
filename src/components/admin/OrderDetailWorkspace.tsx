'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle,
  Eye,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

import { Admin3ConfirmDialog } from '@/components/admin3/shared';
import { Drawer } from '@/components/feedback/Drawer';
import { StatusBanner, SummaryTile } from '@/components/admin/OperationalSurface';
import { adminFetch } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import { formatThb } from '@/lib/pricing';
import { formatOrderLineDetail, orderLineOptionLabel } from '@/lib/orderLineLabel';
import { slipCheckLabel } from '@/lib/slipCheckReason';

/**
 * T05 · Order detail workspace.
 *
 * This is the order-detail surface that used to live inline in
 * `/management/orders`: a fixed overlay with no dialog role, no focus trap and
 * no Escape handling. The markup moved here unchanged in behaviour — every
 * action, its permission gate and its confirmation step is the same — but it
 * now sits in the shared Drawer (role="dialog", trapped focus, scroll lock)
 * and reports through the shared StatusBanner.
 *
 * The page still owns the network calls: this component only collects the
 * refund draft and calls back. No action is added or removed here.
 */

export interface OrderDetailItem {
  id: string;
  /** The EXACT package that must be topped up. Null on a detached line. */
  variantId?: string | null;
  productNameTh: string;
  skuCode: string;
  quantity: number;
  unitPriceThb: number;
  lineTotalThb: number;
  deliveryStatus: string;
  /** When this line was handed over; null = never delivered. */
  deliveredAt?: string | null;
  codesDelivered: number;
  /** Sellable units right now (min(stock, available codes)) — same rule as the queue. */
  sellable?: number;
  /** Units still missing for this line (0 = ready). */
  short?: number;
}

export interface OrderDetail {
  id: string;
  orderNumber: string;
  customerEmail: string;
  status: string;
  subtotalThb: number;
  discountThb: number;
  totalAmountThb: number;
  manualFulfilmentReason: string | null;
  slipVerification: {
    ref: string;
    verifiedAt: string | null;
    receiverAccount: string | null;
    by: string | null;
  } | null;
  slipCheck: { provider: string | null; error: string | null; checkedAt: string | null } | null;
  slipImageUrl: string | null;
  slipUploadedAt: string | null;
  createdAt?: string;
  completedAt?: string | null;
  /** Dashboard queue rule, computed by the server from the same function. */
  readiness?: { ready: boolean; blockedLines: number } | null;
  items: OrderDetailItem[];
}

/** The refund form's own draft; the page decides what the API body is. */
export interface RefundDraft {
  gatewayRef: string;
  amount: string;
  category: string;
  detail: string;
  voidCodes: boolean;
  toCredit: boolean;
}

export interface OrderDetailWorkspaceProps {
  order: OrderDetail;
  /** Per-status text colour, owned by the page's shared status map. */
  statusClassName?: string | undefined;
  statusLabel: string;
  onClose: () => void;
  /**
   * Second argument is the bank reference read off the slip. It is required
   * for a fresh confirmation (the unique `slipVerifiedRef` index is what stops
   * one transfer confirming two orders) and empty when resuming a parked
   * order, whose settlement was already recorded.
   */
  onVerify: (id: string, bankRef: string) => void;
  verifying: boolean;
  onResend: (id: string) => void;
  resending: boolean;
  onRefund: (order: OrderDetail, draft: RefundDraft) => void;
  refunding: boolean;
  onReveal: (order: Pick<OrderDetail, 'id' | 'orderNumber' | 'customerEmail'>) => void;
  revealBusy: boolean;
  revealError: string | null;
  /** inventory:read + inventory:upload — the replenish handoff. */
  canRestock?: boolean;
  /** orders:write — first delivery and resend. */
  canDeliver?: boolean;
}

const providerLabel = (by: string | null | undefined): string =>
  by === 'slip2go:auto' ? 'Slip2Go' : by === 'slipok:auto' ? 'SlipOK' : 'อัตโนมัติ';

export function OrderDetailWorkspace({
  order,
  statusClassName,
  statusLabel,
  onClose,
  onVerify,
  verifying,
  onResend,
  resending,
  onRefund,
  refunding,
  onReveal,
  revealBusy,
  revealError,
  canRestock = false,
  canDeliver = true,
}: OrderDetailWorkspaceProps): React.JSX.Element {
  /** Which confirmation is open. The action runs only after a yes. */
  const [confirm, setConfirm] = useState<'deliver' | 'resend' | 'refund' | null>(null);
  // useId keeps the four refund fields unique across twin mounts (R6).
  const formId = useId();
  const [bankRefInput, setBankRefInput] = useState('');
  const [draft, setDraft] = useState<RefundDraft>({
    gatewayRef: '',
    amount: '',
    category: 'other',
    detail: '',
    voidCodes: true,
    toCredit: false,
  });
  const patch = (next: Partial<RefundDraft>): void => setDraft((prev) => ({ ...prev, ...next }));

  /** Six is the server's minimum (`MANUAL_BANK_REF_MIN_LENGTH`). */
  const bankRef = order.status === 'pending_payment' ? bankRefInput.trim() : '';
  const bankRefTooShort = order.status === 'pending_payment' && bankRef.length < 6;

  // Which exact package is short. The handoff link carries the numbers the
  // operator just read, so the inventory page can explain the visit even when
  // the role cannot open orders at all.
  const paidUndelivered =
    order.status === 'payment_confirmed' || order.status === 'pending_manual_fulfilment';
  const blockedItem =
    order.items.find((item) => item.deliveryStatus !== 'delivered' && (item.short ?? 0) > 0) ??
    null;
  const inventoryHref =
    blockedItem?.variantId
      ? `/management/inventory?variant=${encodeURIComponent(blockedItem.variantId)}&order=${encodeURIComponent(order.id)}&number=${encodeURIComponent(order.orderNumber)}&need=${blockedItem.quantity}`
      : null;
  const deliveredLines = order.items.filter((item) => item.deliveryStatus === 'delivered');

  return (
    <Drawer
      isOpen
      onClose={onClose}
      side="right"
      title={`คำสั่งซื้อ ${order.orderNumber}`}
      width="min(640px, 100vw)"
    >
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-4">
          <div className="min-w-0">
            <p className="text-fg-muted">อีเมล</p>
            <p className="break-words text-fg">{order.customerEmail}</p>
          </div>
          <div>
            <p className="text-fg-muted">สถานะ</p>
            <p className={cn('font-medium', statusClassName)}>{statusLabel}</p>
          </div>
          <div>
            <p className="text-fg-muted">ยอดรวม</p>
            <p className="tabular-nums text-fg">{formatThb(order.totalAmountThb)}</p>
          </div>
          {order.discountThb > 0 && (
            <div>
              <p className="text-fg-muted">ส่วนลด</p>
              <p className="tabular-nums text-fg-success">−{formatThb(order.discountThb)}</p>
            </div>
          )}
        </div>

        {order.status === 'pending_manual_fulfilment' && (
          <StatusBanner
            tone="warning"
            title="รอส่งโค้ด"
            detail={
              order.manualFulfilmentReason
                ? `เหตุผลจากระบบ: ${order.manualFulfilmentReason}`
                : 'สต๊อกไม่พอหรือการส่งมอบรอบก่อนไม่สำเร็จ — เติมสต๊อกแล้วกดส่งโค้ดอีกครั้ง'
            }
          />
        )}

        <section>
          <h3 className="mb-2 font-medium text-fg-muted">สินค้า</h3>
          <div className="space-y-2">
            {order.items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-line-subtle p-3"
              >
                <div className="min-w-0">
                  <p className="text-fg">{item.productNameTh}</p>
                  <p className="text-xs text-fg-muted">
                    {formatOrderLineDetail(item.skuCode, item.quantity)} ·{' '}
                    {item.deliveryStatus === 'delivered' ? (
                      <span className="text-fg-success">ส่งแล้ว ({item.codesDelivered} โค้ด)</span>
                    ) : (
                      <span className="text-fg-warning">ยังไม่ส่ง</span>
                    )}
                  </p>
                </div>
                <p className="shrink-0 tabular-nums text-fg-secondary">
                  {formatThb(item.lineTotalThb)}
                </p>
              </div>
            ))}
          </div>

          {/* Two numbers, one decision: what this order needs, and what the
              sellable rule can hand over right now (never the typed counter). */}
          {paidUndelivered &&
            order.items.some((item) => typeof item.sellable === 'number') && (
              <ul className="mt-2 space-y-1 text-xs text-fg-muted">
                {order.items
                  .filter((item) => item.deliveryStatus !== 'delivered')
                  .map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-x-2">
                      <span className="text-fg-secondary">{item.productNameTh}</span>
                      <span>ต้องใช้ {item.quantity}</span>
                      <span>พร้อมส่ง {item.sellable ?? 0}</span>
                      {(item.short ?? 0) > 0 ? (
                        <span className="font-semibold text-fg-error">ขาด {item.short}</span>
                      ) : (
                        <span className="font-semibold text-fg-success">พอส่ง</span>
                      )}
                    </li>
                  ))}
              </ul>
            )}
        </section>

        {/* Blocked order → the EXACT variant. Inventory staff get a link that
            survives the trip; a role that cannot top up gets a handoff note
            instead of a dead button. */}
        {paidUndelivered && blockedItem && (
          <section className="rounded-[10px] border border-line bg-surface-sunken p-3">
            <p className="text-[13px] font-semibold text-fg">
              ยังส่งไม่ได้: {blockedItem.productNameTh}{' '}
              {orderLineOptionLabel(blockedItem.skuCode)}
            </p>
            <p className="mt-1 text-xs text-fg-muted">
              ต้องใช้ {blockedItem.quantity} หน่วย · พร้อมส่ง {blockedItem.sellable ?? 0} · ขาด{' '}
              {blockedItem.short ?? blockedItem.quantity} หน่วย
            </p>
            {canRestock && inventoryHref ? (
              <Link
                href={inventoryHref}
                className="mt-2 inline-flex items-center gap-1.5 rounded-[8px] border border-line-subtle bg-surface px-3 py-2 text-sm font-semibold text-fg hover:bg-surface-elevated"
              >
                <PackageCheck size={15} aria-hidden="true" />
                เปิดตัวเลือกเพื่อเติมสต็อก
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : (
              <p className="mt-2 text-xs text-fg-secondary">
                บทบาทนี้เติมสต็อกไม่ได้ — ส่งต่อให้ผู้ดูแลคลัง: ออเดอร์ {order.orderNumber}
                {blockedItem.variantId ? ` · ตัวเลือก ${orderLineOptionLabel(blockedItem.skuCode) || blockedItem.skuCode}` : ''}{' '}
                ต้องใช้ {blockedItem.quantity} หน่วย
              </p>
            )}
          </section>
        )}

        {/* Delivery history — what the record actually stores. A resend is not
            an event in this database, and the panel says so. */}
        {(deliveredLines.length > 0 || order.completedAt) && (
          <section>
            <h3 className="mb-2 font-medium text-fg-muted">ประวัติการส่งมอบ</h3>
            <ol className="space-y-1 text-xs text-fg-secondary">
              {deliveredLines.map((item) => (
                <li key={item.id}>
                  {item.deliveredAt
                    ? new Date(item.deliveredAt).toLocaleString('th-TH')
                    : 'ไม่ทราบเวลา'}{' '}
                  · ส่งมอบ {item.productNameTh} {item.quantity} หน่วย ·{' '}
                  {item.codesDelivered} บัญชี
                </li>
              ))}
              {order.completedAt && (
                <li>
                  {new Date(order.completedAt).toLocaleString('th-TH')} · ปิดคำสั่งซื้อ
                </li>
              )}
            </ol>
            <p className="mt-1 text-[11px] text-fg-muted">
              ประวัติมาจากเวลาส่งมอบของแต่ละรายการ — ระบบไม่ได้เก็บการส่งอีเมลซ้ำ
            </p>
          </section>
        )}

        {order.slipVerification && (
          <StatusBanner
            tone="success"
            title={`ยืนยันอัตโนมัติด้วยสลิป (${providerLabel(order.slipVerification.by)})`}
            detail={
              <>
                ref {order.slipVerification.ref}
                {order.slipVerification.receiverAccount
                  ? ` · เข้าบัญชี ...${order.slipVerification.receiverAccount.slice(-4)}`
                  : ''}
                {order.slipVerification.verifiedAt
                  ? ` · ${new Date(order.slipVerification.verifiedAt).toLocaleString('th-TH')}`
                  : ''}
              </>
            }
          />
        )}

        {!order.slipVerification && order.slipCheck?.error && (
          <StatusBanner
            tone="warning"
            title="ตรวจอัตโนมัติไม่ผ่าน — รอแอดมินยืนยัน"
            detail={
              <>
                {slipCheckLabel(order.slipCheck.error) ?? order.slipCheck.error}
                {order.slipCheck.provider ? ` · ${order.slipCheck.provider}` : ''}
                {order.slipCheck.checkedAt
                  ? ` · ${new Date(order.slipCheck.checkedAt).toLocaleString('th-TH')}`
                  : ''}
                {` · รหัสจากระบบ: ${order.slipCheck.error}`}
              </>
            }
          />
        )}

        {order.slipImageUrl && (
          <div className="rounded-xl border border-line-subtle bg-surface-sunken p-3">
            <p className="font-semibold text-fg">
              📎 สลิปที่ลูกค้าส่งมา
              {order.slipUploadedAt && (
                <span className="ml-2 text-xs font-normal text-fg-muted">
                  {new Date(order.slipUploadedAt).toLocaleString('th-TH')}
                </span>
              )}
            </p>
            <SlipImageView url={order.slipImageUrl} />
            <p className="mt-1 text-xs text-fg-muted">
              สลิปถูกเก็บแบบส่วนตัว — เปิดได้เฉพาะแอดมินที่ล็อกอิน
            </p>
          </div>
        )}

        {/* Delivery-code reveal — explicit, audited, permission-gated.
            No codes are fetched until the staff member clicks this. */}
        <section className="border-t border-line-subtle pt-4">
          <h3 className="font-semibold text-fg">โค้ดส่งมอบ (Delivery codes)</h3>
          <p className="mt-1 text-xs text-fg-muted">
            ดูรหัสที่ส่งให้ลูกค้า — ต้องใช้สิทธิ์ orders:delivery:reveal และทุกครั้งถูกบันทึกใน
            audit log
          </p>
          <button
            type="button"
            onClick={() =>
              onReveal({
                id: order.id,
                orderNumber: order.orderNumber,
                customerEmail: order.customerEmail,
              })
            }
            disabled={revealBusy}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-line-subtle px-4 py-2.5 text-sm font-semibold text-fg-secondary hover:bg-surface disabled:opacity-60"
          >
            <Eye size={16} aria-hidden="true" />
            {revealBusy ? 'กำลังเปิดเผย...' : 'เปิดเผยโค้ดส่งมอบสำหรับออเดอร์นี้'}
          </button>
          {revealError && (
            <div className="mt-2">
              <StatusBanner tone="error" title={revealError} />
            </div>
          )}
        </section>

        {(order.status === 'pending_payment' || order.status === 'pending_manual_fulfilment') && (
          <section className="border-t border-line-subtle pt-4">
            {order.status === 'pending_payment' && (
              <div className="mb-3">
                <label htmlFor={`${formId}-bank-ref`} className="block text-xs font-medium text-fg-secondary">
                  หมายเลขอ้างอิงการโอนจากสลิป
                </label>
                <input
                  id={`${formId}-bank-ref`}
                  type="text"
                  value={bankRefInput}
                  onChange={(e) => setBankRefInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="เช่น 016301135420CTF09818"
                  className="mt-1 w-full rounded-lg border border-line-subtle bg-surface-base px-3 py-2 font-mono text-xs text-fg placeholder:text-fg-placeholder focus:border-jade-500 focus:outline-none"
                />
                {/* One transfer, one order: the reference is what the unique
                    index compares, so it is required, not advisory. */}
                <p className="mt-1 text-[11px] text-fg-muted">
                  ต้องกรอกทุกครั้ง — ระบบใช้รหัสนี้กันไม่ให้สลิปเดียวยืนยันหลายออเดอร์
                </p>
              </div>
            )}
            {/* A blocked order gets no dead primary button: the card above
                already says what is missing and where to fix it. */}
            {!(order.status === 'pending_manual_fulfilment' && blockedItem) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (order.status === 'pending_manual_fulfilment') {
                      if (canDeliver) setConfirm('deliver');
                      return;
                    }
                    onVerify(order.id, bankRef);
                  }}
                  disabled={verifying || bankRefTooShort || !canDeliver}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-jade-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-jade-500 disabled:opacity-60"
                >
                  <CheckCircle size={16} aria-hidden="true" />
                  {verifying
                    ? 'กำลังส่ง...'
                    : order.status === 'pending_manual_fulfilment'
                      ? 'ส่งสินค้าครั้งแรก'
                      : 'ยืนยันการชำระเงิน — ส่งโค้ดทันที'}
                </button>
                <p className="mt-2 text-center text-xs text-fg-muted">
                  ระบบจะตัดสต๊อกและส่งโค้ดให้ลูกค้าอัตโนมัติทันทีที่ยืนยัน
                </p>
              </>
            )}
          </section>
        )}

        {(order.status === 'completed' || order.status === 'refunded') && (
          <section className="border-t border-line-subtle pt-4">
            <button
              type="button"
              onClick={() => canDeliver && setConfirm('resend')}
              disabled={resending || !canDeliver}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-line-subtle px-4 py-2.5 text-sm font-semibold text-fg-secondary hover:bg-surface disabled:opacity-60"
            >
              <RefreshCw size={16} aria-hidden="true" />
              {resending ? 'กำลังส่ง...' : 'ส่งอีเมลยืนยันซ้ำให้ลูกค้า'}
            </button>
          </section>
        )}

        {order.status === 'completed' && (
          <section className="border-t border-line-subtle pt-4">
            <h3 className="font-semibold text-fg">คืนเงิน</h3>
            <div className="mt-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-fg-warning">
              <strong>ระบบนี้บันทึกเท่านั้น</strong> — กรุณากดคืนเงินที่หน้าเกตเวย์ก่อน
              แล้วใส่หมายเลขอ้างอิงจากเกตเวย์ที่นี่ ระบบจะไม่ยิงไปเรียกเกตเวย์เอง
              เพื่อไม่ให้กดซ้ำแล้วคืนเงินซ้ำ
            </div>

            <div className="mt-3 space-y-3">
              <label className="flex items-start gap-2 rounded-xl border border-line-subtle p-3 text-xs text-fg-secondary">
                <input
                  type="checkbox"
                  checked={draft.toCredit}
                  onChange={(e) => patch({ toCredit: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-peach-600"
                />
                <span>
                  <strong className="block text-fg">คืนเป็นเครดิตเข้ากระเป๋าลูกค้า</strong>
                  ไม่ต้องคืนผ่านเกตเวย์ — ระบบจะเพิ่มเครดิตและบันทึกในประวัติการเดินเงินของลูกค้าให้เอง
                </span>
              </label>

              <div>
                <label htmlFor={`${formId}-gateway-ref`} className="mb-1 block text-xs font-medium text-fg-secondary">
                  {draft.toCredit
                    ? 'หมายเลขอ้างอิงจากเกตเวย์ (ไม่บังคับเมื่อคืนเป็นเครดิต)'
                    : 'หมายเลขอ้างอิงจากเกตเวย์ (จำเป็น)'}
                </label>
                <input
                  id={`${formId}-gateway-ref`}
                  type="text"
                  value={draft.gatewayRef}
                  onChange={(e) => patch({ gatewayRef: e.target.value })}
                  placeholder={draft.toCredit ? 'เว้นว่างได้' : 'เช่น re_test_xxxxxxxxxx'}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 font-mono text-sm text-fg focus:ring-2 focus:ring-peach-500"
                />
              </div>

              <div>
                <label htmlFor={`${formId}-amount`} className="mb-1 block text-xs font-medium text-fg-secondary">
                  ยอดคืนเงิน (บาท)
                </label>
                <input
                  id={`${formId}-amount`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={draft.amount}
                  onChange={(e) => patch({ amount: e.target.value })}
                  placeholder={String(order.totalAmountThb)}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg focus:ring-2 focus:ring-peach-500"
                />
                <p className="mt-1 text-xs text-fg-muted">
                  เว้นว่างไว้ = ยอดรวม {formatThb(order.totalAmountThb)}
                </p>
              </div>

              <div>
                <label htmlFor={`${formId}-category`} className="mb-1 block text-xs font-medium text-fg-secondary">
                  หมวดเหตุผล
                </label>
                <select
                  id={`${formId}-category`}
                  value={draft.category}
                  onChange={(e) => patch({ category: e.target.value })}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg focus:ring-2 focus:ring-peach-500"
                >
                  <option value="other">อื่น ๆ</option>
                  <option value="customer_request">ลูกค้าขอคืนเอง</option>
                  <option value="duplicate">ชำระเงินซ้ำ</option>
                  <option value="unable_to_fulfil">ส่งมอบไม่ได้</option>
                  <option value="product_issue">สินค้ามีปัญหา</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${formId}-detail`} className="mb-1 block text-xs font-medium text-fg-secondary">
                  รายละเอียดเพิ่มเติม (ไม่บังคับ)
                </label>
                <textarea
                  id={`${formId}-detail`}
                  value={draft.detail}
                  onChange={(e) => patch({ detail: e.target.value })}
                  rows={2}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg focus:ring-2 focus:ring-peach-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-fg-secondary">
                <input
                  type="checkbox"
                  checked={draft.voidCodes}
                  onChange={(e) => patch({ voidCodes: e.target.checked })}
                  className="h-4 w-4 accent-peach-600"
                />
                void โค้ดของออเดอร์นี้ (แนะนำ — โค้ดที่ส่งให้ลูกค้าไปแล้ว ดึงคืนไม่ได้)
              </label>

              <button
                type="button"
                onClick={() => setConfirm('refund')}
                disabled={refunding}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-coral-300 bg-coral-500/15 px-4 py-2.5 text-sm font-semibold text-fg-error disabled:opacity-60"
              >
                <RefreshCw size={16} aria-hidden="true" />
                {refunding ? 'กำลังบันทึก...' : 'บันทึกการคืนเงิน'}
              </button>
              <p className="text-center text-xs text-fg-muted">
                คืนเงินแล้วออเดอร์จะเป็น &quot;คืนเงิน&quot; และย้อนกลับไม่ได้
              </p>
            </div>
          </section>
        )}
      </div>

      {/* Confirmation comes BEFORE the network call: the operator reads the
          record, the recipient and the stock effect first. */}
      <Admin3ConfirmDialog
        open={confirm === 'deliver'}
        title="ส่งสินค้าครั้งแรก"
        tone="primary"
        confirmLabel="ยืนยันส่งครั้งแรก"
        busy={verifying}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          onVerify(order.id, '');
        }}
        target={[
          { label: 'เลขคำสั่งซื้อ', value: order.orderNumber },
          {
            label: 'สินค้าและตัวเลือก',
            value: order.items
              .map((item) => `${item.productNameTh} ${orderLineOptionLabel(item.skuCode)}`.trim())
              .join(' · '),
          },
          {
            label: 'จำนวน',
            value: order.items.reduce((sum, item) => sum + item.quantity, 0) + ' หน่วย',
          },
          { label: 'ผู้รับ', value: order.customerEmail },
          { label: 'ช่องทาง', value: 'อีเมลที่บันทึกไว้กับคำสั่งซื้อ' },
        ]}
        consequences={[
          `ตัดสินค้าพร้อมส่ง ${
            order.items.reduce((sum, item) => sum + item.quantity, 0)
          } หน่วย`,
          'เปลี่ยนสถานะเป็นส่งแล้ว และบันทึกเวลาส่งมอบของแต่ละรายการ',
          'ระบบส่งอีเมลยืนยันพร้อมข้อมูลส่งมอบให้ลูกค้า',
        ]}
      />

      <Admin3ConfirmDialog
        open={confirm === 'resend'}
        title="ส่งอีเมลเดิมซ้ำ"
        tone="primary"
        confirmLabel="ยืนยันส่งซ้ำ"
        busy={resending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          onResend(order.id);
        }}
        target={[
          { label: 'เลขคำสั่งซื้อ', value: order.orderNumber },
          { label: 'ผู้รับ', value: order.customerEmail },
          { label: 'ช่องทาง', value: 'อีเมลที่บันทึกไว้กับคำสั่งซื้อ' },
        ]}
        consequences={[
          'ส่งข้อความยืนยันเดิมอีกครั้ง ไม่สร้างข้อมูลส่งมอบใหม่',
          'ไม่ตัดสต็อกเพิ่ม — ใช้ข้อมูลส่งมอบที่บันทึกไว้',
          'ระบบไม่เก็บประวัติการส่งซ้ำ — ตรวจว่าลูกค้าได้รับอีเมลจริง',
        ]}
      />

      {/* Phase 05: the refund asks before it records, and only states effects
          the backend actually has. It never moves money. */}
      <Admin3ConfirmDialog
        open={confirm === 'refund'}
        title={draft.toCredit ? 'ยืนยันคืนเงินเป็นเครดิต' : 'ยืนยันบันทึกการคืนเงิน'}
        confirmLabel={draft.toCredit ? 'ยืนยันคืนเป็นเครดิต' : 'ยืนยันบันทึกการคืนเงิน'}
        busy={refunding}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          onRefund(order, draft);
        }}
        target={[
          { label: 'เลขคำสั่งซื้อ', value: order.orderNumber },
          { label: 'ลูกค้า', value: order.customerEmail },
          {
            label: 'ยอดคืนเงิน',
            value: formatThb(Number(draft.amount) > 0 ? Number(draft.amount) : order.totalAmountThb),
          },
          {
            label: 'วิธีคืน',
            value: draft.toCredit ? 'เพิ่มเครดิตเข้ากระเป๋าลูกค้า' : 'คืนผ่านช่องทางเดิม (บันทึกอ้างอิง)',
          },
          { label: 'เหตุผล', value: draft.detail.trim() || draft.category },
          {
            label: 'สถานะหลังทำรายการ',
            value: 'คืนเงิน (ย้อนกลับไม่ได้)',
          },
        ]}
        consequences={[
          draft.toCredit
            ? 'เพิ่มเครดิตเข้ากระเป๋าลูกค้าในธุรกรรมเดียวกับการคืนเงิน และบันทึกในประวัติการเดินเงิน'
            : 'บันทึกการคืนเงินเท่านั้น — ระบบไม่เรียกเกตเวย์ ไม่มีการโอนเงินจริงจากหน้านี้',
          draft.voidCodes
            ? 'void โค้ดที่ยังผูกกับคำสั่งซื้อนี้ — โค้ดที่ส่งถึงลูกค้าแล้วเรียกคืนไม่ได้ ลูกค้าอาจยังใช้สำเนาที่ได้รับ'
            : 'ไม่ void โค้ด — รายการยังใช้งานได้ตามเดิม',
          'ไม่คืนสต็อกอัตโนมัติ — backend ไม่มีกฎการคืนสต็อกจากการคืนเงิน',
          'ระบบกันการคืนเงินซ้ำด้วย Refund.orderId ที่ไม่ซ้ำ — คำขอที่สองจะถูกปฏิเสธ',
          'ไม่สามารถคืนเงินได้อีกหลังรายการนี้สำเร็จ',
        ]}
      />
    </Drawer>
  );
}

/**
 * Slips are private (`slip:` namespace; the public image route refuses them).
 * Fetch the bytes with the admin's Bearer token via adminFetch and render from
 * a blob URL — no public URL is ever exposed.
 */
function SlipImageView({ url }: { url: string }): React.JSX.Element {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let revoke: string | null = null;
    let alive = true;
    (async () => {
      try {
        const res = await adminFetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        revoke = URL.createObjectURL(blob);
        if (alive) setSrc(revoke);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [url]);

  if (failed) {
    return <p className="mt-2 text-xs text-fg-error">เปิดสลิปไม่สำเร็จ — ลองปิดแล้วเปิดรายการใหม่</p>;
  }
  if (!src) {
    return <p className="mt-2 text-xs text-fg-muted">กำลังโหลดสลิป...</p>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fetched privately as a blob
    <img
      src={src}
      alt="สลิปการโอนเงิน"
      className="mt-2 max-h-72 rounded border border-line-subtle object-contain"
    />
  );
}
