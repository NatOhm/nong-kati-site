'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Plus, Trash2, Power } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  DataTable,
  RowDensityToggle,
  TableRowState,
  useTableDensity,
} from '@/components/admin/DataTable';
import { adminJson } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import { formatThb } from '@/lib/pricing';

/**
 * Admin Coupons — real coupon CRUD from /api/v1/admin/coupons.
 * โค้ดส่วนลดแบบ บาท/% + ยอดขั้นต่ำ + จำนวนจำกัด + วันหมดอายุ
 * (ตามลิสต์ลูกค้า: คูปองส่วนลด & โปรโมชันพื้นฐาน).
 */

interface CouponRow {
  id: string;
  code: string;
  description: string | null;
  discountType: 'percent' | 'amount';
  discountValue: number;
  minSpendThb: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  usageCount: number;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export default function AdminCouponsPage(): React.JSX.Element {
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { density, toggle: toggleDensity } = useTableDensity();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);

  // create form
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [minSpend, setMinSpend] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminJson<{ coupons: CouponRow[] }>('/api/v1/admin/coupons');
      setCoupons(data.coupons);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    setErr(null);
    setMsg(null);
    if (!code.trim() || !discountValue) {
      setErr('กรอกโค้ดและมูลค่าส่วนลดให้ครบ');
      return;
    }
    setSaving(true);
    try {
      await adminJson('/api/v1/admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          description: description.trim() || undefined,
          discountType,
          discountValue: Number(discountValue),
          minSpendThb: minSpend ? Number(minSpend) : undefined,
          usageLimit: usageLimit ? Number(usageLimit) : undefined,
          expiresAt: expiresAt || undefined,
        }),
      });
      setMsg(`สร้างคูปอง ${code.trim().toUpperCase()} สำเร็จ`);
      setCode('');
      setDescription('');
      setDiscountValue('');
      setMinSpend('');
      setUsageLimit('');
      setExpiresAt('');
      setCreating(false);
      await load();
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setErr(
        m.includes('CODE_TAKEN')
          ? 'โค้ดนี้ถูกใช้แล้ว'
          : m.includes('INVALID')
            ? 'ข้อมูลไม่ถูกต้อง (ตรวจมูลค่า/จำนวน/วันที่)'
            : 'สร้างไม่สำเร็จ',
      );
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (c: CouponRow) => {
    setErr(null);
    try {
      await adminJson(`/api/v1/admin/coupons/${c.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !c.isActive }),
      });
      await load();
    } catch {
      setErr('เปลี่ยนสถานะไม่สำเร็จ');
    }
  };

  const remove = async (c: CouponRow) => {
    if (!window.confirm(`ลบคูปอง ${c.code} ถาวร?`)) return;
    setErr(null);
    try {
      await adminJson(`/api/v1/admin/coupons/${c.id}`, { method: 'DELETE' });
      setMsg(`ลบคูปอง ${c.code} แล้ว`);
      await load();
    } catch {
      setErr('ลบไม่สำเร็จ');
    }
  };

  const inputCls =
    'h-9 w-full rounded-md border border-line bg-surface px-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:border-line-brand';

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'คูปองส่วนลด' }]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-2xl font-bold text-fg">คูปองส่วนลด</h1>
          <div className="flex flex-wrap items-center gap-2">
            <RowDensityToggle density={density} onToggle={toggleDensity} />
            <button
              onClick={() => setCreating((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-peach-500 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-peach-400"
            >
              <Plus size={14} /> สร้างคูปอง
            </button>
            <button
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-md border border-line-subtle px-3 py-1.5 text-sm text-fg-secondary hover:bg-surface"
            >
              <RefreshCw size={14} className={cn(loading && 'animate-spin')} />
            </button>
          </div>
        </div>

        {msg && (
          <div className="rounded-md border border-jade-500/40 bg-jade-500/10 px-4 py-3 text-sm text-jade-700">
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded-md border border-error bg-error px-4 py-3 text-sm text-fg-error">
            {err}
          </div>
        )}

        {/* Create form */}
        {creating && (
          <div className="rounded-md border border-line-subtle bg-surface p-5">
            <h2 className="mb-4 text-base font-semibold text-fg">สร้างคูปองใหม่</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-fg-muted">โค้ด *</label>
                <input
                  className={inputCls}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="SUMMER10"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-fg-muted">ประเภท</label>
                <select
                  className={inputCls}
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'percent' | 'amount')}
                >
                  <option value="percent">ลดเปอร์เซ็นต์ (%)</option>
                  <option value="amount">ลดเป็นจำนวนเงิน (บาท)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-fg-muted">
                  {discountType === 'percent' ? 'มูลค่า (%) *' : 'มูลค่า (บาท) *'}
                </label>
                <input
                  className={inputCls}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value.replace(/[^0-9.]/g, ''))}
                  placeholder={discountType === 'percent' ? '10' : '50'}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-fg-muted">ยอดซื้อขั้นต่ำ (บาท)</label>
                <input
                  className={inputCls}
                  value={minSpend}
                  onChange={(e) => setMinSpend(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="ไม่จำกัด"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-fg-muted">จำนวนจำกัด (ครั้ง)</label>
                <input
                  className={inputCls}
                  value={usageLimit}
                  onChange={(e) => setUsageLimit(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="ไม่จำกัด"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-fg-muted">หมดอายุวันที่</label>
                <input
                  type="date"
                  className={inputCls}
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs text-fg-muted">คำอธิบาย</label>
                <input
                  className={inputCls}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="เช่น ลด 10% ทุกสินค้า"
                />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => void create()}
                disabled={saving}
                className="rounded-md bg-jade-700 px-4 py-2 text-sm font-semibold text-white hover:bg-jade-500 disabled:opacity-60"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกคูปอง'}
              </button>
              <button
                onClick={() => setCreating(false)}
                className="rounded-md border border-line px-4 py-2 text-sm text-fg-secondary hover:bg-surface"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        )}

        {/* Coupon list */}
        <DataTable
          label="รายการคูปอง"
          density={density}
          minWidth={960}
          columns={[
            { key: 'code', label: 'โค้ด', width: 220 },
            { key: 'discount', label: 'ส่วนลด', width: 140 },
            { key: 'min', label: 'ขั้นต่ำ', align: 'right', width: 130 },
            { key: 'uses', label: 'ใช้ไป', align: 'center', width: 120 },
            { key: 'expiry', label: 'หมดอายุ', align: 'center', width: 180 },
            { key: 'status', label: 'สถานะ', align: 'center', width: 120 },
            { key: 'actions', label: 'จัดการ', align: 'right', width: 140 },
          ]}
        >
          <tbody>
            {loadError ? (
              <TableRowState
                colSpan={7}
                kind="error"
                title="โหลดคูปองไม่สำเร็จ"
                onRetry={() => void load()}
              />
            ) : loading ? (
              <TableRowState colSpan={7} kind="loading" title="กำลังโหลดคูปอง…" />
            ) : coupons.length === 0 ? (
              <TableRowState
                colSpan={7}
                kind="empty"
                title="ยังไม่มีคูปอง"
                detail="กด “สร้างคูปอง” ด้านบนเพื่อเริ่ม"
              />
            ) : (
              coupons.map((c) => {
                const expired = c.expiresAt !== null && new Date(c.expiresAt) < new Date();
                return (
                  <tr key={c.id} className="border-b border-line-subtle hover:bg-surface">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-fg">{c.code}</p>
                      {c.description && <p className="text-xs text-fg-muted">{c.description}</p>}
                    </td>
                    <td className="px-4 py-3 text-fg-secondary">
                      {c.discountType === 'percent'
                        ? `${c.discountValue}%`
                        : formatThb(c.discountValue)}
                    </td>
                    <td className="px-4 py-3 text-right text-fg-muted">
                      {c.minSpendThb === null ? '—' : formatThb(c.minSpendThb)}
                    </td>
                    <td className="px-4 py-3 text-center text-fg-secondary">
                      {c.usageCount}
                      {c.usageLimit !== null ? ` / ${c.usageLimit}` : ''}
                    </td>
                    <td className="px-4 py-3 text-center text-xs">
                      {c.expiresAt === null ? (
                        <span className="text-fg-muted">ไม่มี</span>
                      ) : expired ? (
                        <span className="text-fg-error">
                          {new Date(c.expiresAt).toLocaleDateString('th-TH')} (หมดแล้ว)
                        </span>
                      ) : (
                        <span className="text-fg-secondary">
                          {new Date(c.expiresAt).toLocaleDateString('th-TH')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={cn(
                          'whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
                          c.isActive && !expired
                            ? 'bg-jade-500/15 text-fg-success'
                            : 'bg-surface-sunken text-fg-muted',
                        )}
                      >
                        {expired ? 'หมดอายุ' : c.isActive ? 'ใช้งาน' : 'ปิด'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => void toggle(c)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-surface px-2 py-1.5 text-xs font-semibold text-fg-muted hover:bg-surface-elevated hover:text-fg"
                          title={c.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          aria-label={`${c.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}คูปอง ${c.code}`}
                        >
                          <Power size={12} aria-hidden="true" /> {c.isActive ? 'ปิด' : 'เปิด'}
                        </button>
                        <button
                          onClick={() => void remove(c)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold text-fg-error hover:bg-error"
                          title="ลบ"
                          aria-label={`ลบคูปอง ${c.code}`}
                        >
                          <Trash2 size={12} aria-hidden="true" /> ลบ
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </DataTable>
      </div>
    </AdminShell>
  );
}
