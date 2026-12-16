// @vitest-environment jsdom
/**
 * T07 authentication presentation gate (Batch 6A, 2026-11-27).
 *
 * The credential form used to label its inputs with a bare `<label>` (no
 * `htmlFor`) and announce failures inside an anonymous div; the verification
 * step had no `<label>` at all. This gate pins what an assistive-technology
 * user now gets, without touching the authentication flow:
 *
 *  - every credential control has a real accessible name;
 *  - the password reveal is a pressed toggle, not an unlabelled icon;
 *  - a rejected sign-in is announced as an alert with the approved Thai copy.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
}));

vi.mock('@/components/brand/BrandImage', () => ({
  BrandImage: () => <span data-testid="brand" />,
}));

vi.mock('@/lib/adminSession', () => ({
  hasAdminSession: () => false,
  setAdminRemembered: vi.fn(),
}));

import AdminLoginPage from '@/app/management/login/page';

describe('admin login surface (T07)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    push.mockReset();
    replace.mockReset();
  });

  it('labels every credential control and keeps the remember choice native', () => {
    render(<AdminLoginPage />);

    expect(screen.getByLabelText('อีเมล')).toBeTruthy();
    expect(screen.getByLabelText('รหัสผ่าน')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /จดจำการเข้าสู่ระบบ/ })).toBeTruthy();
  });

  it('announces the password reveal state', async () => {
    render(<AdminLoginPage />);

    const show = screen.getByRole('button', { name: 'แสดงรหัสผ่าน' });
    expect(show.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(show);

    const hide = screen.getByRole('button', { name: 'ซ่อนรหัสผ่าน' });
    expect(hide.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('รหัสผ่าน').getAttribute('type')).toBe('text');
  });

  it('announces invalid credentials as an alert, not an anonymous div', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: false, error: 'INVALID_CREDENTIALS' }),
      })),
    );

    render(<AdminLoginPage />);
    await userEvent.type(screen.getByLabelText('อีเมล'), 'admin@example.test');
    await userEvent.type(screen.getByLabelText('รหัสผ่าน'), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('อีเมลหรือรหัสผ่านของบัญชีผู้ดูแลไม่ถูกต้อง');
    expect(alert.id).toBe('login-error');
    vi.unstubAllGlobals();
  });
});
