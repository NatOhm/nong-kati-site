'use client';

import { useState, useEffect } from 'react';
import {
  Banknote,
  CreditCard,
  Smartphone,
  Wallet,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';

import { adminFetch } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import type { PaymentCapability } from '@/lib/payment/capability';

import { Section } from '../shared';
import { Slip2GoProbeCard } from './Slip2GoProbeCard';

/**
 * Payment settings — EFFECTIVE STATE ONLY.
 *
 * The old gateway editor saved PromptPay/Omise values that checkout and order
 * creation never read. This screen now reports what the runtime actually uses:
 * manual-transfer readiness, Opn/Omise gateway env readiness, slip auto-verify
 * providers, and wallet availability. Editing manual transfer stays in the
 * panel above this one; nothing here writes payment configuration.
 */

function StateBadge({ ready, readyLabel, notReadyLabel }: {
  ready: boolean;
  readyLabel: string;
  notReadyLabel: string;
}): React.JSX.Element {
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
        ready ? 'bg-jade-500/10 text-fg-success' : 'bg-coral-500/10 text-fg-error',
      )}
    >
      {ready ? <CheckCircle2 size={13} aria-hidden="true" /> : <AlertTriangle size={13} aria-hidden="true" />}
      {ready ? readyLabel : notReadyLabel}
    </span>
  );
}

export function PaymentSettings(): React.JSX.Element {
  const [capability, setCapability] = useState<PaymentCapability | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/v1/admin/settings/payment-gateway')
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<PaymentCapability>;
      })
      .then((data) => {
        if (!cancelled) setCapability(data);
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

  if (loading) {
    return (
      <Section
        title="ช่องทางชำระเงินที่ใช้งานจริง"
        subtitle="สถานะที่ระบบใช้จริง — หน้านี้แสดงอย่างเดียว ไม่ได้แก้ไขการชำระเงิน"
      >
        <p className="py-6 text-center text-sm text-fg-muted">กำลังโหลด...</p>
      </Section>
    );
  }

  if (!capability) {
    return (
      <Section
        title="ช่องทางชำระเงินที่ใช้งานจริง"
        subtitle="สถานะที่ระบบใช้จริง — หน้านี้แสดงอย่างเดียว ไม่ได้แก้ไขการชำระเงิน"
      >
        <div className="border-error bg-error flex items-center gap-2 rounded-lg border px-4 py-3 text-sm text-fg-error">
          <AlertTriangle size={16} /> โหลดสถานะการชำระเงินไม่สำเร็จ
          {error ? ` (${error})` : ''}
        </div>
      </Section>
    );
  }

  const manual = capability.manualTransfer;
  const manualDetail = manual.ready
    ? `พร้อมรับชำระ — ${
        manual.accountType === 'bank' ? 'บัญชีธนาคาร' : 'พร้อมเพย์'
      }${manual.autoTopupEnabled ? ' · เครดิตกระเป๋าอัตโนมัติจากสลิปเปิดอยู่' : ' · เครดิตกระเป๋าอัตโนมัติจากสลิปปิดอยู่'}`
    : !manual.enabled
      ? 'ยังไม่เปิดใช้งานโอนเงิน/แนบสลิป'
      : !manual.hasAccountName
        ? 'ยังไม่พร้อม — ยังไม่ได้กรอกชื่อบัญชีรับเงิน'
        : 'ยังไม่พร้อม — ยังไม่ได้กรอกเลขบัญชีรับเงิน';
  const slip = capability.slipVerification;

  return (
    <Section
      title="ช่องทางชำระเงินที่ใช้งานจริง"
      subtitle="สถานะที่ระบบใช้จริง — หน้านี้แสดงอย่างเดียว ไม่ได้แก้ไขการชำระเงิน"
    >
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line-subtle bg-surface p-4">
        <ShieldCheck size={20} className="shrink-0 text-fg-brand" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">ความพร้อมรับชำระสำหรับลูกค้าทั่วไป</p>
          <p className="mt-0.5 text-xs text-fg-muted">
            คำนวณจากช่องทางที่ใช้งานได้จริงตอนนี้ ไม่ได้อ่านค่าจากช่องกรอกเดิม
          </p>
        </div>
        <StateBadge
          ready={capability.readyForCheckout}
          readyLabel="พร้อมรับชำระ"
          notReadyLabel="ยังไม่มีช่องทางรับชำระ"
        />
      </div>

      <div className="rounded-lg border border-line-subtle bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-jade-500/15 text-jade-700">
              <Banknote size={20} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-fg">โอนเงินผ่านบัญชีร้าน / แนบสลิป</p>
              <p className="mt-0.5 text-xs text-fg-placeholder">{manualDetail}</p>
            </div>
          </div>
          <StateBadge ready={manual.ready} readyLabel="พร้อม" notReadyLabel="ไม่พร้อม" />
        </div>
        <p className="mt-3 text-xs text-fg-placeholder">
          ตั้งค่าบัญชีรับเงินได้ที่ส่วน “โอนเงิน / พร้อมเพย์” ด้านบนของแท็บนี้
        </p>
      </div>

      <div className="rounded-lg border border-line-subtle bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sapphire-400/15 text-sapphire-700">
              <Smartphone size={20} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-fg">PromptPay ผ่าน Omise / Opn</p>
              <p className="mt-0.5 text-xs text-fg-placeholder">
                {capability.gateway.configured
                  ? 'ตั้งค่าคีย์ใน environment ครบ — adapter พร้อมใช้งาน'
                  : 'ยังไม่ได้ตั้งค่าคีย์ Omise ใน environment — ช่องทางนี้ยังไม่พร้อม'}
              </p>
            </div>
          </div>
          <StateBadge
            ready={capability.gateway.configured}
            readyLabel="พร้อม"
            notReadyLabel="ไม่พร้อม"
          />
        </div>
      </div>

      <div className="rounded-lg border border-line-subtle bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-peach-100 text-fg-brand">
              <CreditCard size={20} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-fg">ตรวจสลิปอัตโนมัติ</p>
              <p className="mt-0.5 text-xs text-fg-placeholder">
                {slip.autoVerifyConfigured
                  ? `พร้อมตรวจอัตโนมัติผ่าน ${
                      slip.providers.slip2go ? 'Slip2Go' : 'SlipOK'
                    }${slip.providers.slip2go && slip.providers.slipok ? ' (มี SlipOK สำรอง)' : ''}`
                  : 'ยังไม่ได้ตั้งค่าผู้ให้บริการตรวจสลิป — สลิปจะรอทีมงานตรวจ'}
              </p>
            </div>
          </div>
          <StateBadge
            ready={slip.autoVerifyConfigured}
            readyLabel="พร้อม"
            notReadyLabel="ไม่พร้อม"
          />
        </div>
        <p className="mt-3 text-xs text-fg-placeholder">
          การตรวจสลิปอัตโนมัติยังต้องมีบัญชีรับเงินของร้านและนโยบายผู้รับเงินที่ถูกต้องด้วย
        </p>
      </div>

      <div className="rounded-lg border border-line-subtle bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-fg-secondary">
              <Wallet size={20} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-fg">กระเป๋าเงินลูกค้า</p>
              <p className="mt-0.5 text-xs text-fg-placeholder">
                ใช้ชำระได้เมื่อลูกค้าเข้าสู่ระบบ — ระบบตรวจยอดเงินจริงตอนชำระ
              </p>
            </div>
          </div>
          <span className="rounded-full bg-surface-sunken px-3 py-1 text-xs font-semibold text-fg-secondary">
            ตามสิทธิ์ลูกค้า
          </span>
        </div>
      </div>

      <Slip2GoProbeCard />
    </Section>
  );
}
