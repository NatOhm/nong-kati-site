'use client';

import Link from 'next/link';

import { useCustomerProfile } from '@/components/layout/CustomerProfileProvider';

export default function ProfilePage(): React.JSX.Element {
  const { profile } = useCustomerProfile();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-fg">โปรไฟล์ของฉัน</h1>
      <div className="clay-card space-y-3 p-5">
        <h2 className="text-lg font-semibold text-fg">ข้อมูลบัญชี</h2>
        {profile?.fullName && <p className="font-medium text-fg">{profile.fullName}</p>}
        {profile?.email && <p className="break-all text-sm text-fg-muted">{profile.email}</p>}
        <Link href="/account/settings" className="inline-block text-sm font-semibold text-fg-brand hover:underline">
          แก้ไขข้อมูลบัญชี
        </Link>
      </div>
      <Link href="/account/wallet#activity" className="inline-block text-sm font-semibold text-fg-brand hover:underline">
        ดูประวัติการเติมเงินและการใช้เครดิต
      </Link>
    </div>
  );
}
