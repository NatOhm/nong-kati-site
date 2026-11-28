'use client';

import { useState } from 'react';
import { Save, Key, CheckCircle2, AlertTriangle } from 'lucide-react';

import { adminFetch, clearAdminSession } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';

import { Field } from '../shared';

// ─── Change Password ────────────────────────────

export const INPUT_CLASS =
  'w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-clay-400 focus:ring-2 focus:ring-peach-500';

interface FieldErrors {
  current?: string;
  next?: string;
  confirm?: string;
}

/**
 * Self-service password change for the signed-in admin. On success the API
 * revokes EVERY session (including this one), so the UI clears storage and
 * sends the admin to the login page — they re-enter with the new password.
 *
 * The client's 12-character check is kept exactly as it is (F2: the server
 * policy is configurable and the two have not been reconciled); only its
 * presentation changed — the message sits on the field it belongs to, with the
 * field's own `aria-describedby`, instead of in one banner above the form.
 */
export function ChangePassword(): React.JSX.Element {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [done, setDone] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (next.length < 12) {
      setFieldErrors({ next: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 12 ตัวอักษร' });
      return;
    }
    if (next !== confirm) {
      setFieldErrors({ confirm: 'รหัสผ่านใหม่ที่กรอกทั้งสองช่องไม่ตรงกัน' });
      return;
    }
    setSaving(true);
    adminFetch('/api/v1/auth/admin/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    })
      .then(async (res) => {
        const data = await safeJson<{
          success?: boolean;
          error?: string;
        }>(res);
        if (!res.ok || !data.success) {
          if (data.error === 'CURRENT_PASSWORD_INCORRECT') {
            setFieldErrors({ current: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
          } else if (data.error === 'PASSWORD_TOO_SHORT') {
            setFieldErrors({ next: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 12 ตัวอักษร' });
          } else {
            setError(`บันทึกไม่สำเร็จ (${data.error ?? `HTTP ${res.status}`})`);
          }
          setSaving(false);
          return;
        }
        setDone(true);
        setSaving(false);
        // Every session was revoked server-side — this one included.
        setTimeout(() => {
          clearAdminSession();
          localStorage.removeItem('nk_admin_email');
          window.location.href = '/management/login';
        }, 1800);
      })
      .catch(() => {
        setError('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
        setSaving(false);
      });
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-line-subtle bg-surface p-4 sm:p-6">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-fg">
        <Key size={14} aria-hidden="true" />
        เปลี่ยนรหัสผ่าน
      </h3>
      <p className="mb-4 text-xs text-fg-muted">
        ใช้เมื่อคุณต้องการตั้งรหัสใหม่เอง — ระบบจะออกจากทุกเซสชันหลังบันทึกสำเร็จ
      </p>
      <div className="space-y-3">
        <Field
          label="รหัสผ่านปัจจุบัน"
          error={fieldErrors.current ?? null}
          required
        >
          <input
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
            autoComplete="current-password"
            className={INPUT_CLASS}
          />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          <Field
            label="รหัสผ่านใหม่ (12 ตัวอักษรขึ้นไป)"
            error={fieldErrors.next ?? null}
            hint="ต้องกรอกทั้งสองช่องให้ตรงกัน"
            required
          >
            <input
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
              className={INPUT_CLASS}
            />
          </Field>
          <Field label="ยืนยันรหัสผ่านใหม่" error={fieldErrors.confirm ?? null} required>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              autoComplete="new-password"
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-error bg-error px-4 py-3 text-sm text-fg-error"
          >
            <AlertTriangle size={16} aria-hidden="true" /> {error}
          </div>
        )}
        {done && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-jade-500/40 bg-jade-500/10 px-4 py-3 text-sm text-fg-success"
          >
            <CheckCircle2 size={16} aria-hidden="true" /> เปลี่ยนรหัสผ่านสำเร็จ —
            กำลังพาไปหน้าเข้าสู่ระบบ…
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || done}
            aria-busy={saving}
            className="flex min-h-[44px] items-center gap-2 rounded-lg bg-peach-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-peach-400 disabled:opacity-50"
          >
            <Save size={14} aria-hidden="true" />
            {saving ? 'กำลังบันทึก…' : 'เปลี่ยนรหัสผ่าน'}
          </button>
        </div>
      </div>
    </form>
  );
}
