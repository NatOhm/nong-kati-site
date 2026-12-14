/**
 * Authorization for state-changing internal maintenance handlers (NK05-01).
 *
 * Two callers may run these handlers, and they are NOT the same authority:
 *
 *   scheduled service — presents `NK_CRON_SECRET` (x-cron-token /
 *                       x-outbox-token / Bearer). It is the machine identity
 *                       installed by the operator; it needs no administrator
 *                       account and no role.
 *   administrator     — presents an admin JWT. A valid token alone is no
 *                       longer enough: the account must hold the capability
 *                       named for THIS operation, must still be active, and
 *                       must not be under a mandatory password change.
 *
 * Before this helper, every internal sweep accepted any valid admin JWT, so a
 * support or catalogue account could trigger order expiry, outbox delivery,
 * slip re-checks or promotion expiry. The capability is now per operation.
 */
import type { NextRequest } from 'next/server';

import { constantTimeEquals } from '@/lib/crypto';
import { checkPermission } from '@/lib/rbac';
import type { AdminJwtPayload, Permission } from '@/types/auth';

export type MaintenanceActor =
  | { kind: 'scheduled' }
  | { kind: 'admin'; payload: AdminJwtPayload };

export type MaintenanceDecision =
  | { ok: true; actor: MaintenanceActor }
  | { ok: false; status: 401 | 403 | 503; error: string };

/** The token an operator or a scheduler presents, in the established headers. */
export function readMaintenanceCredentials(req: NextRequest): {
  headerToken: string;
  bearerToken: string;
} {
  const bearer = req.headers.get('authorization');
  const headerToken =
    req.headers.get('x-cron-token') ?? req.headers.get('x-outbox-token') ?? '';
  const bearerToken = bearer?.startsWith('Bearer ') ? bearer.slice(7) : '';
  return { headerToken, bearerToken };
}

export interface MaintenanceAccessInput {
  /** `process.env.NK_CRON_SECRET` as read by the handler. */
  secret: string | undefined;
  headerToken: string;
  bearerToken: string;
  /** The explicit capability this operation needs from an administrator. */
  capability: Permission;
  /** Injected for isolated tests; production passes `checkPermission`. */
  checkAdmin: (
    token: string,
    capability: Permission,
  ) => Promise<
    | { allowed: true; payload: AdminJwtPayload | undefined }
    | { allowed: false; error: string | undefined }
  >;
  /** Error code used when the scheduler secret is not configured. */
  disabledCode?: string | undefined;
}

/**
 * Decide whether this request may run the operation.
 *
 * Order is deliberate and fail-closed:
 *  1. no `NK_CRON_SECRET` → 503, exactly as before (a missing secret disables
 *     the sweep instead of opening it);
 *  2. the presented token equals the secret → scheduled service;
 *  3. otherwise a Bearer admin JWT must hold the operation's capability;
 *  4. otherwise 401.
 */
export async function evaluateMaintenanceAccess(
  input: MaintenanceAccessInput,
): Promise<MaintenanceDecision> {
  if (!input.secret) {
    return { ok: false, status: 503, error: input.disabledCode ?? 'SWEEP_DISABLED' };
  }

  const presented = input.headerToken || input.bearerToken;
  if (presented && constantTimeEquals(presented, input.secret)) {
    return { ok: true, actor: { kind: 'scheduled' } };
  }

  if (!input.bearerToken) {
    return { ok: false, status: 401, error: 'UNAUTHENTICATED' };
  }

  const check = await input.checkAdmin(input.bearerToken, input.capability);
  if (!check.allowed) {
    // A forced-password-change account sits on every route with zeroed
    // permissions; naming the real reason keeps the operator from asking for
    // access they already have. Restricted roles get a plain refusal.
    return {
      ok: false,
      status: 403,
      error: check.error ?? 'INSUFFICIENT_PERMISSIONS',
    };
  }

  // `checkPermission` always returns a payload when allowed; without one the
  // request cannot be attributed, so it is refused rather than run as unknown.
  if (!check.payload) {
    return { ok: false, status: 403, error: 'INSUFFICIENT_PERMISSIONS' };
  }

  return { ok: true, actor: { kind: 'admin', payload: check.payload } };
}

/** Production wrapper: real JWT verification + live role state via RBAC. */
export async function authorizeMaintenance(
  req: NextRequest,
  capability: Permission,
  disabledCode?: string,
): Promise<MaintenanceDecision> {
  const { headerToken, bearerToken } = readMaintenanceCredentials(req);
  return evaluateMaintenanceAccess({
    secret: process.env['NK_CRON_SECRET'],
    headerToken,
    bearerToken,
    capability,
    disabledCode,
    checkAdmin: async (token, required) => {
      const result = await checkPermission(token, required);
      return result.allowed
        ? { allowed: true, payload: result.payload }
        : { allowed: false, error: result.error };
    },
  });
}

/**
 * The capability each administrator-initiated maintenance operation requires.
 * Declared together so a reader can see the whole surface in one place.
 */
export const MAINTENANCE_CAPABILITIES = {
  'orders/expire': 'orders:write',
  'orders/slip-recheck': 'orders:write',
  'email-outbox/drain': 'orders:write',
  'promotions/expire': 'promotions:write',
} as const satisfies Record<string, Permission>;
