'use client';

/**
 * Admin notification bell.
 *
 * The count and the list come from ONE request: `/api/v1/admin/ops/queues`.
 * That route already prunes each queue to the caller's permissions and is the
 * same reader the dashboard's "งานที่ต้องจัดการ" panel uses. Reusing it keeps
 * the bell from inventing a second notification store or a second count.
 *
 * Supported categories are the five operational queues that already exist:
 * slip, blocked, ready, messages and lowStock. Supplier messages and generic
 * operational alerts have no source in this system, so the bell does not show
 * them. Opening a customer-message item uses the existing ticket detail route,
 * which marks that conversation read for the shared inbox; the other queues
 * clear when the underlying work is resolved.
 *
 * The panel is portaled through AnchoredPopover because the admin shell clips
 * its own overflow. `data-admin` is repeated on the panel because the portal is
 * outside the management scope wrapper and must keep the admin palette/font.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Banknote,
  Bell,
  Boxes,
  ChevronRight,
  Clock,
  MessageSquare,
  Package,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';

import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { adminFetch } from '@/lib/adminSession';
import { QUEUE_OLDEST_PREFIX } from '@/lib/opsQueueCopy';
import type { OpsQueueId, OpsQueueView } from '@/lib/opsQueues';
import { cn } from '@/utils/cn';

const QUEUE_ICON: Record<OpsQueueId, LucideIcon> = {
  slip: Banknote,
  blocked: AlertTriangle,
  ready: Package,
  messages: MessageSquare,
  lowStock: Boxes,
};

const QUEUE_TONE: Record<OpsQueueId, string> = {
  slip: 'bg-[#f7e7cb] text-[#784411]',
  blocked: 'bg-[#f7e2db] text-[#892f22]',
  ready: 'bg-[#e9edf5] text-[#3d5379]',
  messages: 'bg-[#e9edf5] text-[#3d5379]',
  lowStock: 'bg-[#f7e7cb] text-[#784411]',
};

function formatWait(iso: string): string | null {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return null;
  if (ms < 60_000) return 'น้อยกว่า 1 นาที';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชม.`;
  return `${Math.floor(hours / 24)} วัน`;
}

function exactThai(iso: string): string {
  return new Date(iso).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminNotificationCenter(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [queues, setQueues] = useState<OpsQueueView[] | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const aliveRef = useRef(true);
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const headingId = useId();

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const response = await adminFetch('/api/v1/admin/ops/queues', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { queues?: OpsQueueView[] };
      if (!aliveRef.current) return;
      setQueues(Array.isArray(data.queues) ? data.queues : []);
      setError(false);
    } catch {
      if (aliveRef.current) setError(true);
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    void load();
    const tick = (): void => {
      if (document.visibilityState === 'hidden') return;
      void load();
    };
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      aliveRef.current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const total = (queues ?? []).reduce(
    (sum, queue) => sum + Math.max(0, Number(queue.count) || 0),
    0,
  );
  const activeQueues = (queues ?? []).filter((queue) => queue.count > 0);

  return (
    <div ref={triggerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={
          total > 0 ? `การแจ้งเตือน (${total} รายการที่ต้องดูแล)` : 'การแจ้งเตือน'
        }
        title="การแจ้งเตือน"
        className="relative grid h-[35px] w-[35px] shrink-0 place-items-center rounded-[8px] border border-line-subtle bg-surface text-fg-muted transition-colors hover:bg-surface-base hover:text-fg"
      >
        <Bell size={17} strokeWidth={1.65} aria-hidden="true" />
        {total > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-crimson-500 px-1 text-[10px] font-bold leading-none text-white">
            {total > 9 ? '9+' : total}
          </span>
        )}
      </button>

      <AnchoredPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        align="end"
        role="dialog"
        ariaLabel="การแจ้งเตือน"
        id={panelId}
        className="w-[min(24rem,calc(100vw-1rem))]"
      >
        <div
          data-admin
          className="flex max-h-[inherit] flex-col overflow-hidden rounded-[12px] border border-line-subtle bg-surface-elevated shadow-clay-lg"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-4 py-3">
            <div className="min-w-0">
              <h2 id={headingId} className="text-sm font-semibold text-fg">
                การแจ้งเตือน
              </h2>
              <p className="text-xs text-fg-muted">
                {total > 0 ? `${total} รายการที่ต้องดูแล` : 'ติดตามงานที่ต้องดูแล'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              aria-label="รีเฟรชการแจ้งเตือน"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[6px] text-fg-muted hover:bg-surface-base hover:text-fg"
            >
              <RefreshCw
                size={14}
                strokeWidth={1.65}
                aria-hidden="true"
                className={loading ? 'animate-spin' : undefined}
              />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {queues === null && !error ? (
              <p className="px-4 py-8 text-center text-sm text-fg-placeholder">
                กำลังโหลดการแจ้งเตือน…
              </p>
            ) : error && queues === null ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-fg-muted">โหลดการแจ้งเตือนไม่สำเร็จ</p>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="mt-2 text-xs font-semibold text-fg-brand hover:underline"
                >
                  ลองอีกครั้ง
                </button>
              </div>
            ) : activeQueues.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell size={26} className="mx-auto mb-2 text-fg-placeholder" aria-hidden="true" />
                <p className="text-sm font-medium text-fg">ไม่มีการแจ้งเตือนที่ต้องดูแล</p>
                <p className="mt-1 text-xs text-fg-placeholder">
                  งานใหม่จะแสดงที่นี่เมื่อมีรายการรอตรวจสอบ
                </p>
              </div>
            ) : (
              activeQueues.map((queue) => {
                const Icon = QUEUE_ICON[queue.id];
                return (
                  <section
                    key={queue.id}
                    aria-labelledby={`${headingId}-${queue.id}`}
                    className="border-b border-line-subtle last:border-b-0"
                  >
                    <div className="flex items-center gap-2 bg-surface-base px-4 py-2">
                      <span
                        className={cn(
                          'grid h-6 w-6 shrink-0 place-items-center rounded-[5px]',
                          QUEUE_TONE[queue.id],
                        )}
                      >
                        <Icon size={14} strokeWidth={1.65} aria-hidden="true" />
                      </span>
                      <h3
                        id={`${headingId}-${queue.id}`}
                        className="min-w-0 flex-1 truncate text-xs font-semibold text-fg"
                      >
                        {queue.label}
                      </h3>
                      <span className="shrink-0 rounded-full bg-crimson-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
                        {queue.count}
                      </span>
                    </div>

                    {queue.items.length > 0 && (
                      <ul>
                        {queue.items.map((item) => {
                          const waited = item.waitingSince ? formatWait(item.waitingSince) : null;
                          const when = waited
                            ? `${QUEUE_OLDEST_PREFIX[queue.id]} ${waited}`
                            : 'ต้องตรวจสต็อก';
                          return (
                            <li key={item.id}>
                              <Link
                                href={item.href}
                                onClick={() => setOpen(false)}
                                className="flex items-start gap-2 border-t border-line-subtle px-4 py-2.5 hover:bg-surface-base"
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium text-fg">
                                    {item.title}
                                  </span>
                                  <span className="mt-0.5 block truncate text-xs text-fg-muted">
                                    {item.meta}
                                  </span>
                                  <span
                                    className="mt-1 flex items-center gap-1 text-[11px] text-fg-placeholder"
                                    title={
                                      item.waitingSince ? exactThai(item.waitingSince) : undefined
                                    }
                                  >
                                    <Clock size={11} aria-hidden="true" />
                                    {when}
                                  </span>
                                </span>
                                <ChevronRight
                                  size={15}
                                  strokeWidth={1.65}
                                  aria-hidden="true"
                                  className="mt-1 shrink-0 text-fg-placeholder"
                                />
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {(queue.items.length === 0 || queue.count > queue.items.length) && (
                      <Link
                        href={queue.href}
                        onClick={() => setOpen(false)}
                        className="flex items-center justify-between gap-2 border-t border-line-subtle px-4 py-2 text-xs font-semibold text-fg-brand hover:bg-surface-base"
                      >
                        <span>ดูทั้งหมด {queue.count} รายการ</span>
                        <ChevronRight size={13} aria-hidden="true" />
                      </Link>
                    )}
                  </section>
                );
              })
            )}
          </div>

          <Link
            href="/management/dashboard"
            onClick={() => setOpen(false)}
            className="flex shrink-0 items-center justify-between gap-2 border-t border-line-subtle px-4 py-2.5 text-xs font-semibold text-fg-secondary hover:bg-surface-base hover:text-fg"
          >
            <span>ดูงานทั้งหมดในแดชบอร์ด</span>
            <ChevronRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </AnchoredPopover>
    </div>
  );
}
