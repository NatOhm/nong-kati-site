'use client';

import { useState, useEffect } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';

import { adminFetch } from '@/lib/adminSession';
import { cn } from '@/utils/cn';

import { Section } from '../shared';

// ─── Email Settings — effective state only ──────────────
// Transport and sender come from the environment (Infisical → server.js) and
// are read through '@/lib/email/config'. The four old template switches were
// removed from this screen because no send-time code read them; existing
// stored values are left untouched for compatibility.
export interface EmailSettingsData {
  /** Read-only: the From header the mailer actually sends with. */
  liveSender?: string | null;
  emailConfigured?: boolean;
}

export function EmailSettings(): React.JSX.Element {
  const [liveSender, setLiveSender] = useState<string | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/v1/admin/settings/email')
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<EmailSettingsData>;
      })
      .then((data) => {
        if (cancelled) return;
        setLiveSender(data.liveSender ?? null);
        setEmailConfigured(Boolean(data.emailConfigured));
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
      <Section title="การตั้งค่าอีเมล" subtitle="ผู้ส่งที่ระบบใช้จริงและความพร้อมของบริการส่งอีเมล">
        <p className="py-6 text-center text-sm text-fg-muted">กำลังโหลด...</p>
      </Section>
    );
  }

  return (
    <Section title="การตั้งค่าอีเมล" subtitle="ผู้ส่งที่ระบบใช้จริงและความพร้อมของบริการส่งอีเมล">
      {error && (
        <div className="border-error bg-error flex items-center gap-2 rounded-lg border px-4 py-3 text-sm text-fg-error">
          <AlertTriangle size={16} /> โหลดสถานะอีเมลไม่สำเร็จ ({error})
        </div>
      )}
      <div className="rounded-lg border border-line-subtle bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-fg-secondary">ผู้ส่งจริง (From)</h3>
            <p className="mt-0.5 text-xs text-clay-400">
              ค่านี้อ่านจาก environment variable <code className="font-mono">NK_RESEND_FROM_EMAIL</code> —
              แก้ที่ Infisical แล้ว restart แอป ไม่ใช่ที่หน้านี้
            </p>
          </div>
          <span
            className={cn(
              'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
              emailConfigured
                ? 'bg-jade-500/10 text-fg-success'
                : 'bg-coral-500/10 text-fg-error',
            )}
          >
            {emailConfigured ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
            {emailConfigured ? 'พร้อมส่งอีเมล' : 'ยังไม่พร้อมส่ง'}
          </span>
        </div>
        <p className="mt-3 rounded-md bg-surface-sunken px-3 py-2 font-mono text-sm text-fg">
          {liveSender ?? 'NK_RESEND_FROM_EMAIL ยังไม่ได้ตั้งค่า'}
        </p>
        <p className="mt-3 text-xs text-clay-400">
          ระบบส่งอีเมลผ่าน Resend (HTTP) ไม่ใช่ SMTP — จึงไม่มีช่องกรอก SMTP หรือปุ่มทดสอบ
          การเชื่อมต่อให้ตั้งค่าผิด: การทดสอบที่เชื่อมต่อได้แต่ไม่ได้ส่งอะไรจริงเคยทำให้เข้าใจผิด
        </p>
        <p className="mt-3 rounded-md bg-surface-sunken px-3 py-2 text-xs text-fg-muted">
          ระบบส่งอีเมลตามเหตุการณ์จริง (ยืนยันคำสั่งซื้อ ส่งโค้ด รีเซ็ตรหัสผ่าน)
          สวิตช์เทมเพลตเดิมถูกนำออกจากหน้านี้แล้ว เพราะไม่มีผลกับการส่งจริง
        </p>
      </div>
    </Section>
  );
}
