'use client';

/**
 * Synthetic content for the Admin 3.0 harness. Every value is invented:
 * no order number, customer, slip reference or amount comes from the shop.
 */

import { useState } from 'react';
import { Archive } from 'lucide-react';

import { Admin3Shell } from '@/components/admin3/Admin3Shell';
import { Admin3ConfirmDialog } from '@/components/admin3/shared';
import {
  Admin3DataTable,
  Admin3EmptyState,
  Admin3FilterBar,
  Admin3Metric,
  Admin3PageHeader,
  Admin3PermissionNote,
  Admin3QueueItem,
  Admin3Status,
  type Admin3Column,
} from '@/components/admin3/shared';
import { Button } from '@/components/ui/Button';

interface DemoOrder {
  id: string;
  customer: string;
  total: string;
  state: 'รอตรวจสลิป' | 'ชำระแล้ว' | 'รอส่งมอบ';
}

const ROWS: DemoOrder[] = [
  { id: 'DEMO-0001', customer: 'ลูกค้าตัวอย่าง ก.', total: '฿ 290.00', state: 'รอตรวจสลิป' },
  { id: 'DEMO-0002', customer: 'ลูกค้าตัวอย่าง ข.', total: '฿ 129.00', state: 'ชำระแล้ว' },
  { id: 'DEMO-0003', customer: 'ลูกค้าตัวอย่าง ค.', total: '฿ 1,590.00', state: 'รอส่งมอบ' },
];

const COLUMNS: Admin3Column<DemoOrder>[] = [
  { key: 'id', label: 'เลขที่', render: (row) => <span className="font-mono text-xs">{row.id}</span> },
  { key: 'customer', label: 'ลูกค้า', render: (row) => row.customer },
  { key: 'total', label: 'ยอด', align: 'right', render: (row) => row.total },
  {
    key: 'state',
    label: 'สถานะ',
    render: (row) => (
      <Admin3Status
        tone={row.state === 'ชำระแล้ว' ? 'success' : row.state === 'รอตรวจสลิป' ? 'warning' : 'info'}
        {...(row.state === 'รอส่งมอบ'
          ? { title: 'ชำระเงินแล้ว แต่ยังไม่ได้มอบโค้ด' }
          : {})}
        label={row.state}
      />
    ),
  },
];

export function Admin3Preview(): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const visible = ROWS.filter((row) => row.id.toLowerCase().includes(query.toLowerCase()));

  return (
    <div data-admin className="min-h-screen bg-surface-base">
      <Admin3Shell
        staffName="สมชาย ตัวอย่าง"
        staffRole="super_admin"
        breadcrumbs={[{ label: 'ภาพรวม' }, { label: 'แดชบอร์ด' }]}
      >
        <div className="space-y-6">
          <Admin3PageHeader
            eyebrow="ภาพรวม"
            title="ภาพรวมร้าน"
            description="ข้อมูลตัวอย่างสำหรับตรวจหน้าตา Admin 3.0 — ไม่ใช่ข้อมูลลูกค้าจริง"
            actions={
              <>
                <Button variant="secondary" size="sm">
                  ส่งออกรายงาน
                </Button>
                <Button size="sm">เปิดคำสั่งซื้อ</Button>
              </>
            }
          />

          <section aria-label="ตัวเลขสำคัญ" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Admin3Metric
              label="ยอดขายที่ยืนยันแล้ว"
              value="฿ 48,120.00"
              provenance="confirmed"
              explanation="ผลรวมของคำสั่งซื้อที่ชำระครบและปิดงานแล้ว ในช่วงวันที่เลือก ไม่รวมคำสั่งซื้อที่รอตรวจสลิป"
            />
            <Admin3Metric
              label="รอตรวจสลิป"
              value="฿ 3,240.00"
              provenance="pending"
              caveat="ยังไม่นับเป็นรายได้"
              explanation="มูลค่าของคำสั่งซื้อที่ลูกค้าอัปโหลดสลิปแล้ว แต่ยังไม่ผ่านการยืนยัน ตัวเลขนี้แยกจากยอดขายเสมอ"
            />
            <Admin3Metric
              label="คำสั่งซื้อวันนี้"
              value="12"
              explanation="จำนวนคำสั่งซื้อที่สร้างขึ้นตั้งแต่เที่ยงคืนตามเวลาไทย"
            />
            <Admin3Metric
              label="รอส่งมอบ"
              value="3"
              provenance="manual"
              explanation="จำนวนคำสั่งซื้อที่ชำระแล้วแต่ยังไม่ได้มอบโค้ด นับจากสถานะงาน ไม่ใช่จากอีเมล"
            />
          </section>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <section aria-labelledby="demo-orders" className="space-y-3">
              <h2 id="demo-orders" className="text-sm font-semibold uppercase tracking-[0.04em] text-fg-muted">
                คำสั่งซื้อล่าสุด
              </h2>
              <Admin3FilterBar
                search={{
                  value: query,
                  onChange: setQuery,
                  placeholder: 'ค้นหาเลขที่คำสั่งซื้อ',
                }}
                {...(query ? { onReset: () => setQuery('') } : {})}
              />
              <Admin3DataTable
                caption="คำสั่งซื้อตัวอย่าง"
                columns={COLUMNS}
                rows={visible}
                rowKey={(row) => row.id}
                filtered={query.trim().length > 0}
              />
            </section>

            <section aria-labelledby="demo-queue" className="space-y-3">
              <h2 id="demo-queue" className="text-sm font-semibold uppercase tracking-[0.04em] text-fg-muted">
                คิวที่ต้องดู
              </h2>
              <ul className="divide-y divide-line-subtle overflow-hidden rounded-lg border border-line-subtle">
                <Admin3QueueItem
                  title="คำสั่งซื้อ DEMO-0001"
                  meta="รอตรวจสลิป · ลูกค้าตัวอย่าง ก."
                  waitingSince={new Date(Date.now() - 52 * 60_000).toISOString()}
                  dueAt={new Date(Date.now() + 90 * 60_000).toISOString()}
                  tone="warning"
                />
                <Admin3QueueItem
                  title="คำสั่งซื้อ DEMO-0003"
                  meta="ชำระแล้ว แต่ยังไม่ส่งมอบ"
                  waitingSince={new Date(Date.now() - 26 * 3_600_000).toISOString()}
                  tone="danger"
                />
                <Admin3QueueItem
                  title="ตั๋วสนับสนุน DEMO-T4"
                  meta="ลูกค้าถามเรื่องการรับประกัน"
                  waitingSince={new Date(Date.now() - 8 * 60_000).toISOString()}
                />
              </ul>

              <div className="rounded-lg border border-line-subtle bg-surface p-4">
                <p className="text-sm font-medium text-fg">ตัวอย่างการยืนยันก่อนทำรายการเสี่ยง</p>
                <p className="mt-1 text-xs text-fg-muted">
                  ปุ่มนี้เปิดกล่องยืนยันเท่านั้น ไม่ได้คืนเงินหรือแตะข้อมูลใด ๆ
                </p>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => setDialogOpen(true)}>
                  เปิดกล่องยืนยัน (ตัวอย่าง)
                </Button>
                <Admin3PermissionNote permission="orders:refund" action="การคืนเงินทำได้โดย" className="mt-3" />
              </div>
            </section>
          </div>

          <section aria-labelledby="demo-empty" className="space-y-3">
            <h2 id="demo-empty" className="text-sm font-semibold uppercase tracking-[0.04em] text-fg-muted">
              สถานะว่าง
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Admin3EmptyState subject="คำสั่งซื้อที่รอตรวจสลิป" />
              <Admin3EmptyState
                subject="คำสั่งซื้อที่รอตรวจสลิป"
                filtered
                action={
                  <Button variant="secondary" size="sm" leftIcon={<Archive size={14} />}>
                    ล้างตัวกรอง
                  </Button>
                }
              />
            </div>
          </section>
        </div>
      </Admin3Shell>

      <Admin3ConfirmDialog
        open={dialogOpen}
        title="ยืนยันการคืนเงิน (ตัวอย่าง)"
        target={[
          { label: 'คำสั่งซื้อ', value: 'DEMO-0001' },
          { label: 'ยอด', value: '฿ 290.00' },
          { label: 'ช่องทาง', value: 'เครดิตในบัญชีลูกค้า' },
        ]}
        consequences={[
          'เครดิตจะถูกคืนเข้าบัญชีลูกค้าตามยอดที่ยืนยัน',
          'สถานะคำสั่งซื้อจะเปลี่ยนเป็นคืนเงินแล้ว',
          'โค้ดที่ส่งไปแล้วไม่สามารถเรียกคืนได้',
        ]}
        confirmLabel="ยืนยันการคืนเงิน"
        onConfirm={() => setDialogOpen(false)}
        onCancel={() => setDialogOpen(false)}
      />
    </div>
  );
}
