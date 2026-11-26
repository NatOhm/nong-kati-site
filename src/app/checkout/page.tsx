'use client';

import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Banknote, Clock, Construction } from 'lucide-react';

import { PageShell } from '@/components/layout/PageShell';
import { SiteMascot } from '@/components/ui/SiteMascot';
import { CheckoutStepper } from '@/components/checkout/CheckoutStepper';
import { ContactForm, type ContactFormData } from '@/components/checkout/ContactForm';
import { PaymentMethodSelector } from '@/components/checkout/PaymentMethodSelector';
import { PromptPayQR } from '@/components/checkout/PromptPayQR';
import { SlipUploadPanel } from '@/components/checkout/SlipUploadPanel';
import { OrderSummaryPanel } from '@/components/checkout/OrderSummaryPanel';
import { TrustBadgeRow } from '@/components/checkout/TrustBadgeRow';
import {
  DeliveredCodesDialog,
  type DeliveredCode,
} from '@/components/order/DeliveredCodesDialog';
import { CartIcon } from '@/components/cart/CartIcon';
import { useCart } from '@/hooks/useCart';
import { apiCreateOrder, apiInitiatePayment, apiPollPayment, type Order } from '@/api/orderClient';
import { formatThb } from '@/lib/pricing';
import { cn } from '@/utils/cn';
import { safeJson } from '@/lib/json';

/** Map internal error codes to Thai copy users can act on — never raw codes. */
function friendlyOrderError(err: unknown): string {
  const code = err instanceof Error ? err.message : '';
  switch (code) {
    case 'NO_PAYMENT_CHANNEL':
      return 'ช่องทางชำระเงินยังไม่เปิดให้ใช้งาน — ร้านปิดรับออเดอร์ชั่วคราว กรุณากลับมาใหม่ภายหลัง';
    case 'OUT_OF_STOCK':
      // Also true when another unpaid order is holding the last unit, so the
      // copy must not say "sold out forever" — the same item comes back on its
      // own. "ประมาณ", not "สูงสุด": release waits for the 10-minute sweep, so a
      // hold can run ~40 minutes.
      return 'สินค้าบางรายการไม่พอขายแล้ว — อาจมีลูกค้าท่านอื่นถือไว้ชั่วคราว (ประมาณ 30 นาที) กรุณาลองใหม่ภายหลัง หรือลบรายการนั้นออก';
    case 'CART_EMPTY':
      return 'ตะกร้าว่างเปล่า กรุณาเพิ่มสินค้าก่อนดำเนินการชำระเงิน';
    case 'INVALID_EMAIL':
      return 'รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
    case 'TOS_NOT_ACCEPTED':
      return 'กรุณายอมรับเงื่อนไขการใช้งานก่อนดำเนินการต่อ';
    case 'VARIANT_NOT_FOUND':
      return 'สินค้าบางรายการไม่พร้อมขายแล้ว — กรุณาลบออกจากตะกร้าแล้วเพิ่มใหม่';
    case 'PAYMENT_INIT_FAILED':
      return 'สร้างรายการชำระเงินไม่สำเร็จ กรุณาลองอีกครั้ง';
    case 'PAYMENT_UNAVAILABLE':
    case 'SERVICE_UNAVAILABLE':
      return 'ระบบ QR ยังไม่พร้อมใช้งาน — กรุณาใช้ช่องทางโอนเงินแล้วส่งสลิป หรือใช้เครดิตในกระเป๋า';
    default:
      return 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง หากยังมีปัญหาติดต่อฝ่ายสนับสนุน';
  }
}

/** Coupon error codes → Thai copy. */
const COUPON_ERRORS: Record<string, string> = {
  INACTIVE: 'โค้ดส่วนลดไม่ถูกต้องหรือถูกปิดใช้งาน',
  NOT_STARTED: 'โค้ดนี้ยังไม่เริ่มใช้ได้',
  EXPIRED: 'โค้ดนี้หมดอายุแล้ว',
  MIN_SPEND: 'ยอดซื้อไม่ถึงขั้นต่ำของโค้ดนี้',
  USAGE_LIMIT: 'โค้ดนี้ถูกใช้ครบจำนวนแล้ว',
  PROMOTION_NOT_STACKABLE: 'ตะกร้านี้มีโปรโมชั่นอัตโนมัติแล้ว ไม่สามารถใช้โค้ดส่วนลดร่วมกันได้',
  INVALID: 'กรุณากรอกโค้ดส่วนลด',
  NO_CODE: 'ไม่พบโค้ดส่วนลดที่ใช้ได้สำหรับคำสั่งซื้อนี้',
  PREVIEW_FAILED: 'ไม่สามารถตรวจสอบโค้ดได้ กรุณาลองใหม่',
};

/**
 * Checkout page — 2-step flow.
 * Step 1: Contact Info → creates order (pending_payment)
 * Step 2: Payment — manual bank transfer + slip upload (the production path
 * while the real Omise gateway is unimplemented — review High #2),
 * PromptPay QR when the gateway is available, or wallet credit.
 */
export default function CheckoutPage(): React.JSX.Element {
  const { cart, isLoaded, itemCount, clearCart } = useCart();
  const [step, setStep] = useState<1 | 2>(1);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [contactData, setContactData] = useState<ContactFormData | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'promptpay' | 'card' | 'wallet'>('promptpay');
  const [order, setOrder] = useState<Order | null>(null);
  const [slipUploadToken, setSlipUploadToken] = useState<string | null>(null);
  const [paymentState, setPaymentState] = useState<{
    attemptId: string;
    qrImageUrl?: string;
    qrExpiresAt?: Date;
    gatewayRef?: string;
    status: 'pending' | 'polling' | 'succeeded' | 'expired' | 'failed';
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slipEnabled, setSlipEnabled] = useState(false);
  /** Set once automatic slip verification confirms the order — the checkout
   *  flips to the paid state instead of leaving the upload panel up. */
  const [slipConfirmed, setSlipConfirmed] = useState<
    'confirmed' | 'pending_manual_fulfilment' | null
  >(null);
  const [manualInfo, setManualInfo] = useState<{
    enabled: boolean;
    accountName: string | null;
    accountNumber: string | null;
    accountType: 'promptpay' | 'bank';
    bankName: string | null;
    qrImageUrl?: string | null;
  } | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponApplied, setCouponApplied] = useState<{ code: string; discountThb: number } | null>(
    null,
  );
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [pricingPreview, setPricingPreview] = useState<{
    grossSubtotalThb: number;
    promotionDiscountThb: number;
    couponDiscountThb: number;
    totalAmountThb: number;
    vatAmountThb: number;
    vatEnabled: boolean;
    vatRate: number;
  } | null>(null);
  // Store-wide ใบกำกับภาษี switch — default true so a failed probe never hides
  // a request surface the store actually offers.
  const [taxInvoiceEnabled, setTaxInvoiceEnabled] = useState(true);
  const [walletBalanceThb, setWalletBalanceThb] = useState<number | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletMsg, setWalletMsg] = useState<string | null>(null);
  // Receipt dialog after a credit payment: codes in hand, no page hunt.
  const [walletReceipt, setWalletReceipt] = useState<{
    orderNumber: string;
    orderUrl: string;
    codes: DeliveredCode[];
  } | null>(null);

  // Keep the displayed cart total on the same server pricing path as order
  // creation, including tier pricing, automatic promotions, coupons, and VAT.
  useEffect(() => {
    if (!cart || cart.items.length === 0) {
      setPricingPreview(null);
      return;
    }
    const controller = new AbortController();
    fetch('/api/v1/orders/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        customerEmail: contactData?.email ?? '',
        items: cart.items.map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
        ...(couponApplied?.code ? { couponCode: couponApplied.code } : {}),
      }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((preview) => {
        if (preview && !controller.signal.aborted) setPricingPreview(preview);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [cart, couponApplied, contactData]);

  // ใบกำกับภาษี availability — one public read, independent of the cart.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/settings/tax-invoice', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ enabled?: boolean }>) : null))
      .then((d) => {
        if (!cancelled && d && typeof d.enabled === 'boolean') setTaxInvoiceEnabled(d.enabled);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Wallet balance — fetched once for logged-in customers (the wallet option
  // is hidden for guests).
  //
  // The session cookie is httpOnly, so a guest cannot be recognised from JS;
  // asking `/api/v1/wallet` directly answered 401 on EVERY guest visit and the
  // browser logged it as a failed resource — noise on the payment screen that
  // buried real errors. `/api/v1/auth/me` answers 200 `{ customer: null }` for a
  // guest, so it decides whether the balance is worth asking for.
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    const load = async (): Promise<void> => {
      let signedIn = false;
      try {
        const me = await fetch('/api/v1/auth/me', { credentials: 'include', cache: 'no-store' });
        const who = me.ok ? ((await me.json()) as { customer?: unknown }) : null;
        signedIn = Boolean(who?.customer);
      } catch {
        signedIn = false;
      }
      if (!signedIn || cancelled) {
        if (!cancelled) setWalletBalanceThb(null);
        return;
      }
      try {
        const res = await fetch('/api/v1/wallet', { credentials: 'include' });
        const data = res.ok ? ((await res.json()) as { balanceThb?: number }) : null;
        if (!cancelled) {
          setWalletBalanceThb(typeof data?.balanceThb === 'number' ? data.balanceThb : null);
        }
      } catch {
        if (!cancelled) setWalletBalanceThb(null);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [isLoaded]);

  // Automatic slip verification availability — the panel renders only when
  // the server has NK_SLIP_OK_KEY configured; otherwise the manual admin
  // confirm fallback applies unchanged.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/payments/slip-verify', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { enabled?: boolean } | null) => {
        if (!cancelled) setSlipEnabled(Boolean(d?.enabled));
      })
      .catch(() => {
        if (!cancelled) setSlipEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Manual transfer instructions (admin-configured) — the fallback payment
  // path shown while the real Omise gateway is not implemented.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/payments/manual-info')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            enabled: boolean;
            accountName: string | null;
            accountNumber: string | null;
            accountType: 'promptpay' | 'bank';
            bankName: string | null;
            qrImageUrl?: string | null;
          } | null,
        ) => {
          if (!cancelled) setManualInfo(d && d.enabled ? d : null);
        },
      )
      .catch(() => {
        if (!cancelled) setManualInfo(null);
      });
  }, []);

  // Validate + stage a coupon code via the authoritative preview endpoint.
  // This resolves tier/VAT/promotions/coupon/server totals in one call, so
  // the displayed discount matches what order creation will persist.
  const handleApplyCoupon = useCallback(async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code || !cart) return;
    setCouponMsg(null);
    try {
      const res = await fetch('/api/v1/orders/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerEmail: '', // guest checkout — tier resolved from coupon customer if needed
          items: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          couponCode: code,
        }),
      });
      const data = await res.json();
      if (data?.couponCheck?.ok) {
        setCouponApplied({ code, discountThb: data.couponCheck.discountThb });
        setCouponMsg(`ใช้โค้ด ${code} แล้ว — ลด ${formatThb(data.couponCheck.discountThb)}`);
      } else if (data?.error?.code === 'PREVIEW_FAILED' || data?.couponCheck?.error === 'NO_CODE') {
        const couponErrorKey: string = data?.couponCheck?.error ?? 'PREVIEW_FAILED';
        setCouponApplied(null);
        const fallbackMsg = COUPON_ERRORS['PREVIEW_FAILED'];
        setCouponMsg(COUPON_ERRORS[couponErrorKey] ?? fallbackMsg ?? null);
      } else {
        setCouponApplied(null);
        setCouponMsg(COUPON_ERRORS[data?.couponCheck?.error as string] ?? 'โค้ดส่วนลดไม่ถูกต้อง');
      }
    } catch {
      setCouponMsg('ตรวจสอบโค้ดไม่สำเร็จ กรุณาลองใหม่');
    }
  }, [couponInput, cart]);

  // Step 1: Submit contact info → create order → advance to Step 2
  const handleContactSubmit = useCallback(
    async (data: ContactFormData) => {
      if (!cart || cart.items.length === 0) {
        setError('ตะกร้าว่างเปล่า กรุณาเพิ่มสินค้าก่อนดำเนินการชำระเงิน');
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const result = await apiCreateOrder(
          {
            email: data.email,
            ...(data.phone ? { phone: data.phone } : {}),
            marketingOptIn: data.marketingOptIn,
            tosAccepted: data.tosAccepted,
            requiresTaxInvoice: data.requiresTaxInvoice,
            ...(data.requiresTaxInvoice
              ? { taxInvoiceName: data.taxInvoiceName, taxInvoiceTaxId: data.taxInvoiceTaxId }
              : {}),
          },
          cart,
          couponApplied?.code,
        );

        setContactData(data);
        setOrder(result.order);
        setSlipUploadToken(result.slipUploadToken ?? null);
        setCompletedSteps([1]);
        setStep(2);
      } catch (err) {
        setError(friendlyOrderError(err));
      } finally {
        setLoading(false);
      }
    },
    [cart, couponApplied],
  );

  // Poll payment status (every 3 seconds for PromptPay)
  const startPaymentPolling = useCallback((attemptId: string) => {
    const interval = setInterval(async () => {
      try {
        const status = await apiPollPayment(attemptId);
        if (status.status === 'succeeded') {
          clearInterval(interval);
          setPaymentState((prev) => (prev ? { ...prev, status: 'succeeded' } : null));
          // The order is paid: drop it from the cart before navigating away, or
          // the confirmation page (and every later visit) still shows a cart
          // badge for an item already bought. Slip and credit payments already
          // clear it; the QR path navigated straight out and left it behind.
          clearCart();
          // Redirect to confirmation
          if (status.confirmationUuid) {
            window.location.href = `/checkout/confirmation/${status.confirmationUuid}`;
          }
        }
      } catch {
        // transient poll failure — retry on next tick
      }
    }, 3000);

    // Stop polling after 15 minutes (QR expiry)
    setTimeout(() => clearInterval(interval), 15 * 60 * 1000);
  }, [clearCart]);

  // Initiate payment
  const handleInitiatePayment = useCallback(
    async (orderId: string) => {
      setLoading(true);
      setError(null);

      try {
        const result = await apiInitiatePayment(orderId);

        setPaymentState({
          attemptId: result.paymentAttemptId,
          qrImageUrl: result.qrImageUrl as string | undefined,
          qrExpiresAt: result.qrExpiresAt ? new Date(result.qrExpiresAt) : undefined,
          gatewayRef: result.gatewayRef as string | undefined,
          status: 'pending',
        } as any);

        // Start polling for PromptPay
        if (result.qrExpiresAt) {
          startPaymentPolling(result.paymentAttemptId);
        }
      } catch (err) {
        setError(friendlyOrderError(err));
      } finally {
        setLoading(false);
      }
    },
    [startPaymentPolling],
  );

  /**
   * Pay with wallet credit. On ANY failure (insufficient balance, race,
   * server hiccup) the UI automatically falls back to the PromptPay QR so
   * the customer always has a way to pay — the wallet attempt never leaves
   * a half-state (server-side it's one atomic transaction).
   */
  const handleWalletPay = useCallback(async () => {
    if (!order || walletBusy) return;
    setWalletBusy(true);
    setWalletMsg(null);
    setError(null);
    try {
      const res = await fetch(`/api/v1/orders/${order.id}/pay-wallet`, {
        method: 'POST',
        credentials: 'include',
      });
      const body = await safeJson<{
        success?: boolean;
        code?: string;
        orderNumber?: string;
        codes?: DeliveredCode[];
        error?: { code?: string };
      }>(res);
      if (res.ok && body.success) {
        clearCart();
        const confirmationUrl = `/checkout/confirmation/${order.confirmationUuid}`;
        // Show what they just bought instead of navigating away from it. If the
        // server could not read the codes back (rare), fall through to the
        // confirmation page rather than showing an empty dialog.
        if (body.codes && body.codes.length > 0) {
          setWalletReceipt({
            orderNumber: body.orderNumber ?? order.orderNumber,
            orderUrl: confirmationUrl,
            codes: body.codes,
          });
          return;
        }
        window.location.href = confirmationUrl;
        return;
      }
      const code = body.error?.code ?? 'WALLET_PAY_FAILED';
      if (code === 'INSUFFICIENT_BALANCE') {
        setWalletMsg('ยอดเครดิตไม่พอ — เลือกชำระผ่าน PromptPay แทนได้เลย');
      } else if (code === 'ORDER_NOT_PAYABLE') {
        setWalletMsg('คำสั่งซื้อนี้ชำระเงินแล้วหรือถูกยกเลิก');
      } else {
        // Any unexpected failure → fall back to PromptPay automatically.
        setWalletMsg('ระบบเครดิตขัดข้องชั่วคราว — กรุณาชำระผ่าน PromptPay แทน');
        setPaymentMethod('promptpay');
        await handleInitiatePayment(order.id);
      }
    } catch {
      setWalletMsg('ระบบเครดิตขัดข้องชั่วคราว — กรุณาชำระผ่าน PromptPay แทน');
      setPaymentMethod('promptpay');
      await handleInitiatePayment(order.id);
    } finally {
      setWalletBusy(false);
    }
  }, [order, walletBusy, clearCart, handleInitiatePayment]);

  // Handle QR expiry
  /** Slip verified (or verified-but-parked): the panel above now shows the
   *  product + code, so all the page has to do is drop the cart and keep the
   *  paid state. Client feedback: "can the product be shown on the webpage
   *  when payment transaction is correct and fulfil". */
  const handleSlipConfirmed = useCallback(
    (status: 'confirmed' | 'pending_manual_fulfilment') => {
      setSlipConfirmed(status);
      clearCart();
    },
    [clearCart],
  );

  const handleQrExpire = useCallback(() => {
    setPaymentState((prev) => (prev ? { ...prev, status: 'expired' } : null));
  }, []);

  // Step click handler
  const handleStepClick = useCallback((targetStep: number) => {
    if (targetStep === 1) {
      setStep(1);
    }
  }, []);

  // Paid-with-credit receipt. Rendered by BOTH branches below: a successful
  // wallet payment clears the cart, and the empty-cart screen is exactly the
  // state the customer is in one render later — the dialog used to live only
  // after the cart-has-items guard, so it never appeared at all.
  const receiptDialog = walletReceipt ? (
    <DeliveredCodesDialog
      orderNumber={walletReceipt.orderNumber}
      orderUrl={walletReceipt.orderUrl}
      codes={walletReceipt.codes}
      onClose={() => {
        const target = walletReceipt.orderUrl;
        setWalletReceipt(null);
        window.location.href = target;
      }}
    />
  ) : null;

  // Cart still hydrating (review 2026-09-26 #5): render a stable loading
  // shell — NEVER flash the contact form/stepper before we know the cart
  // state, which caused a layout jump and bogus form exposure on slow loads.
  if (!isLoaded) {
    return (
      <PageShell>
        <div className="mx-auto max-w-2xl space-y-4 py-12" aria-busy="true" aria-live="polite">
          <span className="sr-only">กำลังโหลดตะกร้า…</span>
          <div className="h-8 w-1/3 animate-pulse rounded-lg bg-surface-elevated" />
          <div className="h-40 animate-pulse rounded-xl bg-surface-elevated" />
          <div className="h-64 animate-pulse rounded-xl bg-surface-elevated" />
        </div>
      </PageShell>
    );
  }

  // The paid state has to outlive the cart. Slip verification clears the cart
  // the moment the order confirms, and the old early return then swapped the
  // whole page for "ตะกร้าว่างเปล่า" — unmounting SlipUploadPanel along with the
  // codes it had just rendered (client report 2026-11-14: "ชำระเงินแล้วโค้ดยังไม่เด้ง").
  const paidJustNow =
    slipConfirmed !== null || walletReceipt !== null || paymentState?.status === 'succeeded';

  // Redirect if cart is empty and nothing was paid in this session.
  if ((!cart || cart.items.length === 0) && !paidJustNow) {
    return (
      <PageShell>
        {receiptDialog}
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <SiteMascot size={120} className="mascot-wave mb-6" />
          <h1 className="mb-4 text-2xl font-bold text-fg">ตะกร้าว่างเปล่า</h1>
          <p className="mb-6 text-fg-placeholder">
            น้องแฮมสเตอร์ขอสินค้าหน่อย — เพิ่มสินค้าในตะกร้าก่อนชำระเงินนะ
          </p>
          {/* Recovery goes to the catalog, not the homepage (audit #1). */}
          <Link
            href="/search"
            className="inline-flex items-center gap-2 rounded-md bg-peach-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-peach-400"
          >
            <ArrowLeft size={16} />
            เลือกซื้อสินค้า
          </Link>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      {/* Header */}
      <div className="flex items-center justify-between py-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-sm text-fg-placeholder hover:text-fg-brand"
        >
          <ArrowLeft size={16} />
          กลับ
        </Link>
        <h1 className="font-display text-xl font-bold text-fg">ชำระเงิน</h1>
        <CartIcon count={itemCount} />
      </div>

      {/* Stepper */}
      <div className="mb-8">
        <CheckoutStepper
          currentStep={step}
          completedSteps={completedSteps}
          onStepClick={handleStepClick}
        />
      </div>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="border-error bg-error mb-6 rounded-md border px-4 py-3 text-sm text-fg-error"
        >
          {error}
        </div>
      )}

      {/* Content */}
      {receiptDialog}

      <div className="grid gap-8 pb-16 md:grid-cols-[1fr_360px]">
        {/* Main area */}
        <div>
          {step === 1 && (
            <div className="rounded-md border border-line-subtle bg-surface p-6">
              <h2 className="mb-4 text-lg font-semibold text-fg">ข้อมูลการติดต่อ</h2>
              <ContactForm
                onSubmit={handleContactSubmit}
                loading={loading}
                taxInvoiceEnabled={taxInvoiceEnabled}
              />

              {/* Coupon code (คูปองส่วนลด) */}
              <div className="mt-6 border-t border-line-subtle pt-4">
                <label htmlFor="coupon-code" className="mb-1.5 block text-sm font-medium text-fg">
                  โค้ดส่วนลด (ถ้ามี)
                </label>
                <div className="flex gap-2">
                  <input
                    id="coupon-code"
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="เช่น SUMMER10"
                    className="h-10 flex-1 rounded-md border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-placeholder focus:border-clay-400"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={!couponInput.trim()}
                    className="h-10 shrink-0 rounded-md bg-surface-brand px-4 text-sm font-semibold text-fg-inverse transition-colors hover:opacity-90 disabled:opacity-50"
                  >
                    ใช้โค้ด
                  </button>
                </div>
                {couponMsg && (
                  <p
                    className={cn(
                      'mt-1.5 text-xs',
                      couponApplied ? 'text-fg-success' : 'text-fg-error',
                    )}
                  >
                    {couponMsg}
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="rounded-md border border-line-subtle bg-surface p-6">
              {/* Which order is this payment for? Buying the same app twice
                  produced two identical payment screens with no way to tell
                  them apart (client report 2026-11-14). */}
              {order && (
                <div className="mb-5 rounded-md border border-line-brand bg-surface-brand-subtle px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs text-fg-secondary">คำสั่งซื้อ</p>
                    <p className="font-mono text-sm font-bold text-fg-brand">
                      {order.orderNumber}
                    </p>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-baseline justify-between gap-3 text-sm text-fg"
                      >
                        <span className="min-w-0 truncate">
                          {item.productNameTh}
                          {item.quantity > 1 ? ` × ${item.quantity}` : ''}
                        </span>
                        <span className="shrink-0 text-fg-secondary">
                          {formatThb(item.lineTotalThb)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Security review [High]: no actionable payment channel → say
                  so honestly instead of stranding the customer on step 2. */}
              {paymentMethod === 'promptpay' && !paymentState?.qrImageUrl && !manualInfo && (
                <div
                  role="alert"
                  className="border-error bg-error mb-6 rounded-md border px-4 py-3 text-sm text-fg-error"
                >
                  <p className="font-semibold">ยังไม่มีช่องทางชำระเงินที่ใช้ได้ในขณะนี้</p>
                  <p className="mt-1">
                    ออเดอร์ของคุณถูกบันทึกไว้แล้ว แต่ร้านยังไม่เปิดช่องทางชำระเงิน —
                    ทีมงานจะติดต่อกลับทางอีเมล หรือกลับมาที่หน้านี้ใหม่ภายหลัง
                  </p>
                </div>
              )}
              {/* Payment method selector */}
              <PaymentMethodSelector
                selected={paymentMethod}
                onChange={setPaymentMethod}
                disabled={!!paymentState || walletBusy}
                walletBalanceThb={walletBalanceThb}
              />

              {/* Wallet pay panel */}
              {paymentMethod === 'wallet' && (
                <div className="mt-6">
                  <div className="rounded-md border border-line-brand bg-surface-brand-subtle p-4">
                    <p className="text-sm text-fg">
                      ยอดชำระ {formatThb(order?.totalAmountThb ?? 0)} จะถูกหักจากเครดิต (
                      {formatThb(walletBalanceThb ?? 0)}) ทันที — โค้ดส่งถึงหน้าถัดไปเลย
                    </p>
                    {walletMsg && (
                      <p className="border-error bg-error mt-2 rounded-md border px-3 py-2 text-xs text-fg-error">
                        {walletMsg}
                      </p>
                    )}
                    <button
                      onClick={() => void handleWalletPay()}
                      disabled={walletBusy || !!paymentState}
                      className="mt-3 w-full rounded-md bg-peach-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-peach-400 disabled:opacity-50"
                    >
                      {walletBusy ? 'กำลังตัดเครดิต...' : 'ยืนยันชำระด้วยเครดิต'}
                    </button>
                  </div>
                </div>
              )}

              {/* Manual transfer — production path while the real Omise
                  gateway is not implemented (review High #2): the customer
                  transfers to the store account and uploads the slip; the
                  admin (or SlipOK) confirms. */}
              {paymentMethod === 'promptpay' && !paymentState?.qrImageUrl && manualInfo && (
                <div className="mt-6 space-y-4">
                  <div className="rounded-md border border-line-brand bg-surface-brand-subtle p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                      <div className="flex flex-1 items-start gap-3">
                        <Banknote size={20} className="mt-0.5 shrink-0 text-fg-brand" />
                        <div className="text-sm">
                          <p className="font-semibold text-fg">
                            {manualInfo.accountType === 'bank'
                              ? 'โอนเงินผ่านธนาคาร'
                              : 'โอนเงินผ่านพร้อมเพย์'}
                          </p>
                          <p className="mt-1 text-fg">
                            โอนยอด <strong>{formatThb(order?.totalAmountThb ?? 0)}</strong>{' '}
                            ไปยังบัญชีด้านล่าง แล้วอัปโหลดสลิปเพื่อยืนยันการชำระเงิน
                          </p>
                          {/* Account rows sit on bg-surface so the secondary
                              label keeps 4.5:1 on the brand tint's parent. */}
                          <dl className="mt-3 space-y-1 rounded-md bg-surface p-3">
                            <div className="flex gap-2">
                              <dt className="text-fg-secondary">ชื่อบัญชี:</dt>
                              <dd className="font-medium text-fg">{manualInfo.accountName}</dd>
                            </div>
                            <div className="flex gap-2">
                              <dt className="text-fg-secondary">
                                {manualInfo.accountType === 'bank'
                                  ? 'เลขบัญชี:'
                                  : 'เบอร์พร้อมเพย์ / เลขบัตร:'}
                              </dt>
                              <dd className="font-mono font-medium text-fg">
                                {manualInfo.accountNumber}
                              </dd>
                            </div>
                            {manualInfo.accountType === 'bank' && manualInfo.bankName && (
                              <div className="flex gap-2">
                                <dt className="text-fg-secondary">ธนาคาร:</dt>
                                <dd className="font-medium text-fg">{manualInfo.bankName}</dd>
                              </div>
                            )}
                          </dl>
                        </div>
                      </div>
                      {manualInfo.qrImageUrl && (
                        <div className="shrink-0 self-center rounded-lg border border-line-subtle bg-surface p-2 sm:self-start">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={manualInfo.qrImageUrl}
                            alt="ภาพ QR สำหรับโอนเงินของร้าน"
                            className="h-40 w-40 object-contain"
                          />
                          <p className="mt-1 text-center text-[10px] text-fg-placeholder">
                            สแกนด้วยแอปธนาคาร
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Kept mounted AFTER confirmation on purpose: the panel is what
                      renders the delivered product + code, so gating it on
                      !slipConfirmed unmounted the codes the instant they arrived. */}
                  {order && paymentState?.status !== 'succeeded' && (
                    <SlipUploadPanel
                      orderId={order.id}
                      orderNumber={order.orderNumber}
                      slipUploadToken={slipUploadToken}
                      slipVerifyEnabled={slipEnabled}
                      onConfirmed={handleSlipConfirmed}
                    />
                  )}
                  {slipConfirmed && (
                    <div
                      className="rounded-md border border-jade-500/40 bg-jade-500/15 px-4 py-3 text-sm text-jade-700 dark:text-jade-200"
                      role="status"
                    >
                      {slipConfirmed === 'confirmed'
                        ? '✓ ตรวจสลิปผ่าน — ชำระเงินเรียบร้อย โค้ดของคุณอยู่ด้านบน'
                        : '✓ ตรวจสลิปแล้ว — สินค้าบางรายการกำลังรอเติมโค้ด แอดมินจะจัดส่งให้เร็วที่สุด'}
                    </div>
                  )}
                </div>
              )}

              {/* Payment display */}
              {paymentMethod === 'promptpay' &&
                paymentState?.qrImageUrl &&
                paymentState.qrExpiresAt && (
                  <div className="mt-6">
                    <PromptPayQR
                      qrDataUrl={paymentState.qrImageUrl}
                      amount={order?.totalAmountThb ?? 0}
                      expiresAt={paymentState.qrExpiresAt}
                      onExpire={handleQrExpire}
                    />

                    {/* Slip upload — ALWAYS available for pending PromptPay:
                        auto-verify first when SlipOK is on, otherwise the
                        slip goes straight to the admin for manual check. */}
                    {order && paymentState.status !== 'succeeded' && (
                      <SlipUploadPanel
                        orderId={order.id}
                        orderNumber={order.orderNumber}
                        slipUploadToken={slipUploadToken}
                        slipVerifyEnabled={slipEnabled}
                        onConfirmed={handleSlipConfirmed}
                      />
                    )}

                    {slipConfirmed && (
                      <div
                        className="mt-4 rounded-md border border-jade-500/40 bg-jade-500/15 px-4 py-3 text-sm text-jade-700 dark:text-jade-200"
                        role="status"
                      >
                        {slipConfirmed === 'confirmed'
                          ? '✓ ตรวจสลิปผ่าน — ชำระเงินเรียบร้อย โค้ดของคุณอยู่ด้านบน'
                          : '✓ ตรวจสลิปแล้ว — สินค้าบางรายการกำลังรอเติมโค้ด แอดมินจะจัดส่งให้เร็วที่สุด'}
                      </div>
                    )}

                    {/* Status messages */}
                    {paymentState.status === 'succeeded' && (
                      <div className="mt-4 rounded-md border border-jade-500/40 bg-jade-500/15 px-4 py-3 text-sm text-jade-700 dark:text-jade-200">
                        ✓ การชำระเงินสำเร็จ — กำลังดำเนินการส่งโค้ด
                      </div>
                    )}
                    {paymentState.status === 'expired' && (
                      <div className="mt-4 space-y-3">
                        <div className="border-error bg-error rounded-md border px-4 py-3 text-sm text-fg-error">
                          QR หมดอายุ — กรุณาสร้าง QR ใหม่
                        </div>
                        <button
                          onClick={() => order && handleInitiatePayment(order.id)}
                          className="w-full rounded-md bg-peach-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-peach-400"
                        >
                          สร้าง QR ใหม่
                        </button>
                      </div>
                    )}
                  </div>
                )}

              {/* Card payment placeholder */}
              {paymentMethod === 'card' && (
                <div className="mt-6">
                  <div className="rounded-md border border-line-brand bg-surface-brand-subtle px-4 py-6 text-center">
                    <Construction size={24} className="mx-auto mb-2 text-fg-brand" />
                    <p className="text-sm text-fg-brand">
                      ระบบชำระเงินด้วยบัตรเครดิตจะพร้อมใช้งานในเร็วๆ นี้
                    </p>
                    <p className="mt-1 text-xs text-fg">
                      ฿{(order?.totalAmountThb ?? 0).toLocaleString()} — รองรับ Visa, Mastercard
                      (3DS2)
                    </p>
                  </div>
                </div>
              )}

              {/* Back to Step 1 */}
              {!paymentState && !slipConfirmed && (
                <button
                  onClick={() => setStep(1)}
                  className="mt-6 w-full rounded-md border border-line bg-surface px-5 py-2.5 text-sm font-medium text-fg-secondary hover:border-clay-400 hover:text-fg"
                >
                  กลับไปแก้ไขข้อมูล
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sidebar — Order Summary */}
        <div className="space-y-4">
          {cart && cart.items.length > 0 && (
            <OrderSummaryPanel
              items={cart.items}
              subtotalThb={order?.subtotalThb ?? pricingPreview?.grossSubtotalThb}
              discountThb={order
                ? order.discountThb + order.promotionDiscountThb
                : (pricingPreview?.promotionDiscountThb ?? 0) + (pricingPreview?.couponDiscountThb ?? 0)}
              vatAmountThb={order?.vatAmountThb ?? pricingPreview?.vatAmountThb}
              totalAmountThb={order?.totalAmountThb ?? pricingPreview?.totalAmountThb}
              vatEnabled={order?.vatEnabled ?? pricingPreview?.vatEnabled}
              vatRate={order?.vatRate ?? pricingPreview?.vatRate}
            />
          )}
          <TrustBadgeRow />
        </div>
      </div>
    </PageShell>
  );
}
