/**
 * PIX-I05-D10/AC-03 — `NK_DELIVERY_TEMPLATES` off is byte-for-byte baseline.
 *
 * Flag off must mean: template routes answer 404 FEATURE_DISABLED, a
 * `mode: "template"` inventory request is refused with 400 before any template
 * read, an unprivileged role still gets an honest 403, and an unauthenticated
 * caller still gets 401. Nothing template-related is read from the database.
 *
 * Prisma is mocked to THROW past `adminUser` (which the JWT guard legitimately
 * reads), so reaching a template table would fail loudly rather than pass by
 * accident.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaThrow } = vi.hoisted(() => {
  const adminUser = {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
      const match = /^admin-(.+)$/.exec(where.id);
      if (!match) return null;
      return {
        role: match[1],
        status: 'active',
        sessionsInvalidBefore: null,
        mustChangePassword: false,
      };
    }),
  };
  const prismaThrow = new Proxy(
    { adminUser },
    {
      get(target, model) {
        if (model === 'adminUser') return target.adminUser;
        throw new Error(`PRISMA_REACHED_WITH_FLAG_OFF: ${String(model)}`);
      },
    },
  );
  return { prismaThrow };
});

vi.mock('@/lib/db', () => ({ prisma: prismaThrow }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, cache: (fn: unknown) => fn };
});

import { issueAdminJwt } from '@/lib/jwt';
import { ROLE_PERMISSIONS, type AdminRole } from '@/types/auth';
import { GET as listTemplates, POST as createTemplate } from '@/app/api/v1/admin/delivery-templates/route';
import { PATCH as patchTemplate } from '@/app/api/v1/admin/delivery-templates/[id]/route';
import { POST as addRecord } from '@/app/api/v1/admin/stock/record/route';

async function tokenFor(role: AdminRole): Promise<string> {
  return issueAdminJwt(`admin-${role}`, `${role}@nong-kati.test`, role, [
    ...ROLE_PERMISSIONS[role],
  ]);
}

function get(url: string, token?: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

function post(url: string, body: unknown, token?: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.unstubAllEnvs();
  // Default: flag unset. Individual tests opt in.
  delete process.env['NK_DELIVERY_TEMPLATES'];
});

describe('flag off — routes', () => {
  it('GET list returns 404 FEATURE_DISABLED for a permitted role', async () => {
    const token = await tokenFor('super_admin');
    const res = await listTemplates(get('/api/v1/admin/delivery-templates?productId=p-1', token));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'FEATURE_DISABLED' });
  });

  it('POST create and PATCH return 404 before parsing the body', async () => {
    const token = await tokenFor('catalogue_manager');
    const created = await createTemplate(
      post('/api/v1/admin/delivery-templates', { values: 'leak' }, token),
    );
    expect(created.status).toBe(404);
    expect(await created.json()).toEqual({ error: 'FEATURE_DISABLED' });

    const patched = await patchTemplate(
      new NextRequest('http://localhost/api/v1/admin/delivery-templates/dt-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ isArchived: true }),
      }),
      { params: Promise.resolve({ id: 'dt-1' }) },
    );
    expect(patched.status).toBe(404);
  });

  it('keeps 401 and 403 honest — the flag never masks a real denial', async () => {
    expect((await listTemplates(get('/api/v1/admin/delivery-templates?productId=p-1'))).status).toBe(
      401,
    );

    const orderManager = await tokenFor('order_manager');
    const denied = await listTemplates(
      get('/api/v1/admin/delivery-templates?productId=p-1', orderManager),
    );
    expect(denied.status).toBe(403);
  });
});

describe('flag off — inventory', () => {
  it('refuses mode:"template" with 400 and never touches a template table', async () => {
    const token = await tokenFor('catalogue_manager');
    const res = await addRecord(
      post(
        '/api/v1/admin/stock/record',
        {
          productId: 'p-1',
          variantId: 'v-1',
          mode: 'template',
          templateId: 'dt-1',
          templateVersion: 1,
          templateValues: { fld_aaaaaaaaaaaa: 'x' },
          apply: true,
        },
        token,
      ),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'FEATURE_DISABLED' });
  });

  it('raw entry is untouched by the flag (no feature check on that path)', async () => {
    // Raw reaches the catalogue read — the mock throws past `adminUser`, which
    // proves the flag did NOT intercept it with 400 FEATURE_DISABLED. Raw and
    // structured behaviour itself is covered by the full inventory suites.
    const token = await tokenFor('catalogue_manager');
    await expect(
      addRecord(
        post(
          '/api/v1/admin/stock/record',
          { productId: 'p-1', variantId: 'v-1', mode: 'raw', raw: 'a@b.co:pass', apply: true },
          token,
        ),
      ),
    ).rejects.toThrow(/PRISMA_REACHED_WITH_FLAG_OFF/);
  });
});

describe('flag parsing', () => {
  it('is off by default and on only for an explicit truthy value', async () => {
    const { isDeliveryTemplatesEnabled } = await import('@/lib/featureFlags');
    expect(isDeliveryTemplatesEnabled()).toBe(false);

    for (const value of ['1', 'true', 'TRUE', 'on', 'yes', ' 1 ']) {
      vi.stubEnv('NK_DELIVERY_TEMPLATES', value);
      expect(isDeliveryTemplatesEnabled(), value).toBe(true);
    }
    for (const value of ['0', 'false', 'off', 'no', '', 'maybe']) {
      vi.stubEnv('NK_DELIVERY_TEMPLATES', value);
      expect(isDeliveryTemplatesEnabled(), value).toBe(false);
    }
  });
});
