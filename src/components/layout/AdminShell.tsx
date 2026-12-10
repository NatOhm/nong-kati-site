'use client';

/**
 * 05-components.md §1.7 — Admin Shell.
 *
 * Since Admin 3.0 Phase 01 this file is the compatibility door only: every
 * existing page still renders `<AdminShell staffRole=… breadcrumbs=…>`, and it
 * forwards those props to the new chrome. Keeping the name (and the prop
 * shape) is what lets the shell change without editing ~29 page files, and it
 * keeps the classic `AdminSidebar`/`AdminTopBar` modules in the tree untouched
 * as a rollback path.
 *
 * The rendered implementation is `components/admin3/Admin3Shell.tsx`; the
 * shell geometry tokens are owned by `[data-admin]` in `src/styles/tokens.css`.
 */

import { Admin3Shell } from '@/components/admin3/Admin3Shell';
import { type AdminRole } from '@/types/auth';

export interface AdminShellProps {
  children: React.ReactNode;
  /**
   * Pre-/me placeholder ONLY. Omit it: the signed-in admin's real name from
   * /me wins, and until then the neutral "แอดมิน" shows instead of a lie.
   */
  staffName?: string;
  staffRole: AdminRole;
  notificationCount?: number;
  breadcrumbs?: { label: string; href?: string }[];
  className?: string;
}

export function AdminShell({
  children,
  staffName,
  staffRole,
  notificationCount = 0,
  breadcrumbs,
  className,
}: AdminShellProps): React.JSX.Element {
  return (
    <Admin3Shell
      staffRole={staffRole}
      notificationCount={notificationCount}
      {...(staffName ? { staffName } : {})}
      {...(breadcrumbs ? { breadcrumbs } : {})}
      {...(className ? { className } : {})}
    >
      {children}
    </Admin3Shell>
  );
}
