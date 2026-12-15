'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CheckCircle2, Save } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Admin3ConfirmDialog, Admin3PageHeader } from '@/components/admin3/shared';
import { cn } from '@/utils/cn';

import {
  TAB_GROUPS,
  TABS,
  type RegisterSaver,
  type SettingsSaver,
  type SettingsTab,
} from './shared';
import { AnnouncementSettings } from './sections/AnnouncementSettings';
import { AppearanceSettings } from './sections/AppearanceSettings';
import { BannerSettings } from './sections/BannerSettings';
import { EmailSettings } from './sections/EmailSettings';
import { ManualTransferSettings } from './sections/ManualTransferSettings';
import { NotificationSettings } from './sections/NotificationSettings';
import { PaymentSettings } from './sections/PaymentSettings';
import { SecuritySettings } from './sections/SecuritySettings';
import { StoreSettings } from './sections/StoreSettings';
import { VatSettings } from './sections/VatSettings';

export default function AdminSettingsPage(): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<SettingsTab>('store');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  // Every visible panel registers its real save here (the payment tab renders
  // two of them, so a single slot would silently drop one).
  const saversRef = useRef(new Set<SettingsSaver>());
  const [canSave, setCanSave] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** A save that changes money or security asks first (Phase 06). */
  const [confirmSave, setConfirmSave] = useState<'payment' | 'security' | null>(null);

  /** The tab named by `?tab=` when it is one of the nine real sections. */
  const tabFromUrl = useCallback((): SettingsTab | null => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    return tab && TABS.some((t) => t.id === tab) ? (tab as SettingsTab) : null;
  }, []);

  // Deep link support (e.g. forced password change after first login), plus
  // Back/Forward between sections. The URL is the record of the open section,
  // so a copied link or a reload lands where the admin was — without changing
  // the existing Store default when no tab is named.
  useEffect(() => {
    const initial = tabFromUrl();
    if (initial) setActiveTab(initial);
    const onPopState = (): void => {
      // No `?tab=` is the page's original Store default, not "leave the tab".
      setActiveTab(tabFromUrl() ?? 'store');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [tabFromUrl]);

  /** Switch sections and mirror the choice into `?tab=` (other params kept). */
  const selectTab = useCallback((tab: SettingsTab): void => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.pushState(null, '', `${url.pathname}?${url.searchParams.toString()}${url.hash}`);
  }, []);

  const registerSaver: RegisterSaver = useCallback((fn: SettingsSaver): (() => void) => {
    saversRef.current.add(fn);
    setCanSave(true);
    return () => {
      saversRef.current.delete(fn);
      setCanSave(saversRef.current.size > 0);
    };
  }, []);

  async function handleSave(skipConfirm = false) {
    const savers = [...saversRef.current];
    if (savers.length === 0 || saveState === 'saving') return;
    // Money and security settings name the section and its effect before the
    // write. Every other section keeps its direct save.
    if (!skipConfirm && (activeTab === 'payment' || activeTab === 'security')) {
      setConfirmSave(activeTab);
      return;
    }
    setSaveState('saving');
    setSaveError(null);
    try {
      // Sequential: each panel writes its own endpoint, one request at a time.
      for (const save of savers) await save();
      setSaveState('saved');
      setTimeout(() => setSaveState('idle'), 2000);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : null);
      setSaveState('error');
      setTimeout(() => setSaveState('idle'), 2500);
    }
  }

  const activeLabel = TABS.find((tab) => tab.id === activeTab)?.label ?? 'การตั้งค่า';
  const isStorefrontTab = activeTab === 'announcement' || activeTab === 'banner' || activeTab === 'appearance';
  const confirmLabel = confirmSave === 'payment' ? 'การชำระเงิน' : 'ความปลอดภัย';
  const confirmTarget =
    confirmSave === 'payment'
      ? [
          { label: 'ส่วนที่บันทึก', value: 'การชำระเงิน' },
          { label: 'มีผลกับ', value: 'หน้าชำระเงินและขั้นตอนตรวจสลิปของลูกค้า' },
        ]
      : [
          { label: 'ส่วนที่บันทึก', value: 'ความปลอดภัย' },
          { label: 'มีผลกับ', value: 'การเข้าสู่ระบบของผู้ดูแลทุกคน' },
        ];
  const confirmConsequences =
    confirmSave === 'payment'
      ? [
          'บันทึกช่องทางรับเงินและบัญชีรับโอนที่มีอยู่ในส่วนนี้',
          'ลูกค้าจะเห็นค่าที่บันทึกเมื่อเข้าชำระเงินครั้งถัดไป',
          'การตั้งค่าที่บันทึกไว้ก่อนหน้าจะถูกเขียนทับ',
          'ยังไม่มีอะไรถูกบันทึกจนกว่าจะกดยืนยัน',
        ]
      : [
          'บันทึกการตั้งค่าความปลอดภัยของบัญชีผู้ดูแล',
          'มีผลกับการเข้าสู่ระบบครั้งถัดไป — เซสชันที่เปิดอยู่ไม่ถูกตัดทันที',
          'การตั้งค่าที่บันทึกไว้ก่อนหน้าจะถูกเขียนทับ',
          'ยังไม่มีอะไรถูกบันทึกจนกว่าจะกดยืนยัน',
        ];

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'ตั้งค่า' }]}>
      <div className="space-y-[15px]">
        <Admin3PageHeader
          eyebrow="ตั้งค่า"
          title="ตั้งค่า"
          description="ข้อมูลร้าน การขาย หน้าร้าน และความปลอดภัย — แยกงานประจำวันออกจากงานขั้นสูง และบันทึกทีละส่วนเท่านั้น"
          actions={
          <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
            <button
              onClick={() => void handleSave()}
              disabled={!canSave || saveState === 'saving'}
              title={canSave ? undefined : 'ส่วนนี้ยังไม่รองรับการบันทึก'}
              aria-busy={saveState === 'saving'}
              className={cn(
                'flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors',
                canSave
                  ? 'bg-peach-500 text-white hover:bg-peach-400'
                  : 'cursor-not-allowed bg-surface text-fg-placeholder',
              )}
            >
              {saveState === 'saved' ? (
                <CheckCircle2 size={16} aria-hidden="true" />
              ) : (
                <Save size={16} aria-hidden="true" />
              )}
              {saveState === 'saving' && 'กำลังบันทึก…'}
              {saveState === 'saved' && 'บันทึกแล้ว!'}
              {saveState === 'error' && 'บันทึกไม่สำเร็จ'}
              {saveState === 'idle' && `บันทึก · ${activeLabel}`}
            </button>
            {/* The button names the mounted section, so "บันทึก" is never
                mistaken for a save of every settings tab at once. */}
            <p className="text-xs text-fg-placeholder">บันทึกเฉพาะส่วน “{activeLabel}”</p>
          </div>
          }
        />

        <p role="status" aria-live="polite" className="sr-only">
          {saveState === 'saved' ? `บันทึกส่วน ${activeLabel} แล้ว` : ''}
          {saveState === 'error' ? `บันทึกส่วน ${activeLabel} ไม่สำเร็จ` : ''}
        </p>

        {saveError && (
          <p
            role="alert"
            className="rounded-lg border border-error bg-error px-4 py-3 text-sm text-fg-error"
          >
            บันทึกส่วน “{activeLabel}” ไม่สำเร็จ: {saveError}
          </p>
        )}

        <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
          {/* Section chooser: a full-width scrollable row below lg (the old
              192px rail squeezed the form to ~180px at 390px), the rail at lg. */}
          <div className="w-full min-w-0 lg:w-48 lg:flex-shrink-0">
            <nav
              aria-label="หมวดการตั้งค่า"
              className="flex gap-1 overflow-x-auto border-b border-line-subtle pb-2 lg:flex-col lg:overflow-visible lg:border-0 lg:pb-0"
            >
              {TAB_GROUPS.map((group) => (
                <div key={group.id} className="contents">
                  <p className="hidden px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-[0.05em] text-fg-placeholder lg:block">
                    {group.label}
                  </p>
                  {group.tabs.map((tabId) => {
                    const tab = TABS.find((item) => item.id === tabId);
                    if (!tab) return null;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => selectTab(tab.id)}
                        aria-current={activeTab === tab.id ? 'page' : undefined}
                        className={cn(
                          'transition-smart flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium lg:w-full lg:gap-3',
                          activeTab === tab.id
                            ? 'border border-line-brand/30 bg-peach-100 text-fg-brand'
                            : 'border border-transparent text-fg-placeholder hover:bg-surface hover:text-fg',
                        )}
                      >
                        <Icon size={16} aria-hidden="true" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              ))}
              <Link
                href="/management/storefront"
                className="shrink-0 rounded-lg px-3 py-2.5 text-sm font-medium text-fg-brand hover:underline"
              >
                {isStorefrontTab ? 'กลับไปจัดการหน้าร้าน' : 'จัดการหน้าร้าน'}
              </Link>
            </nav>
          </div>

          {/* Tab Content */}
          <div
            id="settings-panel"
            role="region"
            aria-label={activeLabel}
            className="min-w-0 flex-1"
          >
            {activeTab === 'announcement' && <AnnouncementSettings registerSaver={registerSaver} />}
            {activeTab === 'banner' && <BannerSettings />}
            {activeTab === 'appearance' && <AppearanceSettings registerSaver={registerSaver} />}
            {activeTab === 'store' && <StoreSettings registerSaver={registerSaver} />}
            {activeTab === 'vat' && <VatSettings registerSaver={registerSaver} />}
            {activeTab === 'payment' && (
              <>
                <ManualTransferSettings registerSaver={registerSaver} />
                <PaymentSettings />
              </>
            )}
            {activeTab === 'email' && <EmailSettings />}
            {activeTab === 'security' && <SecuritySettings registerSaver={registerSaver} />}
            {activeTab === 'notifications' && (
              <NotificationSettings registerSaver={registerSaver} />
            )}
          </div>
        </div>

        {/* Related admin surfaces that are not settings tabs but belong to the
            same back-office job. Links only; no capability is duplicated. */}
        <section
          aria-labelledby="settings-related"
          className="rounded-[12px] border border-line-subtle bg-surface p-4"
        >
          <h2 id="settings-related" className="text-base font-semibold text-fg">
            หน้าจอที่เกี่ยวข้อง
          </h2>
          <p className="mt-0.5 text-sm text-fg-muted">
            ฟังก์ชันที่แยกหน้าจอของตัวเองอยู่แล้ว — ตั้งค่าไม่ทำซ้ำ แต่รวมทางเข้าไว้ที่นี่
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { href: '/management/staff', label: 'พนักงานและสิทธิ์', note: 'บัญชีทีม บทบาท และ 2FA' },
              { href: '/management/audit', label: 'Audit Log', note: 'ประวัติการกระทำในระบบ' },
              { href: '/management/pdpa', label: 'คำขอ PDPA', note: 'สิทธิ์ความเป็นส่วนตัวของลูกค้า' },
              { href: '/management/marketing', label: 'การตลาด', note: 'โปรโมชันและคูปอง' },
              { href: '/management/patch-notes', label: 'ข้อมูลระบบ', note: 'เวอร์ชันและบันทึกแพตช์' },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-start justify-between gap-2 rounded-[10px] border border-line-subtle bg-surface-base px-3 py-2.5 hover:bg-surface"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-fg">{item.label}</span>
                  <span className="block text-xs text-fg-muted">{item.note}</span>
                </span>
                <ArrowUpRight size={14} className="mt-0.5 shrink-0 text-fg-placeholder" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>

        <Admin3ConfirmDialog
          open={confirmSave !== null}
          title={`ยืนยันบันทึกส่วน “${confirmLabel}”`}
          target={confirmTarget}
          consequences={confirmConsequences}
          confirmLabel="ยืนยันบันทึก"
          tone="primary"
          busy={saveState === 'saving'}
          onConfirm={() => {
            setConfirmSave(null);
            void handleSave(true);
          }}
          onCancel={() => setConfirmSave(null)}
        />
      </div>
    </AdminShell>
  );
}
