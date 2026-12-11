'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  Plus,
  Shield,
  ShieldCheck,
  UserMinus,
  UserCheck,
  XCircle,
  Copy,
  KeyRound,
  LockOpen,
  X,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Admin3ConfirmDialog, Admin3PageHeader } from '@/components/admin3/shared';
import { visibleWorkspaces } from '@/lib/adminWorkspaces';
import {
  DataTable,
  RowDensityToggle,
  TableRowState,
  useTableDensity,
} from '@/components/admin/DataTable';
import { adminJson } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import type { AdminStaffListItem } from '@/api/adminStaff';
import { ROLE_PERMISSIONS, type AdminRole, type Permission } from '@/types/auth';

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  catalogue_manager: 'Catalogue Manager',
  order_manager: 'Order Manager',
  finance_viewer: 'Finance Viewer',
  support_agent: 'Support Agent',
  marketing_manager: 'Marketing Manager',
};

const ALL_ROLES: AdminRole[] = [
  'super_admin',
  'catalogue_manager',
  'order_manager',
  'finance_viewer',
  'support_agent',
  'marketing_manager',
];

/**
 * The six existing administrator roles, in words a shop owner can use.
 * Responsibilities describe the permission registry; they never widen it.
 */
const ROLE_RESPONSIBILITY: Record<AdminRole, string> = {
  super_admin:
    'ดูแลทุกส่วนของร้าน รวมถึงบัญชีทีม ความปลอดภัย และการตั้งค่าที่มีผลกับทั้งระบบ',
  catalogue_manager:
    'ดูแลสินค้า หมวดหมู่ คลังโค้ด เทมเพลตการส่งมอบ และโปรโมชันที่เกี่ยวกับสินค้า',
  order_manager:
    'รับคำสั่งซื้อ ตรวจการชำระ ส่งมอบโค้ด คืนเงิน และดูแลข้อมูลลูกค้าเท่าที่จำเป็น',
  finance_viewer:
    'ดูรายงานการเงิน คำสั่งซื้อ และกระทบยอด โดยไม่สามารถแก้ไขเงินหรือส่งมอบเอง',
  support_agent:
    'ตอบคำถามลูกค้า ดูคำสั่งซื้อและประวัติเติมเงิน แต่ไม่แก้ไขการเงินหรือ诏่งมอบ',
  marketing_manager:
    'ดูแลโปรโมชัน คูปอง และสินค้าเพื่อการตลาด โดยไม่แตะคำสั่งซื้อหรือการตั้งค่าระบบ',
};

const MODULE_LABEL: Record<string, string> = {
  products: 'สินค้า',
  categories: 'หมวดหมู่',
  inventory: 'คลังสินค้า',
  templates: 'เทมเพลตการส่งมอบ',
  orders: 'คำสั่งซื้อ',
  customers: 'ลูกค้า',
  tickets: 'ตั๋วสนับสนุน',
  topups: 'ประวัติเติมเงิน',
  reviews: 'รีวิว',
  coupons: 'คูปอง',
  promotions: 'โปรโมชัน',
  dashboard: 'แดชบอร์ด',
  reports: 'รายงาน',
  staff: 'พนักงาน',
  audit: 'Audit Log',
  settings: 'ตั้งค่า',
  pdpa: 'PDPA',
};

const ACTION_LABEL: Record<string, string> = {
  read: 'ดู',
  'read:full': 'ดูข้อมูลเต็ม',
  write: 'แก้ไข',
  publish: 'เผยแพร่',
  delete: 'ลบ',
  upload: 'อัปโหลด',
  void: 'ทำให้เป็นโมฆะ',
  export: 'ส่งออก',
  reveal: 'แสดงโค้ด',
  refund: 'คืนเงิน',
  'delivery:reveal': 'เปิดโค้ดส่งมอบ',
  block: 'ระงับบัญชี',
  moderate: 'ตรวจสอบ',
  deactivate: 'ปิดใช้งาน',
  'reset-2fa': 'รีเซ็ต 2FA',
  action: 'ดำเนินการ',
};

function permissionLabel(permission: Permission): string {
  const [moduleKey, ...rest] = permission.split(':');
  const action = rest.join(':');
  return `${ACTION_LABEL[action] ?? action} ${MODULE_LABEL[moduleKey ?? ''] ?? moduleKey ?? ''}`;
}

/** Read-only abilities: open data, see full records, reveal a code, or export. */
function isViewingPermission(permission: Permission): boolean {
  return (
    permission.endsWith(':read') ||
    permission.endsWith(':read:full') ||
    permission.endsWith(':export') ||
    permission === 'inventory:reveal'
  );
}

/** Actions that need a deliberate confirmation, named in the role guide. */
const SENSITIVE: Permission[] = [
  'orders:refund',
  'customers:write',
  'customers:block',
  'inventory:void',
  'products:delete',
  'settings:write',
  'staff:write',
  'staff:deactivate',
  'staff:reset-2fa',
  'pdpa:action',
];

/**
 * Wire shape: JSON timestamps arrive as ISO strings, not Date objects.
 * (Review finding #6 — calling .toLocaleDateString() on the raw string
 * crashed the whole table whenever any staff member had ever logged in.)
 */
type StaffResponseItem = Omit<AdminStaffListItem, 'lastLoginAt' | 'createdAt'> & {
  lastLoginAt: string | null;
  createdAt: string;
};

export default function AdminStaffPage(): React.JSX.Element {
  const [staff, setStaff] = useState<StaffResponseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { density, toggle: toggleDensity } = useTableDensity();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [selfId, setSelfId] = useState<string>('');
  /** Staff whose effective permissions are being inspected (read-only). */
  const [capabilityStaff, setCapabilityStaff] = useState<StaffResponseItem | null>(null);
  /** A change waiting for confirmation. Nothing has happened yet. */
  const [pendingAction, setPendingAction] = useState<
    | { kind: 'role'; staff: StaffResponseItem; role: AdminRole }
    | { kind: 'deactivate'; staff: StaffResponseItem }
    | { kind: 'activate'; staff: StaffResponseItem }
    | { kind: 'reset'; staff: StaffResponseItem }
    | null
  >(null);

  // Create form state
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('order_manager');

  const handleLoadStaff = useCallback(async () => {
    setLoading(true);
    // Review finding #9: clearing actionMessage here erased the just-created
    // temp password on the refresh that immediately follows create/reset.
    // Mutation handlers clear it explicitly before starting a new operation.
    try {
      const me = await adminJson<{ id: string }>('/api/v1/auth/admin/me');
      setSelfId(me.id);
      const data = await adminJson<{ items: StaffResponseItem[] }>('/api/v1/admin/staff');
      setStaff(data.items);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void handleLoadStaff();
  }, [handleLoadStaff]);

  const handleCreateStaff = async () => {
    try {
      const result = await adminJson<{ data: StaffResponseItem; tempPassword: string }>(
        '/api/v1/admin/staff',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: newEmail, fullName: newFullName, role: newRole }),
        },
      );
      setTempPassword(result.tempPassword);
      setActionMessage(
        `สร้างพนักงานสำเร็จ — รหัสผ่านชั่วคราว (แสดงครั้งเดียว): ${result.tempPassword}`,
      );
      setShowCreateForm(false);
      setNewEmail('');
      setNewFullName('');
      setNewRole('order_manager');
      void handleLoadStaff();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'ERROR';
      setActionMessage(
        msg === 'EMAIL_ALREADY_EXISTS' ? 'อีเมลนี้มีอยู่แล้ว' : `เกิดข้อผิดพลาด: ${msg}`,
      );
    }
  };

  const handleError = (e: unknown, friendly: string) => {
    const msg = e instanceof Error ? e.message : 'ERROR';
    setActionMessage(
      msg === 'LAST_SUPER_ADMIN'
        ? 'ไม่สามารถดำเนินการกับ Super Admin คนสุดท้ายได้'
        : msg === 'CANNOT_MODIFY_SELF'
          ? 'ไม่สามารถดำเนินการกับบัญชีตัวเองได้'
          : (`เกิดข้อผิดพลาด: ${msg}` ?? friendly),
    );
  };

  const handleChangeRole = async (staffId: string, newRole: AdminRole) => {
    try {
      await adminJson(`/api/v1/admin/staff/${staffId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'role', role: newRole }),
      });
      setActionMessage('เปลี่ยนบทบาทสำเร็จ — เซสชันเดิมของผู้ใช้ถูกเพิกถอน');
      void handleLoadStaff();
    } catch (e) {
      handleError(e, 'เปลี่ยนบทบาทไม่สำเร็จ');
    }
  };

  const handleDeactivate = async (staffId: string) => {
    try {
      await adminJson(`/api/v1/admin/staff/${staffId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'deactivate', deactivate: true }),
      });
      setActionMessage('ปิดใช้งานพนักงานสำเร็จ — เซสชันทั้งหมดถูกเพิกถอน');
      void handleLoadStaff();
    } catch (e) {
      handleError(e, 'ปิดใช้งานไม่สำเร็จ');
    }
  };

  const handleActivate = async (staffId: string) => {
    try {
      await adminJson(`/api/v1/admin/staff/${staffId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'deactivate', deactivate: false }),
      });
      setActionMessage('เปิดใช้งานพนักงานสำเร็จ');
      void handleLoadStaff();
    } catch (e) {
      handleError(e, 'เปิดใช้งานไม่สำเร็จ');
    }
  };

  const handleResetPassword = async (staffId: string) => {
    try {
      const result = await adminJson<{ tempPassword: string }>(`/api/v1/admin/staff/${staffId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset-password' }),
      });
      setTempPassword(result.tempPassword);
      setActionMessage(
        `รีเซ็ตรหัสผ่านสำเร็จ — รหัสชั่วคราว (แสดงครั้งเดียว): ${result.tempPassword}`,
      );
      void handleLoadStaff();
    } catch (e) {
      handleError(e, 'รีเซ็ตรหัสผ่านไม่สำเร็จ');
    }
  };

  const handleUnlock = async (staffId: string) => {
    try {
      await adminJson(`/api/v1/admin/staff/${staffId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock' }),
      });
      setActionMessage('ปลดล็อกบัญชีสำเร็จ');
      void handleLoadStaff();
    } catch (e) {
      handleError(e, 'ปลดล็อกไม่สำเร็จ');
    }
  };

  const pending = pendingAction;
  const pendingTitle =
    pending?.kind === 'role'
      ? 'ยืนยันเปลี่ยนบทบาท'
      : pending?.kind === 'deactivate'
        ? 'ยืนยันปิดใช้งานบัญชี'
        : pending?.kind === 'activate'
          ? 'ยืนยันเปิดใช้งานบัญชี'
          : 'ยืนยันรีเซ็ตรหัสผ่าน';
  const pendingTarget = pending
    ? [
        { label: 'พนักงาน', value: `${pending.staff.fullName} (${pending.staff.email})` },
        { label: 'บทบาทปัจจุบัน', value: ROLE_LABELS[pending.staff.role] },
        ...(pending.kind === 'role'
          ? [{ label: 'บทบาทใหม่', value: ROLE_LABELS[pending.role] }]
          : []),
      ]
    : [];
  const pendingConsequences =
    pending?.kind === 'role'
      ? [
          'สิทธิ์ของบัญชีนี้เปลี่ยนตามบทบาทใหม่ทันที',
          'เซสชันที่เปิดอยู่ของผู้ใช้รายนี้ถูกเพิกถอน ต้องเข้าสู่ระบบใหม่',
          'รายการที่ทำไปแล้วไม่ถูกย้อนกลับ',
        ]
      : pending?.kind === 'deactivate'
        ? [
            'บัญชีถูกปิดใช้งานและเข้าสู่ระบบไม่ได้อีก',
            'เซสชันที่เปิดอยู่ทั้งหมดถูกเพิกถอน',
            'สามารถเปิดใช้งานอีกครั้งได้ภายหลัง',
          ]
        : pending?.kind === 'activate'
          ? [
              'บัญชีกลับมาใช้งานได้ตามบทบาทเดิม',
              'ผู้ใช้ยังต้องเข้าสู่ระบบด้วยรหัสผ่านและ 2FA ของตัวเอง',
            ]
          : [
              'รหัสผ่านเดิมใช้ไม่ได้ทันที และระบบสร้างรหัสชั่วคราวใหม่',
              'รหัสชั่วคราวแสดงครั้งเดียวในหน้านี้ — ไม่บันทึกลงบันทึกหรืออีเมล',
              'ผู้ใช้ต้องตั้งรหัสผ่านใหม่เมื่อเข้าสู่ระบบครั้งถัดไป',
            ];
  const pendingConfirmLabel =
    pending?.kind === 'role'
      ? 'ยืนยันเปลี่ยนบทบาท'
      : pending?.kind === 'deactivate'
        ? 'ยืนยันปิดใช้งาน'
        : pending?.kind === 'activate'
          ? 'ยืนยันเปิดใช้งาน'
          : 'ยืนยันรีเซ็ตรหัสผ่าน';

  function runPending(): void {
    if (!pending) return;
    const target = pending;
    setPendingAction(null);
    if (target.kind === 'role') void handleChangeRole(target.staff.id, target.role);
    else if (target.kind === 'deactivate') void handleDeactivate(target.staff.id);
    else if (target.kind === 'activate') void handleActivate(target.staff.id);
    else void handleResetPassword(target.staff.id);
  }

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'พนักงาน' }]}>
      <div className="space-y-[15px]">
        <Admin3PageHeader
          eyebrow="พนักงาน"
          title="พนักงานและสิทธิ์"
          description="บัญชีทีม บทบาทที่กำหนด และสิ่งที่แต่ละบทบาททำได้ — การเปลี่ยนแปลงทุกครั้งต้องยืนยันและถูกบันทึกโดยเซิร์ฟเวอร์"
          actions={
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <RowDensityToggle density={density} onToggle={toggleDensity} />
              <button
                onClick={handleLoadStaff}
                disabled={loading}
                className="rounded-md border border-line-subtle px-4 py-2 text-sm text-fg-secondary hover:bg-surface"
              >
                {loading ? 'กำลังโหลด...' : 'โหลดรายชื่อ'}
              </button>
              <button
                onClick={() => setShowCreateForm(true)}
                className="inline-flex items-center gap-2 rounded-md bg-peach-500 px-4 py-2 text-sm font-medium text-fg hover:bg-peach-400"
              >
                <Plus size={16} /> เพิ่มพนักงาน
              </button>
            </div>
          }
        />

        {/* Six roles, in words staff can use. Read from the permission registry:
            this guide cannot claim an ability the server does not grant. */}
        <section aria-labelledby="staff-roles" className="space-y-2">
          <div>
            <h2 id="staff-roles" className="text-lg font-semibold text-fg">
              บทบาททั้ง 6 และสิ่งที่ทำได้
            </h2>
            <p className="mt-0.5 text-sm text-fg-muted">
              “ดู” คือเปิดอ่านได้ · “แก้ไข” คือเปลี่ยนข้อมูลได้ · สิทธิ์ที่ละเอียดอ่อนต้องยืนยันก่อนทุกครั้ง
            </p>
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {ALL_ROLES.map((role) => {
              const permissions = ROLE_PERMISSIONS[role];
              const workspaces = visibleWorkspaces(role);
              const canEdit = permissions.filter((permission) => !isViewingPermission(permission));
              const sensitive = SENSITIVE.filter((permission) => permissions.includes(permission));
              return (
                <div
                  key={role}
                  className="rounded-[12px] border border-line-subtle bg-surface p-4"
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                    <ShieldCheck size={15} className="text-fg-brand" aria-hidden="true" />
                    {ROLE_LABELS[role]}
                  </p>
                  <p className="mt-1 text-xs text-fg-secondary">{ROLE_RESPONSIBILITY[role]}</p>
                  <p className="mt-2 text-xs text-fg-muted">
                    <span className="font-medium text-fg-secondary">เข้าถึง:</span>{' '}
                    {workspaces.map((workspace) => workspace.label).join(' · ')}
                  </p>
                  <p className="mt-1 text-xs text-fg-muted">
                    <span className="font-medium text-fg-secondary">แก้ไขได้:</span>{' '}
                    {canEdit.length === 0
                      ? 'ไม่มี — ดูอย่างเดียว'
                      : `${canEdit.length} สิทธิ์`}
                  </p>
                  <p className="mt-1 text-xs text-fg-placeholder">
                    สิทธิ์ที่ต้องยืนยัน: {sensitive.length === 0 ? 'ไม่มี' : sensitive.map(permissionLabel).join(', ')}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {actionMessage && (
          <div className="rounded-md border border-jade-500/40 bg-jade-500/10 px-4 py-3 text-sm text-jade-700">
            {actionMessage}
            {tempPassword && (
              <button
                onClick={() => {
                  navigator.clipboard.writeText(tempPassword);
                  setActionMessage('คัดลอกรหัสผ่านแล้ว');
                }}
                className="ml-2 inline-flex items-center gap-1 text-fg-brand hover:text-fg-brand"
              >
                <Copy size={12} /> คัดลอก
              </button>
            )}
          </div>
        )}

        {/* Create Staff Form */}
        {showCreateForm && (
          <div className="rounded-md border border-line-subtle bg-surface p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-fg">เพิ่มพนักงานใหม่</h2>
              <button
                onClick={() => setShowCreateForm(false)}
                className="text-fg-placeholder hover:text-fg"
              >
                <XCircle size={20} />
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-sm text-fg-muted">อีเมล</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg focus:border-line-brand"
                  placeholder="staff@nong-kati.co.th"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-fg-muted">ชื่อ</label>
                <input
                  type="text"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg focus:border-line-brand"
                  placeholder="ชื่อ-นามสกุล"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-fg-muted">บทบาท</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AdminRole)}
                  className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg focus:border-line-brand"
                >
                  {ALL_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-4 flex gap-3">
              <button
                onClick={handleCreateStaff}
                disabled={!newEmail || !newFullName}
                className="rounded-md bg-peach-500 px-4 py-2 text-sm font-medium text-fg hover:bg-peach-400 disabled:opacity-50"
              >
                สร้าง
              </button>
              <button
                onClick={() => setShowCreateForm(false)}
                className="rounded-md border border-line-subtle px-4 py-2 text-sm text-fg-muted hover:bg-surface"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        )}

        {/* Staff Table */}
        <DataTable
          label="รายชื่อพนักงาน"
          density={density}
          minWidth={1040}
          columns={[
            { key: 'email', label: 'อีเมล', width: 230 },
            { key: 'name', label: 'ชื่อ', width: 190 },
            { key: 'role', label: 'บทบาท', align: 'center', width: 170 },
            { key: 'status', label: 'สถานะ', align: 'center', width: 110 },
            { key: 'totp', label: '2FA', align: 'center', width: 70 },
            { key: 'lastLogin', label: 'เข้าสู่ระบบล่าสุด', align: 'center', width: 130 },
            { key: 'actions', label: 'จัดการ', align: 'right', width: 260 },
          ]}
        >
          <tbody>
            {loadError ? (
              <TableRowState
                colSpan={7}
                kind="error"
                title="โหลดรายชื่อพนักงานไม่สำเร็จ"
                onRetry={() => void handleLoadStaff()}
              />
            ) : loading ? (
              <TableRowState colSpan={7} kind="loading" title="กำลังโหลดรายชื่อพนักงาน…" />
            ) : staff.length === 0 ? (
              <TableRowState
                colSpan={7}
                kind="empty"
                title="ยังไม่มีพนักงาน"
                detail="กด “เพิ่มพนักงาน” เพื่อสร้างบัญชีแรก"
              />
            ) : (
              staff.map((member) => (
                <tr key={member.id} className="border-b border-line-subtle hover:bg-surface">
                  <td className="px-4 py-3 text-fg-secondary">{member.email}</td>
                  <td className="px-4 py-3 text-fg-secondary">{member.fullName}</td>
                  <td className="px-4 py-3 text-center">
                    <select
                      value={member.role}
                      disabled={member.id === selfId}
                      title={member.id === selfId ? 'บัญชีของคุณเอง' : undefined}
                      onChange={(e) =>
                        setPendingAction({
                          kind: 'role',
                          staff: member,
                          role: e.target.value as AdminRole,
                        })
                      }
                      className="rounded border border-line-subtle bg-surface px-2 py-1 text-xs text-fg-secondary focus:border-line-brand disabled:opacity-50"
                    >
                      {ALL_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABELS[role]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                        member.status === 'active'
                          ? 'bg-jade-500/15 text-fg-success'
                          : 'bg-coral-500/15 text-fg-error',
                      )}
                    >
                      {member.status === 'active' ? 'ใช้งาน' : 'ปิดใช้งาน'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center text-xs text-fg-placeholder">
                    {member.totpConfirmed ? '✓' : '✗'}
                  </td>
                  <td className="px-4 py-3 text-center text-xs text-fg-placeholder">
                    {member.lastLoginAt
                      ? new Date(member.lastLoginAt).toLocaleDateString('th-TH')
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1 whitespace-nowrap">
                      <button
                        onClick={() => setCapabilityStaff(member)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-fg-secondary hover:bg-surface"
                      >
                        <Eye size={12} /> สิทธิ์
                      </button>
                      {member.status === 'locked' && (
                        <button
                          onClick={() => handleUnlock(member.id)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-fg-warning hover:bg-surface-sunken"
                        >
                          <LockOpen size={12} /> ปลดล็อก
                        </button>
                      )}
                      {member.id !== selfId && (
                        <button
                          onClick={() => setPendingAction({ kind: 'reset', staff: member })}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-fg-secondary hover:bg-surface"
                        >
                          <KeyRound size={12} /> รีเซ็ตรหัสผ่าน
                        </button>
                      )}
                      {member.status === 'active' ? (
                        member.id !== selfId && (
                          <button
                            onClick={() => setPendingAction({ kind: 'deactivate', staff: member })}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-fg-error hover:bg-error"
                          >
                            <UserMinus size={12} /> ปิดใช้งาน
                          </button>
                        )
                      ) : (
                        <button
                          onClick={() => setPendingAction({ kind: 'activate', staff: member })}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-fg-success hover:bg-jade-900/20"
                        >
                          <UserCheck size={12} /> เปิดใช้งาน
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>

        <p className="text-xs text-fg-placeholder">
          การเปลี่ยนบทบาท การปิด/เปิดใช้งาน และการรีเซ็ตรหัสผ่าน ถูกตรวจและบันทึกโดยเซิร์ฟเวอร์
          ระบบไม่แสดงรหัสผ่านถาวรหรือข้อมูล 2FA ของพนักงานคนใด
        </p>

        {/* Read-only capability view for one account. */}
        {capabilityStaff && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#30251f]/55 p-4"
            onClick={() => setCapabilityStaff(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="staff-capability-title"
              tabIndex={-1}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setCapabilityStaff(null);
              }}
              className="max-h-[calc(100dvh-28px)] w-full max-w-[620px] overflow-auto rounded-[14px] border border-line-subtle bg-surface-elevated shadow-clay-lg"
            >
              <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-3.5">
                <div>
                  <h2 id="staff-capability-title" className="text-lg font-semibold text-fg">
                    สิทธิ์ของ {capabilityStaff.fullName}
                  </h2>
                  <p className="mt-0.5 text-sm text-fg-muted">
                    {capabilityStaff.email} · {ROLE_LABELS[capabilityStaff.role]} ·{' '}
                    {capabilityStaff.status === 'active' ? 'ใช้งาน' : 'ปิดใช้งาน'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCapabilityStaff(null)}
                  aria-label="ปิดหน้าต่างสิทธิ์"
                  className="rounded-[6px] p-1 text-fg-placeholder hover:bg-surface hover:text-fg"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-4 px-5 py-4 text-sm">
                <div>
                  <p className="mb-1 font-medium text-fg">พื้นที่ที่เข้าได้</p>
                  <p className="text-fg-secondary">
                    {visibleWorkspaces(capabilityStaff.role)
                      .map((workspace) => workspace.label)
                      .join(' · ')}
                  </p>
                </div>
                <div>
                  <p className="mb-1 font-medium text-fg">สิทธิ์การดู</p>
                  <p className="text-fg-secondary">
                    {ROLE_PERMISSIONS[capabilityStaff.role]
                      .filter(isViewingPermission)
                      .map(permissionLabel)
                      .join(' · ') || 'ไม่มี'}
                  </p>
                </div>
                <div>
                  <p className="mb-1 font-medium text-fg">สิทธิ์การแก้ไข</p>
                  <p className="text-fg-secondary">
                    {ROLE_PERMISSIONS[capabilityStaff.role]
                      .filter((permission) => !isViewingPermission(permission))
                      .map(permissionLabel)
                      .join(' · ') || 'ไม่มี — ดูอย่างเดียว'}
                  </p>
                </div>
                <div>
                  <p className="mb-1 font-medium text-fg">การกระทำที่ถูกจำกัดหรือต้องยืนยัน</p>
                  <p className="text-fg-secondary">
                    {SENSITIVE.filter((permission) =>
                      ROLE_PERMISSIONS[capabilityStaff.role].includes(permission),
                    )
                      .map(permissionLabel)
                      .join(' · ') ||
                      'ไม่มีสิทธิ์ที่ละเอียดอ่อนในบทบาทนี้'}
                  </p>
                </div>
                <p className="text-xs text-fg-placeholder">
                  สิทธิ์นี้มาจากทะเบียนบทบาทของระบบ — การเข้าถึงจริงยังถูกตรวจที่เซิร์ฟเวอร์ทุกคำขอ
                </p>
              </div>
              <div className="flex justify-end border-t border-line-subtle bg-surface px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setCapabilityStaff(null)}
                  className="inline-flex h-10 items-center rounded-[8px] border border-line-subtle bg-surface px-4 text-sm font-semibold text-fg hover:bg-surface-base"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        )}

        <Admin3ConfirmDialog
          open={pendingAction !== null}
          title={pendingTitle}
          target={pendingTarget}
          consequences={pendingConsequences}
          confirmLabel={pendingConfirmLabel}
          tone={pendingAction?.kind === 'role' || pendingAction?.kind === 'deactivate' ? 'danger' : 'primary'}
          onConfirm={runPending}
          onCancel={() => setPendingAction(null)}
        />
      </div>
    </AdminShell>
  );
}
