'use client';

import { useEffect, useId, useState } from 'react';
import {
  CheckCircle,
  Eye,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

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
  productNameTh: string;
  skuCode: string;
  quantity: number;
  unitPriceThb: number;
  lineTotalThb: number;
  deliveryStatus: string;
  codesDelivered: number;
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
}: OrderDetailWorkspaceProps): React.JSX.Element {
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
        </section>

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
            <button
              type="button"
              onClick={() => onVerify(order.id, bankRef)}
              disabled={verifying || bankRefTooShort}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-jade-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-jade-500 disabled:opacity-60"
            >
              <CheckCircle size={16} aria-hidden="true" />
              {verifying
                ? 'กำลังยืนยัน...'
                : order.status === 'pending_manual_fulfilment'
                  ? 'ส่งโค้ดอีกครั้ง (หลังเติมสต๊อก)'
                  : 'ยืนยันการชำระเงิน — ส่งโค้ดทันที'}
            </button>
            <p className="mt-2 text-center text-xs text-fg-muted">
              ระบบจะตัดสต๊อกและส่งโค้ดให้ลูกค้าอัตโนมัติทันทีที่ยืนยัน
            </p>
          </section>
        )}

        {(order.status === 'completed' || order.status === 'refunded') && (
          <section className="border-t border-line-subtle pt-4">
            <button
              type="button"
              onClick={() => onResend(order.id)}
              disabled={resending}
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
                onClick={() => onRefund(order, draft)}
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
