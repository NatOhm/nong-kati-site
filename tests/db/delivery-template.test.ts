/**
 * PIX-I05-E — delivery templates on the real engine (MariaDB).
 *
 * `npm test` mocks Prisma, so it can prove the shape of a call but not what the
 * engine does when two writers race, when a template is archived mid-draft, or
 * when a batch must carry provenance. This spec drives the real route handlers
 * against a throwaway schema and asserts the acceptance rules:
 *
 *   CAS      two editors on the same base → one 201, one 409, ONE new version.
 *   ARCHIVE  apply after archive → 409, zero GiftCode rows, zero batch rows.
 *   REBOUND  apply after a move → 200 with templateRebound, pinned bytes stored.
 *   COPY     a foreign target fails the whole request before any insert.
 *   PROV     a template add writes batch.deliveryTemplateVersionId and audit
 *            metadata with ids/version only — never the instructions.
 *
 * Excluded from `npm test` (see `vitest.db.config.ts`). Run against a
 * THROWAWAY database:
 *
 *   mysql -h 127.0.0.1 -u root -e "CREATE DATABASE nk_pix_i05"
 *   DATABASE_URL=mysql://root:@127.0.0.1:3306/nk_pix_i05 \
 *   DATABASE_DIRECT_URL=… npx prisma db push --skip-generate
 *   DATABASE_URL=… DATABASE_DIRECT_URL=… npx vitest run \
 *     --config vitest.db.config.ts tests/db/delivery-template.test.ts
 *
 * The spec refuses a non-loopback host and deletes everything it creates.
 */
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { issueAdminJwt } from '@/lib/jwt';
import { ROLE_PERMISSIONS } from '@/types/auth';
import {
  GET as GET_LIST,
  POST as createTemplate,
} from '@/app/api/v1/admin/delivery-templates/route';
import { PATCH as patchTemplate } from '@/app/api/v1/admin/delivery-templates/[id]/route';
import { POST as createVersion } from '@/app/api/v1/admin/delivery-templates/[id]/versions/route';
import { POST as copyTemplate } from '@/app/api/v1/admin/delivery-templates/[id]/copy/route';
import { POST as addRecord } from '@/app/api/v1/admin/stock/record/route';
import type { DeliveryMethod } from '@/lib/deliveryRecord';
import {
  contentHash,
  templateFieldsFromJson,
  type TemplateContent,
  type TemplateField,
} from '@/lib/deliveryTemplate';

// The crypto module reads these at call time; the DB config only pins JWT.
process.env['NK_GIFT_CODE_ENCRYPTION_KEY'] = 'e'.repeat(64);
process.env['NK_DELIVERY_TEMPLATES'] = '1';

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const suffix = `PIXI05-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let adminId = '';
let categoryId = '';
let productId = '';
let variantA = '';
let variantB = '';
let otherProductId = '';
let otherVariantId = '';
let token = '';
let catalogueToken = '';
let orderManagerToken = '';
let catalogueId = '';
let orderManagerId = '';

function request(urlPath: string, method: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost${urlPath}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

interface CreatedTemplate {
  id: string;
  currentVersion: number;
  /** The version-1 content as the SERVER stored it — with its field keys. */
  content: TemplateContent;
  mail: string;
  pass: string;
}

function content(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    deliveryMethod: 'email',
    header: `✿シ ${suffix}`,
    fields: [
      // No `key`: field keys are server-owned on create, so the request must
      // not pretend to choose them (a supplied key is a strict-body rejection).
      { label: '𝗠𝗮𝗶𝗹', type: 'email', required: true },
      { label: '𝗣𝗮𝘀𝘀', type: 'password', required: true },
    ],
    destinationIndex: 0,
    instructions: '✦ เข้าได้ 1 อุปกรณ์เท่านั้น',
    ...over,
  };
}

async function storedContent(templateId: string, version = 1): Promise<TemplateContent> {
  const row = await prisma.deliveryTemplateVersion.findUnique({
    where: { templateId_version: { templateId, version } },
    select: {
      deliveryMethod: true,
      destinationKey: true,
      header: true,
      fields: true,
      instructions: true,
    },
  });
  if (!row) throw new Error(`version ${version} of ${templateId} is missing`);
  const fields: TemplateField[] | null = templateFieldsFromJson(row.fields);
  if (!fields) throw new Error(`version ${version} of ${templateId} has unreadable fields`);
  return { ...row, deliveryMethod: row.deliveryMethod as DeliveryMethod, fields };
}

/** A later version keeps the keys v1 was given, so values and history survive. */
function nextContent(template: CreatedTemplate, over: Record<string, unknown> = {}) {
  return { ...template.content, ...over };
}

async function createTemplateRow(
  over: Record<string, unknown> = {},
): Promise<CreatedTemplate> {
  const res = await createTemplate(
    request('/api/v1/admin/delivery-templates', 'POST', {
      productId,
      variantId: variantA,
      name: `tpl-${Math.random().toString(36).slice(2, 8)}`,
      content: (over['content'] as Record<string, unknown> | undefined) ?? content(),
      ...over,
    }),
  );
  const text = await res.text();
  expect(res.status, text).toBe(201);
  const body = JSON.parse(text) as { template: { id: string; currentVersion: number } };
  const stored = await storedContent(body.template.id);
  return {
    id: body.template.id,
    currentVersion: body.template.currentVersion,
    content: stored,
    mail: stored.fields[0]!.key,
    pass: stored.fields[1]!.key,
  };
}

describe.skipIf(!loopback)('PIX-I05 delivery templates on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();

    const admin = await prisma.adminUser.create({
      data: {
        email: `pix-i05-${suffix}@example.test`.toLowerCase(),
        fullName: 'PIX I05 fixture',
        role: 'super_admin',
        status: 'active',
        passwordHash: 'scrypt$1$1$1$fixture$fixture',
      },
      select: { id: true, email: true },
    });
    adminId = admin.id;
    token = await issueAdminJwt(admin.id, admin.email, 'super_admin', [
      ...ROLE_PERMISSIONS['super_admin'],
    ]);
    // Representative non-super-admin roles, signed for real. The guard reads
    // the LIVE account (role + status) before trusting a claim, so each role
    // needs its own row — a borrowed claim on the super_admin account is not
    // a real catalogue_manager, and this assertion caught exactly that.
    const catalogue = await prisma.adminUser.create({
      data: {
        email: `pix-i05-cat-${suffix}@example.test`.toLowerCase(),
        fullName: 'PIX I05 catalogue',
        role: 'catalogue_manager',
        status: 'active',
        passwordHash: 'scrypt$1$1$1$fixture$fixture',
      },
      select: { id: true, email: true },
    });
    catalogueId = catalogue.id;
    catalogueToken = await issueAdminJwt(
      catalogue.id,
      catalogue.email,
      'catalogue_manager',
      [...ROLE_PERMISSIONS['catalogue_manager']],
    );

    const orderManager = await prisma.adminUser.create({
      data: {
        email: `pix-i05-ord-${suffix}@example.test`.toLowerCase(),
        fullName: 'PIX I05 orders',
        role: 'order_manager',
        status: 'active',
        passwordHash: 'scrypt$1$1$1$fixture$fixture',
      },
      select: { id: true, email: true },
    });
    orderManagerId = orderManager.id;
    orderManagerToken = await issueAdminJwt(
      orderManager.id,
      orderManager.email,
      'order_manager',
      [...ROLE_PERMISSIONS['order_manager']],
    );

    const category = await prisma.category.create({
      data: { name: `PIX I05 ${suffix}`, slug: `pix-i05-${suffix}`.toLowerCase() },
      select: { id: true },
    });
    categoryId = category.id;

    const product = await prisma.product.create({
      data: {
        name: `PIX I05 ${suffix}`,
        slug: `pix-i05-${suffix}`.toLowerCase(),
        categoryId,
        variants: {
          create: [
            { label: '30 วัน', price: 100, stock: 0, sortOrder: 0, isActive: true },
            { label: '60 วัน', price: 180, stock: 0, sortOrder: 1, isActive: true },
          ],
        },
      },
      include: { variants: true },
    });
    productId = product.id;
    variantA = product.variants[0]!.id;
    variantB = product.variants[1]!.id;

    const other = await prisma.product.create({
      data: {
        name: `PIX I05 other ${suffix}`,
        slug: `pix-i05-other-${suffix}`.toLowerCase(),
        categoryId,
        variants: { create: [{ label: 'อื่น', price: 50, stock: 0 }] },
      },
      include: { variants: true },
    });
    otherProductId = other.id;
    otherVariantId = other.variants[0]!.id;
  });

  afterAll(async () => {
    await prisma.giftCode.deleteMany({ where: { variantId: { in: [variantA, variantB, otherVariantId] } } });
    await prisma.codeUploadBatch.deleteMany({
      where: { variantId: { in: [variantA, variantB, otherVariantId] } },
    });
    await prisma.stockMove.deleteMany({
      where: { variantId: { in: [variantA, variantB, otherVariantId] } },
    });
    await prisma.deliveryTemplate.deleteMany({ where: { productId: { in: [productId, otherProductId] } } });
    await prisma.product.deleteMany({ where: { id: { in: [productId, otherProductId] } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.auditLog.deleteMany({
      where: { actorId: { in: [adminId, catalogueId, orderManagerId] } },
    });
    await prisma.adminUser.deleteMany({
      where: { id: { in: [adminId, catalogueId, orderManagerId] } },
    });
    await prisma.$disconnect();
  });

  it('authorizes by permission, not by role name', async () => {
    const asCatalogue = new NextRequest(
      `http://localhost/api/v1/admin/delivery-templates?productId=${productId}`,
      { headers: { authorization: `Bearer ${catalogueToken}` } },
    );
    const allowed = await GET_LIST(asCatalogue);
    expect(allowed.status, await allowed.text()).toBe(200);

    const asOrderManager = new NextRequest(
      `http://localhost/api/v1/admin/delivery-templates?productId=${productId}`,
      { headers: { authorization: `Bearer ${orderManagerToken}` } },
    );
    const denied = await GET_LIST(asOrderManager);
    expect(denied.status).toBe(403);
  });

  it('creates version 1 with a server-derived scope and refuses a duplicate name', async () => {
    const name = `scope-${suffix}`;
    const first = await createTemplate(
      request('/api/v1/admin/delivery-templates', 'POST', {
        productId,
        variantId: variantA,
        name,
        content: content(),
      }),
    );
    const firstText = await first.text();
    expect(first.status, firstText).toBe(201);
    const body = JSON.parse(firstText) as { template: { id: string; scopeKey: string } };
    expect(body.template.scopeKey).toBe(`variant:${variantA}`);

    const duplicate = await createTemplate(
      request('/api/v1/admin/delivery-templates', 'POST', {
        productId,
        variantId: variantA,
        name,
        content: content(),
      }),
    );
    expect(duplicate.status).toBe(409);
    expect(((await duplicate.json()) as { error: string }).error).toBe('TEMPLATE_NAME_TAKEN');
  });

  it('CAS: two editors on the same base produce one winner and one new version', async () => {
    const template = await createTemplateRow();
    const definition = nextContent(template, { header: `✿シ CAS ${suffix}` });

    const [a, b] = await Promise.all([
      createVersion(
        request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
          expectedVersion: 1,
          content: definition,
        }),
        { params: Promise.resolve({ id: template.id }) },
      ),
      createVersion(
        request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
          expectedVersion: 1,
          content: definition,
        }),
        { params: Promise.resolve({ id: template.id }) },
      ),
    ]);

    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses, `${await a.text()} | ${await b.text()}`).toEqual([201, 409]);

    const versions = await prisma.deliveryTemplateVersion.findMany({
      where: { templateId: template.id },
      select: { version: true },
      orderBy: { version: 'asc' },
    });
    expect(versions.map((v) => v.version)).toEqual([1, 2]);

    const row = await prisma.deliveryTemplate.findUnique({
      where: { id: template.id },
      select: { currentVersion: true },
    });
    expect(row?.currentVersion).toBe(2);
  });

  // ── AC-01: assignment + version are one decision ─────────────────────────

  it('moves the package and writes the version in one transaction', async () => {
    const template = await createTemplateRow();
    const res = await createVersion(
      request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
        expectedVersion: 1,
        content: nextContent(template, { header: `✿シ moved ${suffix}` }),
        assignment: { name: `moved-${suffix}`, variantId: variantB },
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    const text = await res.text();
    expect(res.status, text).toBe(201);

    const row = await prisma.deliveryTemplate.findUnique({
      where: { id: template.id },
      select: { name: true, variantId: true, scopeKey: true, currentVersion: true },
    });
    expect(row).toEqual({
      name: `moved-${suffix}`,
      variantId: variantB,
      scopeKey: `variant:${variantB}`,
      currentVersion: 2,
    });
    const versions = await prisma.deliveryTemplateVersion.findMany({
      where: { templateId: template.id },
      select: { version: true, header: true },
      orderBy: { version: 'asc' },
    });
    expect(versions.map((v) => v.version)).toEqual([1, 2]);
    expect(versions[1]!.header).toBe(`✿シ moved ${suffix}`);
  });

  it('leaves the assignment untouched when the new version is refused', async () => {
    const template = await createTemplateRow();
    await createTemplateRow({ variantId: variantB, name: `taken-${suffix}` });
    const before = await prisma.deliveryTemplate.findUnique({
      where: { id: template.id },
      select: { name: true, variantId: true, scopeKey: true, currentVersion: true },
    });

    // 1) name collision in the destination scope
    const collision = await createVersion(
      request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
        expectedVersion: 1,
        content: nextContent(template, { header: `✿シ collide ${suffix}` }),
        assignment: { name: `taken-${suffix}`, variantId: variantB },
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(collision.status).toBe(409);
    expect(((await collision.json()) as { error: string }).error).toBe('TEMPLATE_NAME_TAKEN');

    // 2) definition rejected by validation
    const invalid = await createVersion(
      request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
        expectedVersion: 1,
        content: nextContent(template, { header: 'pass : real-secret-1' }),
        assignment: { name: `renamed-${suffix}`, variantId: variantB },
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(invalid.status).toBe(400);

    // 3) archived templates refuse a combined write too
    await patchTemplate(
      request(`/api/v1/admin/delivery-templates/${template.id}`, 'PATCH', { isArchived: true }),
      { params: Promise.resolve({ id: template.id }) },
    );
    const archived = await createVersion(
      request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
        expectedVersion: 1,
        content: nextContent(template, { header: `✿シ archived ${suffix}` }),
        assignment: { name: `archived-move-${suffix}`, variantId: variantB },
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(archived.status).toBe(409);

    const after = await prisma.deliveryTemplate.findUnique({
      where: { id: template.id },
      select: { name: true, variantId: true, scopeKey: true, currentVersion: true },
    });
    expect(after).toEqual(before);
    expect(await prisma.deliveryTemplateVersion.count({ where: { templateId: template.id } })).toBe(
      1,
    );
  });

  it('CAS + assignment: one winner, one version, and the winner owns the scope', async () => {
    const template = await createTemplateRow();
    const [a, b] = await Promise.all([
      createVersion(
        request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
          expectedVersion: 1,
          content: nextContent(template, { header: `✿シ race A ${suffix}` }),
          assignment: { name: `race-a-${suffix}`, variantId: variantB },
        }),
        { params: Promise.resolve({ id: template.id }) },
      ),
      createVersion(
        request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
          expectedVersion: 1,
          content: nextContent(template, { header: `✿シ race B ${suffix}` }),
          assignment: { name: `race-b-${suffix}`, variantId: null },
        }),
        { params: Promise.resolve({ id: template.id }) },
      ),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([201, 409]);

    const row = await prisma.deliveryTemplate.findUnique({
      where: { id: template.id },
      select: { name: true, variantId: true, scopeKey: true, currentVersion: true },
    });
    const versions = await prisma.deliveryTemplateVersion.findMany({
      where: { templateId: template.id },
      select: { version: true },
    });
    expect(versions.map((v) => v.version)).toEqual([1, 2]);
    expect(row?.currentVersion).toBe(2);
    // Whatever won, the stored assignment belongs to that same winner.
    const winnerIsA = row?.name === `race-a-${suffix}`;
    expect(winnerIsA || row?.name === `race-b-${suffix}`).toBe(true);
    expect(row?.variantId).toBe(winnerIsA ? variantB : null);
    expect(row?.scopeKey).toBe(winnerIsA ? `variant:${variantB}` : `product:${productId}`);
  });

  it('archiving before apply writes nothing', async () => {
    const template = await createTemplateRow();

    const archived = await patchTemplate(
      request(`/api/v1/admin/delivery-templates/${template.id}`, 'PATCH', { isArchived: true }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(archived.status).toBe(200);

    const codesBefore = await prisma.giftCode.count({ where: { variantId: variantA } });
    const batchesBefore = await prisma.codeUploadBatch.count({ where: { variantId: variantA } });

    const res = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: {
          [template.mail]: `arch-${suffix}@example.test`,
          [template.pass]: 'pass-1',
        },
        apply: true,
      }),
    );
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe('TEMPLATE_ARCHIVED');

    expect(await prisma.giftCode.count({ where: { variantId: variantA } })).toBe(codesBefore);
    expect(await prisma.codeUploadBatch.count({ where: { variantId: variantA } })).toBe(batchesBefore);
  });

  it('reports a stale pinned version without substituting it', async () => {
    const template = await createTemplateRow();
    const advanced = await createVersion(
      request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
        expectedVersion: 1,
        content: nextContent(template, { header: `✿シ newer ${suffix}` }),
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(advanced.status, await advanced.text()).toBe(201);

    const preview = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: { [template.mail]: `stale-${suffix}@example.test`, [template.pass]: 'p' },
        apply: false,
      }),
    );
    const text = await preview.text();
    expect(preview.status, text).toBe(200);
    const body = JSON.parse(text) as { templateStale: boolean; latestVersion: number };
    expect(body.templateStale).toBe(true);
    expect(body.latestVersion).toBe(2);
    // The previewed bytes are v1, not v2 — the operator approved those.
    expect(text).not.toContain(`newer ${suffix}`);
  });

  it('a template add stores provenance and renders the pinned bytes', async () => {
    const template = await createTemplateRow();
    const definition = template.content;

    const values = {
      [template.mail]: `prov-${suffix}@example.test`,
      [template.pass]: 'Example-Pass-01',
    };
    const res = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: values,
        apply: true,
      }),
    );
    const resText = await res.text();
    expect(res.status, resText).toBe(200);
    const body = JSON.parse(resText) as { added: number; batchId: string; templateStale: boolean };
    expect(body.added).toBe(1);
    expect(body.templateStale).toBe(false);

    const versionRow = await prisma.deliveryTemplateVersion.findUnique({
      where: { templateId_version: { templateId: template.id, version: 1 } },
      select: { id: true, contentHash: true, instructions: true },
    });
    const expectedHash = await contentHash({
      deliveryMethod: definition.deliveryMethod,
      destinationKey: definition.destinationKey,
      header: definition.header,
      fields: definition.fields,
      instructions: definition.instructions,
    });
    expect(versionRow?.contentHash).toBe(expectedHash);

    const batch = await prisma.codeUploadBatch.findUnique({
      where: { id: body.batchId },
      select: { deliveryTemplateVersionId: true },
    });
    expect(batch?.deliveryTemplateVersionId).toBe(versionRow?.id);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'inventory.restock', recordId: variantA },
      orderBy: { createdAt: 'desc' },
      select: { metadata: true },
    });
    const metadata = (audit?.metadata ?? {}) as Record<string, unknown>;
    expect(metadata['deliveryTemplateId']).toBe(template.id);
    expect(metadata['templateVersion']).toBe(1);
    // Never the definition text, never a value.
    expect(JSON.stringify(metadata)).not.toContain('เข้าได้ 1 อุปกรณ์');
    expect(JSON.stringify(metadata)).not.toContain('Example-Pass-01');
  });

  it('apply after a move succeeds with the pinned version and reports rebound', async () => {
    const template = await createTemplateRow({ variantId: variantA });
    const passKey = template.pass;
    const values = {
      [template.mail]: `moved-${suffix}@example.test`,
      [passKey]: 'pass-2',
    };

    // Preview in the original scope succeeds.
    const preview = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: values,
        apply: false,
      }),
    );
    expect(preview.status, await preview.text()).toBe(200);

    // Administrative move to the other package (versions do not change).
    const moved = await patchTemplate(
      request(`/api/v1/admin/delivery-templates/${template.id}`, 'PATCH', {
        variantId: variantB,
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(moved.status, await moved.text()).toBe(200);

    // R-1 amendment: apply STOPS and asks. Nothing is written on the first try.
    const codesBefore = await prisma.giftCode.count({ where: { variantId: variantA } });
    const refused = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: values,
        apply: true,
      }),
    );
    const refusedText = await refused.text();
    expect(refused.status, refusedText).toBe(409);
    const refusal = JSON.parse(refusedText) as {
      error: string;
      movedToVariantId: string;
      template: { name: string; version: number };
    };
    expect(refusal.error).toBe('TEMPLATE_REBOUND_CONFIRM');
    expect(refusal.movedToVariantId).toBe(variantB);
    expect(refusal.template.version).toBe(1);
    expect(await prisma.giftCode.count({ where: { variantId: variantA } })).toBe(codesBefore);

    // The operator still holds the previewed bytes: confirm, and they are stored.
    const applied = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: values,
        apply: true,
        confirmRebound: true,
      }),
    );
    const appliedText = await applied.text();
    expect(applied.status, appliedText).toBe(200);
    const body = JSON.parse(appliedText) as { added: number; templateRebound: boolean };
    expect(body.added).toBe(1);
    expect(body.templateRebound).toBe(true);
    expect(await prisma.giftCode.count({ where: { variantId: variantA } })).toBe(codesBefore + 1);

    // A NEW draft for the old scope is refused at preview (scope is a
    // selection-time concern).
    const staleDraft = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: { [template.mail]: `other-${suffix}@example.test`, [passKey]: 'x' },
        apply: false,
      }),
    );
    expect(staleDraft.status).toBe(409);
    expect(((await staleDraft.json()) as { error: string }).error).toBe('TEMPLATE_SCOPE_MISMATCH');
  });

  it('a product-wide default applies to any package: no mismatch, no confirmation', async () => {
    const scoped = await createTemplateRow({ variantId: variantA });
    const fallback = await createTemplateRow({ variantId: null });

    // The package's own template ranks first; the product default follows.
    const list = await GET_LIST(
      new NextRequest(
        `http://localhost/api/v1/admin/delivery-templates?productId=${productId}&variantId=${variantA}`,
        { headers: { authorization: `Bearer ${token}` } },
      ),
    );
    const listText = await list.text();
    expect(list.status, listText).toBe(200);
    const rows = (JSON.parse(listText) as { templates: { id: string; variantId: string | null }[] })
      .templates;
    const scopedAt = rows.findIndex((row) => row.id === scoped.id);
    const defaultAt = rows.findIndex((row) => row.id === fallback.id);
    expect(scopedAt).toBeGreaterThanOrEqual(0);
    expect(defaultAt).toBeGreaterThan(scopedAt);

    // A product default is valid for variantA, so preview is allowed…
    const values = { [fallback.mail]: `default-${suffix}@example.test`, [fallback.pass]: 'p' };
    const preview = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: fallback.id,
        templateVersion: 1,
        templateValues: values,
        apply: false,
      }),
    );
    expect(preview.status, await preview.text()).toBe(200);

    // …and apply needs no rebound confirmation (it never moved anywhere).
    const applied = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantA,
        mode: 'template',
        templateId: fallback.id,
        templateVersion: 1,
        templateValues: values,
        apply: true,
      }),
    );
    const appliedText = await applied.text();
    expect(applied.status, appliedText).toBe(200);
    expect((JSON.parse(appliedText) as { templateRebound?: boolean }).templateRebound).not.toBe(
      true,
    );
  });

  it('keeps every account separate: one template, two records, two payloads, no stored values', async () => {
    const template = await createTemplateRow();
    const first = { [template.mail]: `one-${suffix}@example.test`, [template.pass]: 'pass-one' };
    const second = { [template.mail]: `two-${suffix}@example.test`, [template.pass]: 'pass-two' };

    for (const values of [first, second]) {
      const res = await addRecord(
        request('/api/v1/admin/stock/record', 'POST', {
          productId,
          variantId: variantA,
          mode: 'template',
          templateId: template.id,
          templateVersion: 1,
          templateValues: values,
          apply: true,
        }),
      );
      expect(res.status, await res.text()).toBe(200);
    }

    const codes = await prisma.giftCode.findMany({
      where: { variantId: variantA, uploadBatchId: { not: null } },
      select: { codeEncrypted: true },
      orderBy: { createdAt: 'desc' },
      take: 2,
    });
    expect(codes.length).toBe(2);
    expect(codes[0]!.codeEncrypted.equals(codes[1]!.codeEncrypted)).toBe(false);

    // The template itself stores the FORMAT only — never a supplied value.
    const versions = await prisma.deliveryTemplateVersion.findMany({
      where: { templateId: template.id },
      select: { header: true, fields: true, instructions: true },
    });
    const stored = JSON.stringify(versions);
    expect(stored).not.toContain('pass-one');
    expect(stored).not.toContain('one-' + suffix);
    expect(stored).not.toContain('two-' + suffix);
  });

  it('leaves historical encrypted payloads byte-identical', async () => {
    const legacy = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantB,
        mode: 'raw',
        raw: `legacy-payload-${suffix}\n  kept-exactly`,
        apply: true,
      }),
    );
    expect(legacy.status, await legacy.text()).toBe(200);

    const select = { id: true, codeEncrypted: true, nonce: true, codeHash: true } as const;
    const before = await prisma.giftCode.findMany({
      where: { variantId: variantB },
      select,
      orderBy: { createdAt: 'asc' },
    });

    const template = await createTemplateRow({ variantId: variantB });
    const added = await addRecord(
      request('/api/v1/admin/stock/record', 'POST', {
        productId,
        variantId: variantB,
        mode: 'template',
        templateId: template.id,
        templateVersion: 1,
        templateValues: {
          [template.mail]: `later-${suffix}@example.test`,
          [template.pass]: 'later-pass',
        },
        apply: true,
      }),
    );
    expect(added.status, await added.text()).toBe(200);

    const after = await prisma.giftCode.findMany({
      where: { variantId: variantB },
      select,
      orderBy: { createdAt: 'asc' },
    });
    expect(after.length).toBe(before.length + 1);
    for (const row of before) {
      const same = after.find((candidate) => candidate.id === row.id);
      expect(same?.codeEncrypted).toEqual(row.codeEncrypted);
      expect(same?.nonce).toEqual(row.nonce);
      expect(same?.codeHash).toEqual(row.codeHash);
    }
  });

  it('flag off is a non-destructive rollback: raw still writes, rows survive', async () => {
    const template = await createTemplateRow();
    const codesBefore = await prisma.giftCode.count({ where: { variantId: variantB } });
    const batchesBefore = await prisma.codeUploadBatch.count({ where: { variantId: variantB } });
    const templatesBefore = await prisma.deliveryTemplate.count({ where: { productId } });

    process.env['NK_DELIVERY_TEMPLATES'] = '0';
    try {
      const list = await GET_LIST(
        new NextRequest(
          `http://localhost/api/v1/admin/delivery-templates?productId=${productId}`,
          { headers: { authorization: `Bearer ${token}` } },
        ),
      );
      expect(list.status).toBe(404);

      const refused = await addRecord(
        request('/api/v1/admin/stock/record', 'POST', {
          productId,
          variantId: variantB,
          mode: 'template',
          templateId: template.id,
          templateVersion: 1,
          templateValues: { [template.mail]: 'off@example.test', [template.pass]: 'p' },
          apply: true,
        }),
      );
      expect(refused.status).toBe(400);

      const raw = await addRecord(
        request('/api/v1/admin/stock/record', 'POST', {
          productId,
          variantId: variantB,
          mode: 'raw',
          raw: `flag-off-${suffix}`,
          apply: true,
        }),
      );
      expect(raw.status, await raw.text()).toBe(200);
    } finally {
      process.env['NK_DELIVERY_TEMPLATES'] = '1';
    }

    expect(await prisma.giftCode.count({ where: { variantId: variantB } })).toBe(codesBefore + 1);
    expect(await prisma.codeUploadBatch.count({ where: { variantId: variantB } })).toBe(
      batchesBefore + 1,
    );
    expect(await prisma.deliveryTemplate.count({ where: { productId } })).toBe(templatesBefore);
    // And the feature comes straight back without a migration.
    const back = await GET_LIST(
      new NextRequest(`http://localhost/api/v1/admin/delivery-templates?productId=${productId}`, {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    expect(back.status).toBe(200);
  });

  it('authorizes writes by permission across roles and refuses anonymous callers', async () => {
    const asCatalogue = await createTemplate(
      new NextRequest('http://localhost/api/v1/admin/delivery-templates', {
        method: 'POST',
        headers: { authorization: `Bearer ${catalogueToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          productId,
          variantId: variantB,
          name: `catalogue-${suffix}`,
          content: content(),
        }),
      }),
    );
    expect(asCatalogue.status, await asCatalogue.text()).toBe(201);

    const asOrderManager = await createTemplate(
      new NextRequest('http://localhost/api/v1/admin/delivery-templates', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${orderManagerToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          productId,
          variantId: variantB,
          name: `orders-${suffix}`,
          content: content(),
        }),
      }),
    );
    expect(asOrderManager.status).toBe(403);

    const anonymous = await createTemplate(
      new NextRequest('http://localhost/api/v1/admin/delivery-templates', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productId, name: 'anon', content: content() }),
      }),
    );
    expect(anonymous.status).toBe(401);
  });

  it('copy is all-or-nothing and clones every version', async () => {
    const template = await createTemplateRow({ variantId: variantA });
    const versioned = await createVersion(
      request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
        expectedVersion: 1,
        content: nextContent(template, { header: `✿シ copy ${suffix}` }),
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(versioned.status).toBe(201);

    const before = await prisma.deliveryTemplate.count({ where: { productId } });

    // One foreign target fails the whole request, before any insert.
    const foreign = await copyTemplate(
      request(`/api/v1/admin/delivery-templates/${template.id}/copy`, 'POST', {
        productId,
        variantIds: [variantB, otherVariantId],
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(foreign.status).toBe(409);
    expect(await prisma.deliveryTemplate.count({ where: { productId } })).toBe(before);

    const copied = await copyTemplate(
      request(`/api/v1/admin/delivery-templates/${template.id}/copy`, 'POST', {
        productId,
        variantIds: [variantB],
        nameSuffix: ' (คัดลอก)',
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    const copiedText = await copied.text();
    expect(copied.status, copiedText).toBe(201);
    const body = JSON.parse(copiedText) as { copied: number; templates: { templateId: string }[] };
    expect(body.copied).toBe(1);

    const copyId = body.templates[0]!.templateId;
    const copyVersions = await prisma.deliveryTemplateVersion.findMany({
      where: { templateId: copyId },
      select: { version: true },
      orderBy: { version: 'asc' },
    });
    expect(copyVersions.map((v) => v.version)).toEqual([1, 2]);

    // Independence: editing the source adds no version to the copy.
    await createVersion(
      request(`/api/v1/admin/delivery-templates/${template.id}/versions`, 'POST', {
        expectedVersion: 2,
        content: nextContent(template, { header: `✿シ source-only ${suffix}` }),
      }),
      { params: Promise.resolve({ id: template.id }) },
    );
    expect(
      await prisma.deliveryTemplateVersion.count({ where: { templateId: copyId } }),
    ).toBe(2);
  });
});
