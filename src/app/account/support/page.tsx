/**
 * Support Page — 12-dashboard.md §11. Real DB-backed support tickets:
 * submits to POST /api/v1/account/support, shows the returned ticket
 * number, and lists the customer's previous tickets with admin replies.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Send, CheckCircle, MessageSquareText, Loader2 } from 'lucide-react';

import { cn } from '@/utils/cn';
import { safeJson } from '@/lib/json';

interface MyTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  status: string;
  createdAt: string;
  adminReply: string | null;
  unreadCount?: number;
}

interface ThreadMessage {
  id: string;
  authorType: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

const STATUS_TH: Record<string, string> = {
  open: 'รอดำเนินการ',
  answered: 'ตอบกลับแล้ว',
  closed: 'ปิดแล้ว',
};

export default function AccountSupportPage(): React.JSX.Element {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [mine, setMine] = useState<MyTicket[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadMessage[] | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/v1/account/codes', { method: 'HEAD' }).catch(() => undefined);
    // Load my tickets through the same session cookie.
    fetch('/api/v1/account/support', { method: 'GET' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { tickets?: MyTicket[] } | null) => {
        if (alive) setMine(d?.tickets ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const loadThread = useCallback(async (id: string) => {
    setThreadLoading(true);
    setReplyError(null);
    try {
      const res = await fetch(`/api/v1/account/support?ticket=${encodeURIComponent(id)}`, {
        credentials: 'include',
      });
      const d = (await res.json()) as { messages?: ThreadMessage[] };
      setThread(d.messages ?? []);
    } catch {
      setThread([]);
    } finally {
      setThreadLoading(false);
    }
  }, []);

  const openThread = useCallback(
    (id: string) => {
      setOpenId(id);
      setReplyBody('');
      void loadThread(id);
    },
    [loadThread],
  );

  // Open the conversation the notification bell linked to (?ticket=<id>).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('ticket');
    if (id) openThread(id);
  }, [openThread]);

  // Poll the open conversation while the tab is visible. Hidden tabs skip the
  // request entirely; coming back refreshes immediately.
  useEffect(() => {
    if (!openId) return;
    const tick = (): void => {
      if (document.visibilityState === 'visible') void loadThread(openId);
    };
    const interval = window.setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [openId, loadThread]);

  const sendReply = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!openId || !replyBody.trim() || replyBusy) return;
      setReplyBusy(true);
      setReplyError(null);
      try {
        const res = await fetch('/api/v1/account/support', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticketId: openId, message: replyBody }),
        });
        if (!res.ok) {
          setReplyError('ส่งข้อความไม่สำเร็จ กรุณาลองใหม่');
          return;
        }
        setReplyBody('');
        await loadThread(openId);
      } finally {
        setReplyBusy(false);
      }
    },
    [openId, replyBody, replyBusy, loadThread],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (loading) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/v1/account/support', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject, message }),
        });
        const data = await safeJson<{
          ticketNumber?: string;
          error?: string;
        }>(res);
        if (!res.ok || !data.ticketNumber) {
          setError(
            data.error === 'RATE_LIMITED'
              ? 'ส่งข้อความบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'
              : 'ส่งไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
          );
          return;
        }
        setCreated(data.ticketNumber);
        setSubject('');
        setMessage('');
        // refresh the list
        fetch('/api/v1/account/support', { method: 'GET' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { tickets?: MyTicket[] } | null) => setMine(d?.tickets ?? null))
          .catch(() => undefined);
      } finally {
        setLoading(false);
      }
    },
    [subject, message, loading],
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-fg">สนับสนุน</h1>

      {created && (
        <div className="rounded-md border border-jade-500/40 bg-jade-500/10 p-6 text-center">
          <CheckCircle size={32} className="text-fg-success mx-auto mb-3" />
          <h3 className="mb-2 text-lg font-semibold text-fg">ส่งข้อความสำเร็จ</h3>
          <p className="text-sm text-fg-muted">
            หมายเลขตั๋วของคุณคือ{' '}
            <span className="font-mono font-semibold text-fg-brand">{created}</span>
          </p>
          <p className="mt-1 text-sm text-fg-placeholder">
            เราจะตอบกลับภายใน 24 ชั่วโมง ผ่านอีเมลที่คุณลงทะเบียนไว้
          </p>
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-center text-sm text-red-600">
          {error}
        </div>
      )}

      <div className="rounded-md border border-line-subtle bg-surface p-6">
        <p className="mb-4 text-sm text-fg-placeholder">
          มีปัญหา? ส่งข้อความหาเรา เราจะตอบกลับภายใน 24 ชั่วโมง
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="ticket-subject" className="mb-1 block text-sm text-fg-muted">
              หัวข้อ
            </label>
            <input
              id="ticket-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              maxLength={200}
              className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
              placeholder="ปัญหาเกี่ยวกับ..."
            />
          </div>

          <div>
            <label htmlFor="ticket-message" className="mb-1 block text-sm text-fg-muted">
              รายละเอียด
            </label>
            <textarea
              id="ticket-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              maxLength={5000}
              rows={5}
              className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
              placeholder="อธิบายปัญหาของคุณ..."
            />
          </div>

          <button
            type="submit"
            disabled={loading || !subject || !message}
            className="inline-flex items-center gap-2 rounded-md bg-peach-500 px-4 py-2 text-sm font-medium text-white hover:bg-peach-400 disabled:opacity-50"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {loading ? 'กำลังส่ง...' : 'ส่งข้อความ'}
          </button>
        </form>
      </div>

      {mine && mine.length > 0 && (
        <div className="rounded-md border border-line-subtle bg-surface p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-fg">
            <MessageSquareText size={18} className="text-fg-brand" />
            ตั๋วของคุณ
          </h2>
          <div className="space-y-3">
            {mine.map((t) => (
              <div key={t.id} className="rounded-md border border-line-subtle p-4">
                <button
                  type="button"
                  onClick={() => (openId === t.id ? setOpenId(null) : openThread(t.id))}
                  className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                  aria-expanded={openId === t.id}
                >
                  <span className="flex items-center gap-2 font-mono text-sm font-semibold text-fg">
                    {t.ticketNumber}
                    {(t.unreadCount ?? 0) > 0 && (
                      <span className="rounded-full bg-crimson-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        ใหม่ {t.unreadCount}
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-xs font-medium',
                      t.status === 'answered' && 'text-fg-success bg-jade-500/15',
                      t.status === 'open' && 'bg-peach-500/15 text-peach-600',
                      t.status === 'closed' && 'bg-neutral-500/15 text-fg-muted',
                    )}
                  >
                    {STATUS_TH[t.status] ?? t.status}
                  </span>
                </button>
                <p className="mt-1 text-sm font-medium text-fg">{t.subject}</p>

                {openId === t.id ? (
                  <div className="mt-3 space-y-2 border-t border-line-subtle pt-3">
                    {threadLoading && !thread ? (
                      <p className="text-xs text-fg-placeholder">กำลังโหลดบทสนทนา…</p>
                    ) : (
                      (thread ?? []).map((m) => (
                        <div
                          key={m.id}
                          className={cn(
                            'max-w-[85%] rounded-lg px-3 py-2 text-sm',
                            m.authorType === 'admin'
                              ? 'ml-auto bg-peach-100 text-fg'
                              : 'bg-surface-sunken text-fg',
                          )}
                        >
                          <p className="text-[11px] text-fg-placeholder">
                            {m.authorType === 'admin' ? 'ทีมงาน' : 'คุณ'} ·{' '}
                            {new Date(m.createdAt).toLocaleString('th-TH')}
                          </p>
                          <p className="whitespace-pre-wrap">{m.body}</p>
                        </div>
                      ))
                    )}

                    {t.status !== 'closed' && (
                      <form onSubmit={sendReply} className="flex items-start gap-2 pt-1">
                        <textarea
                          value={replyBody}
                          onChange={(e) => setReplyBody(e.target.value)}
                          rows={2}
                          maxLength={5000}
                          placeholder="พิมพ์ข้อความถึงทีมงาน…"
                          aria-label="ข้อความตอบกลับ"
                          className="flex-1 rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
                        />
                        <button
                          type="submit"
                          disabled={replyBusy || !replyBody.trim()}
                          className="inline-flex items-center gap-1 rounded-md bg-peach-500 px-3 py-2 text-sm font-medium text-white hover:bg-peach-400 disabled:opacity-50"
                        >
                          {replyBusy ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Send size={14} />
                          )}
                          ส่ง
                        </button>
                      </form>
                    )}
                    {replyError && <p className="text-xs text-fg-error">{replyError}</p>}
                  </div>
                ) : (
                  t.adminReply && (
                    <div className="bg-surface-sunken mt-2 rounded-md p-3 text-sm text-fg">
                      <span className="font-semibold text-fg">ทีมงานตอบกลับ:</span> {t.adminReply}
                    </div>
                  )
                )}
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
