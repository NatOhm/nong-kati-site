'use client';

/**
 * Customer Registration Page — 08-auth.md §4.1.
 * Email + password registration.
 */

import { useState } from 'react';
import Link from 'next/link';
import { UserPlus, Mail, Lock, Eye, EyeOff } from 'lucide-react';

export default function RegisterPage(): React.JSX.Element {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (password !== confirmPassword) {
      setError('รหัสผ่านไม่ตรงกัน');
      setLoading(false);
      return;
    }

    if (password.length < 8) {
      setError('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, fullName: fullName || undefined, marketingOptIn }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        // New account whose mail could not be delivered is signed in directly.
        if (data.autoLogin) {
          window.location.href = '/account/dashboard';
          return;
        }
        // Otherwise (and for an address that already had an account) the route
        // answers identically and mails a sign-in link — the same screen for
        // both, so the form cannot be used to test whether an email exists.
        setSuccess(true);
        setLoading(false);
        return;
      }
      setError(
        data.error === 'PASSWORD_TOO_SHORT'
          ? 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร'
          : data.error === 'EMAIL_DELIVERY_UNAVAILABLE'
            ? 'ระบบส่งอีเมลขัดข้องชั่วคราว — กรุณาลองอีกครั้งในภายหลัง'
            : 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง',
      );
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
    }

    setLoading(false);
  };

  if (success) {
    return (
      <div className="flex min-h-[80vh] items-center justify-center px-4">
        <div className="w-full max-w-md text-center">
          <div className="mb-6 text-4xl">✉️</div>
          <h1 className="mb-2 text-2xl font-bold text-fg">ตรวจสอบอีเมลของคุณ</h1>
          <p className="mb-6 text-sm text-fg-placeholder">
            ถ้าอีเมลนี้ยังไม่มีบัญชี เราได้สร้างบัญชีให้แล้ว —
            และไม่ว่ากรณีใด เราได้ส่งลิงก์เข้าสู่ระบบไปที่อีเมลนี้ (ใช้ได้ 15 นาที)
            <br />
            หากเคยสมัครไว้ ลิงก์จะพาเข้าสู่บัญชีเดิมของคุณ
          </p>
          <Link
            href="/account/login"
            className="inline-block rounded-md bg-peach-500 px-6 py-2.5 text-sm font-medium text-white hover:bg-peach-400"
          >
            ไปที่หน้าเข้าสู่ระบบ
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="mb-2 text-2xl font-bold text-fg">สมัครบัญชีลูกค้า</h1>
          <p className="text-sm text-fg-placeholder">สร้างบัญชีลูกค้าเพื่อจัดการคำสั่งซื้อและโค้ด</p>
        </div>

        <div className="rounded-lg border border-line-subtle bg-surface p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label className="mb-1 block text-sm text-fg-muted">ชื่อ-นามสกุล (ไม่บังคับ)</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
                placeholder="ชื่อที่แสดง"
              />
            </div>

            {/* Email */}
            <div>
              <label className="mb-1 block text-sm text-fg-muted">อีเมล *</label>
              <div className="relative">
                <Mail
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
                />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-md border border-line-subtle bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
                  placeholder="your@email.com"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="mb-1 block text-sm text-fg-muted">รหัสผ่าน *</label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
                />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full rounded-md border border-line-subtle bg-surface py-2 pl-9 pr-10 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
                  placeholder="อย่างน้อย 8 ตัวอักษร"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 p-2.5 text-fg-placeholder hover:text-fg-secondary"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label className="mb-1 block text-sm text-fg-muted">ยืนยันรหัสผ่าน *</label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
                />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  className="w-full rounded-md border border-line-subtle bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
                  placeholder="กรอกรหัสผ่านอีกครั้ง"
                />
              </div>
            </div>

            {/* Marketing opt-in */}
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="relative mt-0.5 h-5 w-5 rounded before:absolute before:-inset-2.5 before:content-['']"
              />
              <span className="text-xs text-fg-placeholder">
                ต้องการรับข่าวสารและโปรโมชั่นจาก Nong-Kati
              </span>
            </label>

            {/* Error */}
            {error && (
              <div className="border-error bg-error rounded-md border px-3 py-2 text-sm text-fg-error">
                {error}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={loading || !email || !password || !confirmPassword}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-peach-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-peach-400 disabled:opacity-50"
            >
              <UserPlus size={16} />
              {loading ? 'กำลังสมัคร...' : 'สมัครสมาชิก'}
            </button>
          </form>
        </div>

        <p className="mt-4 text-center text-sm text-fg-placeholder">
          มีบัญชีอยู่แล้ว?{' '}
          <Link href="/account/login" className="text-fg-brand hover:text-fg-brand">
            เข้าสู่ระบบ
          </Link>
        </p>
      </div>
    </div>
  );
}
