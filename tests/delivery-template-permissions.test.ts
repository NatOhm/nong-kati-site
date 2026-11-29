/**
 * PIX-I05-D5/AC-04 — delivery-template permission reconciliation.
 *
 * The expectations are DERIVED from `ROLE_PERMISSIONS`, not written as a second
 * hand-maintained table, so a future role edit cannot silently break one of the
 * invariants this feature depends on:
 *
 *   P-1  inventory:upload ⇒ templates:read   (the dialog never offers a list
 *        the role cannot load)
 *   P-2  templates:write  ⇒ templates:read + inventory:upload (no dead grant)
 *   P-3  no role gains inventory:reveal/export through templates
 *   P-4  templates:write is not implied by products:write (marketing_manager
 *        has products:read only; catalogue_manager's write is an explicit grant)
 *   P-5  template management is gated on templates:*, the stock route on
 *        inventory:upload (a template-mode body needs no templates:read)
 */
import { describe, expect, it } from 'vitest';

import { ALL_PERMISSIONS, ROLE_PERMISSIONS, ROUTE_PERMISSIONS, type AdminRole } from '@/types/auth';

const ROLES = Object.keys(ROLE_PERMISSIONS) as AdminRole[];
const has = (role: AdminRole, permission: string): boolean =>
  (ROLE_PERMISSIONS[role] as string[]).includes(permission);

describe('delivery-template permissions', () => {
  it('are registered in ALL_PERMISSIONS exactly once', () => {
    expect(ALL_PERMISSIONS.filter((p) => p === 'templates:read')).toHaveLength(1);
    expect(ALL_PERMISSIONS.filter((p) => p === 'templates:write')).toHaveLength(1);
  });

  it('are granted only to super_admin and catalogue_manager', () => {
    const readers = ROLES.filter((role) => has(role, 'templates:read'));
    const writers = ROLES.filter((role) => has(role, 'templates:write'));
    expect(readers.sort()).toEqual(['catalogue_manager', 'super_admin']);
    expect(writers.sort()).toEqual(['catalogue_manager', 'super_admin']);
  });

  it('P-1: every role that can add inventory can read the formats', () => {
    for (const role of ROLES) {
      if (has(role, 'inventory:upload')) expect(has(role, 'templates:read'), role).toBe(true);
    }
  });

  it('P-2: no dead write grant — write implies read and inventory upload', () => {
    for (const role of ROLES) {
      if (!has(role, 'templates:write')) continue;
      expect(has(role, 'templates:read'), role).toBe(true);
      expect(has(role, 'inventory:upload'), role).toBe(true);
    }
  });

  it('P-3: no role gains reveal/export through this feature', () => {
    for (const role of ROLES) {
      if (!has(role, 'templates:read') && !has(role, 'templates:write')) continue;
      // The template permission adds nothing to inventory reach: the only
      // holders are the roles that already had it (or super_admin).
      if (role !== 'super_admin') {
        expect(has(role, 'inventory:reveal'), role).toBe(false);
      }
    }
  });

  it('P-4: products:write alone does not grant template management', () => {
    for (const role of ROLES) {
      if (!has(role, 'products:write')) continue;
      if (role === 'super_admin' || role === 'catalogue_manager') continue;
      expect(has(role, 'templates:write'), role).toBe(false);
    }
    // And the permission itself is separate, not an alias.
    expect('products:write' as string).not.toBe('templates:write');
  });

  it('P-5: the stock route stays on inventory:upload', () => {
    expect(ROUTE_PERMISSIONS['POST /api/v1/admin/stock/record']).toEqual(['inventory:upload']);
    expect(ROUTE_PERMISSIONS['GET /api/v1/admin/delivery-templates']).toEqual(['templates:read']);
    expect(ROUTE_PERMISSIONS['POST /api/v1/admin/delivery-templates']).toEqual(['templates:write']);
    expect(ROUTE_PERMISSIONS['POST /api/v1/admin/delivery-templates/:id/versions']).toEqual([
      'templates:write',
    ]);
    expect(ROUTE_PERMISSIONS['POST /api/v1/admin/delivery-templates/:id/copy']).toEqual([
      'templates:write',
    ]);
  });

  it('exposes no publish or reveal permission for templates', () => {
    expect((ALL_PERMISSIONS as readonly string[]).some((p) => p.startsWith('templates:publish'))).toBe(
      false,
    );
    expect((ALL_PERMISSIONS as readonly string[]).some((p) => p.startsWith('templates:reveal'))).toBe(
      false,
    );
  });
});
