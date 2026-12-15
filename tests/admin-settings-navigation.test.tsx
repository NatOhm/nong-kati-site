// @vitest-environment jsdom
/**
 * T03 settings navigation + shared field gate (Batch 6A, 2026-11-27).
 *
 * Two contracts that the settings surface previously left to chance:
 *
 *  1. B05 — the open section is the one named by `?tab=`, so a copied link,
 *     a reload and Back all land on the same form. The old page read `?tab=`
 *     once and never wrote it, so switching sections produced a URL that
 *     described the previous one.
 *  2. T03 — a field's label labels its control. Settings sections rendered a
 *     bare `<label>` beside an input with no id: the visible text did not focus
 *     anything and screen readers announced an unlabelled edit box.
 *
 * The section panels are stubbed: this file is about the page's navigation and
 * the shared field contract, not about any one panel's payload.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/layout/AdminShell', () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/app/management/settings/sections/AnnouncementSettings', () => ({
  AnnouncementSettings: () => <div>panel-announcement</div>,
}));
vi.mock('@/app/management/settings/sections/AppearanceSettings', () => ({
  AppearanceSettings: () => <div>panel-appearance</div>,
}));
vi.mock('@/app/management/settings/sections/BannerSettings', () => ({
  BannerSettings: () => <div>panel-banner</div>,
}));
vi.mock('@/app/management/settings/sections/EmailSettings', () => ({
  EmailSettings: () => <div>panel-email</div>,
}));
vi.mock('@/app/management/settings/sections/ManualTransferSettings', () => ({
  ManualTransferSettings: () => <div>panel-manual-transfer</div>,
}));
vi.mock('@/app/management/settings/sections/NotificationSettings', () => ({
  NotificationSettings: () => <div>panel-notifications</div>,
}));
vi.mock('@/app/management/settings/sections/PaymentSettings', () => ({
  PaymentSettings: () => <div>panel-payment</div>,
}));
vi.mock('@/app/management/settings/sections/SecuritySettings', () => ({
  SecuritySettings: () => <div>panel-security</div>,
}));
vi.mock('@/app/management/settings/sections/StoreSettings', () => ({
  StoreSettings: () => <div>panel-store</div>,
}));
vi.mock('@/app/management/settings/sections/VatSettings', () => ({
  VatSettings: () => <div>panel-vat</div>,
}));

import AdminSettingsPage from '@/app/management/settings/page';
import { Field } from '@/app/management/settings/shared';

describe('settings navigation (B05)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/management/settings');
  });

  it('names the mounted section on the header save', () => {
    render(<AdminSettingsPage />);
    expect(screen.getByRole('button', { name: /บันทึก · ร้านค้า/ })).toBeTruthy();
    expect(screen.getByText('บันทึกเฉพาะส่วน “ร้านค้า”')).toBeTruthy();
  });

  it('writes the chosen section into ?tab= and follows Back', async () => {
    render(<AdminSettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'การชำระเงิน' }));

    expect(window.location.search).toBe('?tab=payment');
    expect(screen.getByText('panel-manual-transfer')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'การชำระเงิน' }).getAttribute('aria-current')).toBe(
      'page',
    );

    window.history.back();
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.getByText('panel-store')).toBeTruthy();
  });

  it.each(['announcement', 'banner', 'appearance'])('preserves the Storefront %s bookmark', (tab) => {
    window.history.replaceState(null, '', '/management/settings?tab=' + tab);
    render(<AdminSettingsPage />);
    expect(screen.getByText('panel-' + tab)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'กลับไปจัดการหน้าร้าน' }).getAttribute('href')).toBe(
      '/management/storefront',
    );
  });

  it('opens the section named by a deep link', () => {
    window.history.replaceState(null, '', '/management/settings?tab=security');
    render(<AdminSettingsPage />);
    expect(screen.getByText('panel-security')).toBeTruthy();
  });
});

describe('settings Field', () => {
  it('associates its label with the control and describes it', () => {
    render(
      <Field label="รหัสผ่านปัจจุบัน" hint="ต้องกรอกทุกครั้ง" error="รหัสผ่านปัจจุบันไม่ถูกต้อง">
        <input type="password" defaultValue="" />
      </Field>,
    );

    const input = screen.getByLabelText('รหัสผ่านปัจจุบัน');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids).toHaveLength(2);
    expect(document.getElementById(ids[0]!)?.textContent).toContain('ต้องกรอกทุกครั้ง');
    const error = document.getElementById(ids[1]!);
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent).toContain('ไม่ถูกต้อง');
  });

  it('does not mark a field invalid when it has no error', () => {
    render(
      <Field label="ชื่อร้านค้า">
        <input defaultValue="Nong-Kati" />
      </Field>,
    );
    const input = screen.getByLabelText('ชื่อร้านค้า');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });
});
