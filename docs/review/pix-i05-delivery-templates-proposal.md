# PIX-I05 — Persistent Delivery Templates: Technical Proposal

**Status:** proposal only — no code, migration, database write, push or deployment.
**Baseline:** `5d2675d` on `redesign/nong-kati-2.0` (PIX-I01–I04 accepted).
**Decision target:** D5 (template permission model), plus the storage, versioning,
deletion and compatibility choices that determine whether this is a small
additive feature or a second delivery pipeline.

---

## 1. Executive summary

Persistent templates are worth building only if they stay a **prefill and
server-side composer** for the existing inventory write path. They must not
become a second delivery format, a second renderer, or a required step.

The recommended architecture is deliberately small:

1. **Two tables**, not three and not a `SiteSetting` key:
   `DeliveryTemplate` (identity, product/variant binding, lifecycle) and
   `DeliveryTemplateVersion` (immutable content: method, header, instructions,
   ordered field definitions).
2. **Every edit creates a new immutable version.** The template row carries a
   `currentVersion` integer used as an optimistic concurrency token. There are
   no drafts and no publish step in v1.
3. **Fields are versioned JSON, not a third table.** A field has an opaque,
   server-generated stable key (`fld_…`), an editable label, a fixed type and a
   position in the version's ordered array. Nothing queries a field
   independently, so normalising it would add joins and cascades without a
   consumer.
4. **The server renders the record from a pinned template version at save
   time**, using the existing `composeStructuredRecord()` and
   `addCodesToVariant()`. The browser never composes the text that is stored.
5. **No placeholder interpolation.** The template's header, `label : value`
   lines and instructions are exactly the shapes the PIX-I03 composer already
   produces. This keeps the template path byte-identical to the raw path.
6. **Templates are product-scoped, with an optional variant override.** Global
   templates are explicitly deferred: they add nullable-scope and uniqueness
   complexity for a need the built-in per-method field lists already cover.
7. **Archive is the delete.** Versions and audit history survive; inventory,
   orders and delivered codes are never touched. Hard delete is not exposed in
   the admin surface.
8. **D5 is resolved with `templates:read` and `templates:write`**, granted only
   to `super_admin` and `catalogue_manager`. No `templates:publish`, because
   there is no draft/publish state. Reusing `products:write` is rejected.
9. **No backfill.** Existing `GiftCode` ciphertext, `CodeUploadBatch` rows,
   `StockMove` rows and `OrderItem` snapshots are unchanged. One nullable
   provenance column on the batch is the only change to an existing table.

This is additive: raw entry and bulk paste remain first-class and completely
template-independent. A deployment with templates disabled behaves exactly as
`5d2675d` does.

---

## 2. What the current implementation already guarantees

These are the constraints the design must preserve, not re-invent.

| Mechanism | Current behaviour | Consequence for PIX-I05 |
| --- | --- | --- |
| `GiftCode.codeEncrypted` / `nonce` / `keyVersion` (`src/lib/crypto/giftCode.ts`) | One opaque ciphertext per stored account; AES-256-GCM with a key ring. | A template must never enter the ciphertext contract. The stored record stays self-contained. |
| `addCodesToVariant()` (`src/lib/inventoryWrite.ts`) | The only writer of `GiftCode` + stock + `CodeUploadBatch` + `StockMove` + audit. | Templates call this unchanged; no second writer. |
| `composeStructuredRecord()` (`src/lib/deliveryRecord.ts`) | Deterministic `header`, then `label : value`, then instructions, joined by `\n`. | This is the only renderer. Templates describe its input; they do not add syntax. |
| `validateDeliveryRecord()` (`src/lib/deliveryRecord.ts`) | Caps, destination syntax, package-prefix conflict; shared by preview and apply. | Template rendering must pass through the same validator; preview and apply keep one verdict. |
| `POST /api/v1/admin/stock/record` | Explicit product + variant, raw or structured, masked server-side preview, idempotent apply. | The template path extends this route; it does not add a parallel write endpoint. |
| `POST /api/v1/admin/stock/bulk` | Paste, parse, round-robin or pin, masked preview, transactional apply. | Bulk is left untouched. Bulk never requires or accepts a template. |
| `maskCode()` | Multi-line records return only line count + character count. | Template previews inherit this; no plaintext template value is echoed. |
| `purgeProductInTx` / `purgeVariantsInTx` (`src/lib/catalogPurge.ts`) | Detach history, destroy never-sold codes, guard live sales. | Template FKs must not make these purges fail. |
| `ROLE_PERMISSIONS` / `ROUTE_PERMISSIONS` (`src/types/auth.ts`) | Permissions are embedded in the JWT and checked per route. | New permissions need explicit role grants and authz-matrix entries. |

The important inherited property: **a stored account already carries everything
needed to deliver it.** No historical delivery reads a template. That is why
this proposal can be additive and why template edits cannot retroactively change
inventory or orders.

---

## 3. Storage decision

### 3.1 Options considered

| Option | Strengths | Why it loses |
| --- | --- | --- |
| **A. One `SiteSetting` key** (e.g. `delivery-templates` holding a JSON array) | No migration; reuses the settings route and audit helper. | Whole-document writes cause lost updates; no FK to product/variant; no per-template permission; no uniqueness; no row-level archive; version history turns into an unbounded nested array; every read parses the entire set. It is a storefront-chrome store, not an entity store. |
| **B. Three tables** (`Template`, `Version`, `Field`) | Maximum normalisation; fields queryable. | No consumer queries fields independently. Every read joins three tables; every version save becomes a multi-row insert/cascade; field identity is already stable inside JSON. More schema and more ways to drift for no operational gain. |
| **C. Two tables** (`Template`, `Version` with `fields Json`) — **recommended** | Row-level identity, FK binding, archive, version immutability, CAS concurrency, one join for read. | Fields are not independently queryable — acceptable, because nothing needs that. |

`SiteSetting` is explicitly rejected as the primary store. It may remain the
home of unrelated storefront settings; no template data is split across it.
Splitting would create two sources of truth and two concurrency models.

### 3.2 Recommended schema

The migration adds the two tables below and one nullable provenance column.
Names follow the existing `cuid()` / `VarChar(191)` / `LongText` conventions.

```prisma
model DeliveryTemplate {
  id             String    @id @default(cuid()) @db.VarChar(191)
  name           String    @db.VarChar(120)
  productId      String    @db.VarChar(191)
  variantId      String?   @db.VarChar(191)
  // "product:<productId>" or "variant:<variantId>" — derived server-side.
  // MySQL unique indexes treat NULLs as distinct, so uniqueness cannot be
  // expressed on (productId, variantId, name) alone.
  scopeKey       String    @db.VarChar(191)
  currentVersion Int       @default(1)
  isArchived     Boolean   @default(false)
  archivedAt     DateTime?
  archivedById   String?   @db.LongText
  createdById    String    @db.LongText
  updatedById    String    @db.LongText
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  product  Product                 @relation(fields: [productId], references: [id], onDelete: Cascade)
  variant  ProductVariant?         @relation(fields: [variantId], references: [id], onDelete: Cascade)
  versions DeliveryTemplateVersion[]

  @@unique([scopeKey, name])
  @@index([productId, isArchived])
  @@index([variantId, isArchived])
}

model DeliveryTemplateVersion {
  id               String   @id @default(cuid()) @db.VarChar(191)
  templateId       String   @db.VarChar(191)
  version          Int
  deliveryMethod   String   @db.VarChar(32) // email | username | url | code | text
  destinationKey   String?  @db.VarChar(64) // stable field key validated as the destination
  header           String?  @db.LongText
  instructions     String?  @db.LongText
  // Ordered array of { key, label, type, required, placeholder? }.
  fields           Json
  contentHash      String   @db.VarChar(64) // SHA-256 of canonical JSON, for audit/diff
  createdById      String   @db.LongText
  createdAt        DateTime @default(now())

  template DeliveryTemplate   @relation(fields: [templateId], references: [id], onDelete: Cascade)
  batches  CodeUploadBatch[]

  @@unique([templateId, version])
  @@index([templateId, version(sort: Desc)])
}
```

And one additive change to an existing model:

```prisma
model CodeUploadBatch {
  // … existing fields unchanged …
  deliveryTemplateVersionId String? @db.VarChar(191)
  deliveryTemplateVersion   DeliveryTemplateVersion? @relation(fields: [deliveryTemplateVersionId], references: [id], onDelete: SetNull)

  @@index([deliveryTemplateVersionId])
}
```

Why the batch and not `GiftCode`: provenance belongs to the act of adding
stock, which already has a batch row. Putting a nullable template reference on
every code would widen the hot inventory table and invite a reader to think
delivery depends on it. `ON DELETE SET NULL` means even a future hard delete
cannot touch codes. The audit log also records template id/version; the batch
column is the queryable convenience, not the source of truth.

### 3.3 Field schema JSON

```json
[
  { "key": "fld_a1b2c3d4e5f6", "label": "อีเมล", "type": "email", "required": true },
  { "key": "fld_g7h8i9j0k1l2", "label": "รหัสผ่าน", "type": "password", "required": true }
]
```

Allowed `type` values: `text`, `email`, `url`, `code`, `password`, `multiline`.
`password` and `code` render as sensitive inputs and are never persisted by the
template. There is **no** `value`, `defaultValue`, `example` or `sample` member;
the validator rejects those keys if a caller sends them.

The array order is the render order. No separate `position` integer is stored,
so order and array cannot disagree.

---

## 4. Product and variant relationships

### 4.1 Binding rules

* `productId` is required. `variantId` is optional.
* A **variant template** applies to one package: `variantId` must belong to
  `productId`. The server re-checks this on create, reassign and render; a
  client-supplied pair is never trusted.
* A **product template** (`variantId = null`) is the fallback for every package
  of that product.
* The inventory picker lists variant templates first, then product templates.
  If exactly one candidate exists it is preselected; if several exist the
  operator chooses. There is **no hidden default** and no automatic application.
* A template never requires a product to have variants. It is available even
  when the product is temporarily without active packages; the save route's
  existing `NO_VARIANTS` guard still applies at write time.

### 4.2 Global templates are deferred

A global template would need a nullable product, a synthetic scope key, and a
precedence rule across three levels. The current composer already supplies
per-method default labels (`DELIVERY_METHODS`), which covers the generic
email/password and code cases. If a real cross-product need appears, add a
`scope = global` row later; it is additive and does not change the two-table
shape.

### 4.3 Catalog lifecycle

* Deleting a variant cascades its variant templates. Product templates remain.
* Deleting a product cascades its templates. This is intentional: a template is
  meaningful only in the context of its product, and the purge is already an
  audited, guarded, exceptional action. Reassignment is the escape hatch when a
  template should survive a move.
* Duplicating a product does **not** copy templates. Copies are independent
  products; silently cloning delivery formats is how a stale format reaches a
  new product. The duplicate flow can offer "copy templates" later as an
  explicit checkbox, outside this scope.

---

## 5. Stable custom field identifiers

The field key is the stable identity; the label is presentation.

* **Generation:** the server generates `fld_` + 12 lowercase base-36 characters
  (`crypto.randomBytes`) when a field first appears. Clients never invent keys.
* **Stability:** once a key is in a version, it keeps its meaning for the life
  of the template. A label can change freely; the key cannot be renamed.
* **Type is immutable per key.** Changing `email` to `password` is a different
  field: remove the old key and add a new one. The API rejects a type change with
  `FIELD_TYPE_IMMUTABLE`.
* **Removal and re-addition:** removing a key is allowed. Re-adding the same key
  is allowed only with the original type; the server checks the template's
  version history, not just the current version. Unknown keys are rejected with
  `UNKNOWN_FIELD_KEY`.
* **Uniqueness:** keys are unique within a version (unique index in validation,
  not in the database, because they live in JSON).
* **Destination:** `destinationKey` names the field whose value must satisfy the
  delivery method's syntax. This removes the current composer's "first
  non-empty field" assumption and lets an operator put "ชื่อผู้ใช้" before
  "อีเมล" without breaking validation. For `deliveryMethod = text`,
  `destinationKey` is null; for every other method it is required and must
  reference an existing field.

Why opaque keys instead of slugs derived from Thai labels: labels are edited,
translated and may contain spaces or emoji. A slug would either change with the
label (breaking value mapping) or need a second identity mechanism. An opaque
key has exactly one job and cannot drift.

---

## 6. Permissions — resolving D5

### 6.1 Decision

Add two permissions:

* `templates:read` — list templates and read any version's schema.
* `templates:write` — create, edit (new version), reassign, archive, unarchive.

Do **not** add `templates:publish` in v1. Publishing only has meaning when
drafts exist; v1 has no drafts. Adding the permission now would create a grant
that guards nothing and a role matrix entry someone must maintain.

Do **not** reuse `products:write`. Product editing and delivery-format editing
are different acts with different blast radii: a future role may be trusted to
fix a price but not to rewrite the record format every new account follows.
`products:write` is also broader than the inventory surface (`products:delete`,
publishing, categories), so it would over-grant by construction. The existing
PIX-I03 lesson was the reverse of this: two permissions for one act
(`products:write` and `inventory:upload`) was a defect; here the acts are
genuinely different.

### 6.2 Role grants

| Role | `templates:read` | `templates:write` | Rationale |
| --- | --- | --- | --- |
| `super_admin` | yes | yes | Already holds `ALL_PERMISSIONS`. |
| `catalogue_manager` | yes | yes | Owns products and is the role that adds inventory (`inventory:upload`). |
| `order_manager` | no | no | Fulfils and reveals orders; does not add stock. |
| `support_agent` | no | no | Reads orders/tickets; no catalog write surface. |
| `finance_viewer` | no | no | Read-only finance. |
| `marketing_manager` | no | no | Products read-only; no inventory write. |

Invariant to enforce in the authz matrix: **every role holding
`inventory:upload` also holds `templates:read`.** Otherwise a catalogue operator
could add stock but not see the template list the UI offers. Today only
`super_admin` and `catalogue_manager` hold `inventory:upload`, so the invariant
holds from day one and must be asserted by a test, not left as a comment.

### 6.3 Route map

| Route | Permission |
| --- | --- |
| `GET /api/v1/admin/delivery-templates` | `templates:read` |
| `GET /api/v1/admin/delivery-templates/:id` | `templates:read` |
| `GET /api/v1/admin/delivery-templates/:id/versions` | `templates:read` |
| `POST /api/v1/admin/delivery-templates` | `templates:write` |
| `POST /api/v1/admin/delivery-templates/:id/versions` | `templates:write` |
| `PATCH /api/v1/admin/delivery-templates/:id` | `templates:write` |
| `POST /api/v1/admin/stock/record` (template body) | `inventory:upload` (unchanged) |

The stock route does not require `templates:read`: it loads the pinned version
server-side under the permission that already authorises the write. A role with
`inventory:upload` but no `templates:read` could technically submit a template
id it cannot list; that is harmless (it must know the id and version) and the
role invariant above prevents the confusing UI state anyway.

Template content is not secret. There is no `templates:reveal`, no masking and
no encryption: the definitions contain labels and instructions, never values.
The credential boundary remains `inventory:read` / `inventory:reveal`.

---

## 7. Revision handling

### 7.1 Immutable versions

* Creating a template writes version `1`.
* Every content save writes version `n + 1`. Version rows are never updated or
  deleted through the API.
* The mutable template row holds only name, binding, archive state and
  `currentVersion`.
* `contentHash` is SHA-256 over the canonical JSON (`deliveryMethod`,
  `destinationKey`, `header`, `instructions`, ordered fields) and exists for
  audit/diff, not for lookup.

### 7.2 No drafts, no publish

A draft/publish split would add a second state to every read, a publish
permission, and a class of "saved but not live" confusion. The operator already
gets a server-rendered masked preview before saving an account, which is the
real approval step. If an editorial approval workflow is ever required, add
`status: draft | published` and `templates:publish` then; the version rows are
already immutable, so that change stays additive.

### 7.3 Rollback

Rollback creates a **new version** copied from an older one. It never moves a
pointer backwards, so a concurrent operator holding the newer version is not
silently switched. The audit row records `restoredFromVersion`.

### 7.4 Retention

No automatic pruning. Versions are small (a few KB) and low-volume. Deleting old
versions would break the batch provenance and the audit explanation. A future
retention policy, if required, must first null the provenance references.

---

## 8. Validation and safe serialization

### 8.1 One validator, one renderer

All template validation lives in a new pure module
(`src/lib/deliveryTemplate.ts`), not in the route. The route calls it; the
client may call the same pure schema helpers for form-level feedback, but the
server verdict is authoritative. Rendering uses the existing
`composeStructuredRecord()`; there is no second string builder.

### 8.2 Limits

Reuse the PIX-I03 caps wherever they exist; do not invent parallel constants.

| Item | Limit | Source |
| --- | --- | --- |
| Template name | 1–120 chars, trimmed | new |
| Fields per version | 0–20; at least 1 for non-`text` methods | `MAX_RECORD_FIELDS` (20) |
| Field label | 1–60 chars | `MAX_FIELD_LABEL_CHARS` |
| Field value at save | 1–500 chars | `MAX_FIELD_VALUE_CHARS` |
| Header | ≤ 200 chars | new |
| Instructions | ≤ 2 000 chars | new |
| Version JSON payload | ≤ 16 KiB UTF-8 | new |
| Rendered record | ≤ 4 000 chars, ≤ 100 lines, ≤ 8 000 bytes | `checkRecordCaps` + `MAX_SINGLE_RECORD_BYTES` |
| Delivery method | one of the five existing values | `isDeliveryMethod` |

### 8.3 Validation rules

On template write:

* Strict body: unknown top-level keys are rejected (`STRICT_BODY`), as are
  `value`/`defaultValue`/`example`/`sample` members on a field. A client cannot
  smuggle a stored credential into a template through a permissive parser.
* `variantId` must belong to `productId`.
* `scopeKey` is derived from the binding; a client-supplied `scopeKey` is
  ignored or rejected.
* `name` is unique within `scopeKey` (case-sensitive as stored; trim first).
* `deliveryMethod` is one of the five; `destinationKey` follows §5.
* Field keys follow `^fld_[a-z0-9]{12}$`; new fields must omit `key`; existing
  fields must carry a key from the current/historical version with the same
  type.
* Labels must be non-empty after trim; duplicates labels are allowed (two
  "หมายเหตุ" fields are legitimate), duplicate keys are not.
* Control characters are rejected with the same rule as records; `\n` and `\t`
  are allowed in instructions, not in labels or header.
* Credential-material screen on `header`, `instructions`, labels and
  placeholders: reject a line shaped
  `(pass(word)?|รหัสผ่าน|pin|otp|code|redeem|serial|คูปอง)\s*[:=：\-]\s*\S+`
  unless the right-hand side is an explicit placeholder such as `(ระบุ)`,
  `<...>` or `...`. This is a guard against an operator pasting a real account
  into "instructions", not a substitute for the structural rule above. The
  screen blocks the save with Thai copy naming the offending line; it does not
  echo the value.
* No `{{…}}` placeholder syntax is accepted. Templates are literal; accepting
  braces would imply interpolation that does not exist.

On render (preview or apply):

1. Load the exact `(templateId, version)` requested.
2. Reject if archived, unbound, or `variantId` does not match the target
   package (`TEMPLATE_SCOPE_MISMATCH`).
3. Collect values by key. Missing required value → `TEMPLATE_FIELD_REQUIRED`;
   unknown key → `TEMPLATE_UNKNOWN_VALUE_KEY`; extra values are rejected rather
   than silently dropped.
4. Validate the destination value with `isValidDestination()`.
5. Build `StructuredField[]` from the version's labels and the supplied values,
   then call `composeStructuredRecord()`.
6. Pass the result through `validateDeliveryRecord()` (caps, package-prefix
   conflict) exactly as the raw path does.
7. Return the existing masked summary. Never return a value or the rendered
   record.

Preview and apply run the same function. A template that previews successfully
cannot fail to apply for a content reason; only stock/duplicate/archive races
can change the outcome.

### 8.4 Serialization

* `JSON.parse` is never spread into a response or a Prisma write. A
  `parseTemplateFields()` whitelist returns only `{ key, label, type, required,
  placeholder }` and drops/rejects everything else.
* Responses are JSON; the admin UI renders labels as text via React, never via
  `dangerouslySetInnerHTML`. Templates are not HTML and must not become an HTML
  surface.
* Audit rows for template writes store `name`, scope ids, `version`, method,
  field keys/types and `contentHash` — not field values (there are none) and not
  the full instructions text. The instructions may contain operational detail;
  a content hash plus a version pointer is enough to prove what changed without
  copying free text into an append-only log.
* No template content is logged. Error codes are upper-snake; Thai copy is
  rendered from a code map, matching `bulkErrorMessage()`.

---

## 9. Inventory save integration

### 9.1 Request shape

`POST /api/v1/admin/stock/record` gains one optional object; the existing raw
and structured bodies are unchanged.

```json
{
  "productId": "prod_…",
  "variantId": "var_…",
  "mode": "template",
  "template": {
    "id": "tpl_…",
    "version": 3,
    "values": { "fld_a1b2c3d4e5f6": "customer@example.com", "fld_g7h8i9j0k1l2": "…" }
  },
  "apply": false
}
```

* `mode: "raw"` and `mode: "structured"` keep their current semantics.
* `mode: "template"` requires `template.id`, `template.version` and `values`.
  Sending a template with `mode: "raw"` or `"structured"` is
  `MODE_CONFLICT`, so there is one unambiguous path.
* The client sends **values only**, never labels. Labels come from the pinned
  version server-side. This is what makes a template edit unable to change the
  text of an in-flight save that already previewed version 3.

### 9.2 Save flow

1. The UI loads candidate templates (variant first, product second) via
   `GET /delivery-templates?productId=…&variantId=…`.
2. The operator picks one or stays on raw/structured.
3. The UI prefills header, labels and instructions; all value inputs start
   blank. No value is ever loaded from the template.
4. Preview: `apply:false` with the pinned version. The server renders and
   returns the existing masked summary (`lines`, `length`, `masked`).
5. Apply: the same body with `apply:true`. The server re-renders from the same
   pinned version, then calls `addCodesToVariant()` with the final record.
6. `CodeUploadBatch.deliveryTemplateVersionId` and the audit metadata record the
   template/version. The response shape is unchanged, plus optional
   `templateVersion` and `templateStale: true` when the pinned version is no
   longer current.

If the template was archived between preview and apply, the apply fails with
`TEMPLATE_ARCHIVED` (409). If it was edited, the pinned version still renders;
the record matches what the operator previewed, and the response tells the UI to
refresh the template list. This is the correct trade-off: never silently change
the bytes after a preview, never make a concurrent edit erase an operator's work.

### 9.3 Raw and bulk workflows

* **Raw** remains the default tab and the fallback for any template problem. A
  template is never required to save an account.
* **Bulk** is untouched: `POST /stock/bulk` accepts no template parameter and
  continues to parse and encrypt pasted records exactly as today. A bulk paste
  is not a place for per-account template values; forcing templates there would
  either apply one format to many accounts (wrong) or require a mapping language
  (scope creep).
* **Bulk void**, `ImportDialog`, `VariantCodesDialog` and the product editor are
  unaffected.

### 9.4 Why server-side rendering matters

If the browser composed the final text and the server only encrypted it, a
template would be a client-side convention: any caller could send arbitrary
labels or a mismatched version, and the stored record would no longer be
reproducible from `(template, version, values)`. Server-side composition also
keeps the existing security property that plaintext is handled only where it is
already handled today — in the request body and inside the transaction — and is
never placed in a client-readable template row.

---

## 10. Concurrency

### 10.1 Template edits

The template row uses `currentVersion` as a compare-and-swap token.

```
POST /delivery-templates/:id/versions
body: { expectedVersion: 3, …content… }

BEGIN
  create DeliveryTemplateVersion(templateId, version = 4, …)
  UPDATE DeliveryTemplate
     SET currentVersion = 4, updatedAt = now()
   WHERE id = :id AND currentVersion = 3
  -- affected rows = 0 → throw TEMPLATE_CONFLICT (rolls back the version insert)
COMMIT
```

The unique `(templateId, version)` constraint is the second line of defence: two
transactions that both read 3 and both try to insert 4 cannot both commit.

The loser receives `409 TEMPLATE_CONFLICT` with the current version number; the
UI reloads and shows a field-level diff. No partial version is written, no
silent last-write-wins.

### 10.2 Template edit during inventory save

| Race | Behaviour |
| --- | --- |
| Edit commits after an operator previewed version 3 | Apply still renders version 3. The stored text matches the preview. Response sets `templateStale: true`; UI refreshes. |
| Archive commits after preview | Apply returns `409 TEMPLATE_ARCHIVED`; nothing is written. Raw entry still works. |
| Variant deleted after preview | Existing `VARIANT_NOT_FOUND` path; no template-specific failure. |
| Two operators add accounts with the same template | Each has its own values; no shared mutable state. `codeHash` still prevents duplicate records. |
| Same inventory save retried | Existing duplicate handling (`codeHash` + `skipDuplicates`) is unchanged; the template version is immutable, so the retry renders identically. |

### 10.3 Why not `Serializable`

The writes are already serialised by the CAS statement and the unique
constraint. Escalating the isolation level would add retry handling to every
template save without closing a race the CAS leaves open. The inventory write
path keeps its existing row-lock ordering in `addCodesToVariant()`.

---

## 11. Deletion, archival and reassignment

### 11.1 Archive is delete

`PATCH /delivery-templates/:id { isArchived: true }`:

* Sets `isArchived`, `archivedAt`, `archivedById`; writes an audit row.
* Removes the template from pickers and from `GET` unless `includeArchived=1`.
* Leaves every version, every batch provenance row and every `GiftCode`
  untouched.
* Is idempotent; archiving an archived template is a no-op, not an error.

Unarchive is the same PATCH with `false`. This is the only "delete" the admin UI
offers. A permanent delete would destroy the explanation of how a past batch was
composed while providing no storage benefit (versions are tiny). If a legal
erasure requirement ever applies, it is a separate, audited maintenance action;
it still cannot touch codes because provenance is `SET NULL`.

### 11.2 Reassignment

`PATCH /delivery-templates/:id { productId, variantId }`:

* Validates the new variant belongs to the new product.
* Recomputes `scopeKey`; checks `(scopeKey, name)` uniqueness in the target
  scope. A collision returns `409 TEMPLATE_NAME_TAKEN` and changes nothing.
* Keeps all versions and `currentVersion`. The content is format, not catalog
  data; it remains valid across products unless its labels are product-specific,
  which is the operator's judgement.
* Audits before/after product, variant and scope. No inventory row is read or
  written.

Reassignment is not a side effect of product duplication or catalog edits. It is
an explicit action with its own confirmation copy.

### 11.3 Catalog purge

`DeliveryTemplate.productId` and `variantId` use `onDelete: Cascade`:

* Product purge removes its templates after the existing history-detach/guard
  work. It cannot trip a `Restrict` FK and cannot block a legitimate purge.
* Variant purge removes variant templates; product templates survive.
* The purge audit already records the product/variant destruction. Adding a
  `templatesDeleted` count to its metadata is optional but cheap; it is not
  required for correctness.

If the owner prefers retention over cascade, the alternative is `SetNull` plus
an explicit archive step inside `purgeProductInTx`. That is more code and creates
a window where a template is unbound but not archived. Cascade is recommended
for v1 because it has one state and no orphan cleanup.

---

## 12. Historical inventory and order delivery

The preservation claim rests on four invariants:

1. **Ciphertext is self-contained.** `GiftCode.codeEncrypted` is the composed
   record, encrypted at save. It has no template id, no field ids and no
   reference that a later edit could resolve differently.
2. **Delivery never reads a template.** `fulfilOrder()` decrypts codes and builds
   the email from `OrderItem` snapshots. `GET /admin/orders/:id/delivery` and the
   customer order page likewise decrypt only. No template lookup exists on those
   paths.
3. **No retro-rendering.** Editing a template creates a new version. It does not
   iterate inventory, batches or orders. There is no backfill job and no
   "re-render with current template" button.
4. **Deletion cannot cascade into inventory.** The only FK from a template to
   inventory is the optional batch provenance, and it is `ON DELETE SET NULL`.
   `GiftCode` keeps its existing `Restrict` relationship to the variant, which
   the catalog purge already handles by detaching delivered/reserved rows.

Consequences:

* A customer who bought before a template existed still receives exactly the
  decrypted text that was stored.
* A template edited after a purchase changes nothing for that purchase.
* An archived template still explains a historical batch through
  `deliveryTemplateVersionId` + audit metadata; if the template row is ever
  removed, the batch link becomes null and the code text is still intact.
* Key rotation (`keyVersion` 1/2) is orthogonal and untouched.

---

## 13. Migration requirements

### 13.1 One additive migration

Name: `2026XXXXXXXXXX_delivery_templates` (timestamp assigned at implementation
time). Provider is MySQL/MariaDB; `prisma migrate deploy` is the deployment path.

Contents:

1. `CREATE TABLE DeliveryTemplate` with the columns, unique
   `(scopeKey, name)`, and indexes on `(productId, isArchived)` and
   `(variantId, isArchived)`.
2. `CREATE TABLE DeliveryTemplateVersion` with the columns, unique
   `(templateId, version)`, index `(templateId, version DESC)`, and FKs to
   `DeliveryTemplate` (`ON DELETE CASCADE`).
3. `ALTER TABLE CodeUploadBatch ADD COLUMN deliveryTemplateVersionId
   VARCHAR(191) NULL`, index it, and add FK
   `ON DELETE SET NULL ON UPDATE CASCADE`.
4. FKs from `DeliveryTemplate` to `Product` and `ProductVariant`
   (`ON DELETE CASCADE`).

No data update, no backfill, no column rewrite on `GiftCode`, no change to
`StockMove` or `OrderItem`. Existing rows are untouched and readable by the old
code.

### 13.2 Deploy order and compatibility

1. Apply the migration (old app keeps working; it ignores the new tables and the
   nullable column).
2. Deploy the app with templates disabled (if the flag is used) or with the UI
   entry hidden by permission.
3. Enable the UI. Raw and bulk paths have been available throughout.

Rollback: disable the feature, then drop the FK/column and the two tables. The
only lost data is template definitions and batch provenance; inventory, orders
and delivered codes are unaffected. Because the migration is additive, a
rollback of application code alone is safe even before the schema is reverted.

### 13.3 Feature flag

Recommended: `NK_DELIVERY_TEMPLATES` read server-side, default **off** for the
first deployment. When off:

* Template routes return `404 FEATURE_DISABLED`.
* The inventory UI hides the template tab; raw/structured remain.
* The stock route rejects `mode: "template"` with `FEATURE_DISABLED`.
* No schema behaviour changes.

The flag is one env read, not a second code path: the same functions run when it
is on. It lets the owner revert a workflow change without a migration rollback.
If the owner prefers no flag, the feature is still inert until a template exists,
so the risk is limited to the new UI entry; this is a deployment preference, not
an architectural requirement.

### 13.4 Permissions and seeds

* Permission strings and role grants are code changes in `src/types/auth.ts`;
  no migration.
* Route entries must be added to `ROUTE_PERMISSIONS` and to
  `tests/admin-authz-matrix.test.ts` / `tests/admin-stored-accounts.test.ts`.
* No seed is required. An optional dev fixture can create one product template,
  but production starts empty and fully functional.

---

## 14. API surface (proposed)

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/admin/delivery-templates?productId=&variantId=&includeArchived=` | List candidates for a product/package, current version summary only. |
| `GET` | `/api/v1/admin/delivery-templates/:id` | Template metadata + current version schema. |
| `GET` | `/api/v1/admin/delivery-templates/:id/versions` | Version list (number, method, createdAt, contentHash); no field values exist. |
| `GET` | `/api/v1/admin/delivery-templates/:id/versions/:version` | One version's schema, for diff/rollback UI. |
| `POST` | `/api/v1/admin/delivery-templates` | Create template + version 1. |
| `POST` | `/api/v1/admin/delivery-templates/:id/versions` | Create next version with `expectedVersion`. |
| `PATCH` | `/api/v1/admin/delivery-templates/:id` | Rename, reassign, archive/unarchive. |
| `POST` | `/api/v1/admin/stock/record` | Existing route; optional `mode: "template"` body. |

No `DELETE`. No separate render endpoint: the existing masked preview on
`/stock/record` is the only preview, which guarantees preview/apply parity.

Error codes (upper-snake, Thai copy in the UI): `TEMPLATE_NOT_FOUND`,
`TEMPLATE_CONFLICT`, `TEMPLATE_ARCHIVED`, `TEMPLATE_SCOPE_MISMATCH`,
`TEMPLATE_NAME_TAKEN`, `TEMPLATE_FIELD_REQUIRED`, `TEMPLATE_UNKNOWN_VALUE_KEY`,
`TEMPLATE_UNKNOWN_FIELD_KEY`, `FIELD_TYPE_IMMUTABLE`, `STRICT_BODY`,
`TEMPLATE_CREDENTIAL_MATERIAL`, `FEATURE_DISABLED`.

---

## 15. Verification plan (when implementation is authorised)

No test is run for this proposal.

### Unit (no DB)

* Schema validator: limits, key format, duplicate keys, type immutability,
  destination key, strict body, credential screen.
* Stable keys: server-generated, unchanged across versions, rejected type
  change, unknown key rejection.
* Rendering: `(version, values)` produces exactly the same bytes as
  `composeStructuredRecord()` with the equivalent header/fields/instructions;
  missing/extra values fail; caps and package-prefix conflicts reuse the
  existing verdicts.
* Serialization: no value/default/example key survives parse; responses contain
  no plaintext.

### Route/DB

* Authz: 401 unauthenticated, 403 for every role without the permission, 200 for
  the granted roles; the `inventory:upload ⇒ templates:read` invariant.
* Concurrency: two simultaneous version saves with the same `expectedVersion` →
  one 200, one 409, exactly one new version.
* Archive during apply → 409, zero `GiftCode` rows written.
* Product/variant cascade: purge with templates bound does not fail and does not
  touch detached order history; variant purge leaves product templates.
* Provenance: batch row points at the version; deleting/archiving the template
  leaves the code decryptable.
* Historical fixture: a code encrypted before the feature decrypts byte-for-byte
  after it; no template lookup on the delivery path.

### E2E

* Raw single-record add still works with no template.
* Bulk paste still works with no template, including masked preview.
* Template create → preview → apply; save-another clears values but keeps the
  template selection.
* Edit template; existing inventory and a completed order are unchanged.
* Archive template; picker hides it; raw path still saves.
* Reassign template across products; variant mismatch is rejected.
* `catalogue_manager` can manage templates; `order_manager` / `support_agent` /
  `marketing_manager` cannot. `super_admin` can.
* Phone layout: template picker and field form fit the existing bottom drawer,
  with the same 44 px targets and focus behaviour as PIX-I04.

### Migration

* Apply to a scratch MariaDB, run `prisma migrate deploy`, verify the tables,
  indexes and FKs, then run the existing inventory/fulfilment suites. Roll back
  on a copy and confirm only template data is lost.

---

## 16. Risks and mitigations

| # | Risk | Mitigation |
| --- | --- | --- |
| 1 | A template becomes a required gate for saving stock | Raw mode remains default; no template is required; tests assert raw save with zero templates. |
| 2 | Credentials leak into template rows | No value slots in the schema; strict body; credential screen on free text; audit stores hash only. |
| 3 | Field keys drift when labels are edited | Opaque server-generated keys; label edits do not touch keys; type changes rejected. |
| 4 | Lost update on concurrent edits | CAS on `currentVersion` + unique `(templateId, version)`; 409 with reload. |
| 5 | A template edit changes an in-flight save | Server renders the pinned version; response flags staleness; archive blocks apply. |
| 6 | Deleting a template breaks history | Archive only; batch provenance `SET NULL`; codes self-contained; delivery never reads templates. |
| 7 | Catalog purge blocked by template FKs | `ON DELETE CASCADE`; purge test with bound templates. |
| 8 | Cross-product variant binding | Server re-validates variant ownership on every write and render. |
| 9 | Permission over-grant | Two dedicated permissions, granted only to two roles; no publish; authz matrix test. |
| 10 | Template text rendered as HTML | Plain-text JSON; React text nodes; no `dangerouslySetInnerHTML`; no HTML in emails beyond the existing template. |
| 11 | Migration rollback loses inventory | Migration touches no inventory columns; rollback drops only template tables/column. |
| 12 | Bulk workflow regresses | Bulk route and dialogs are not modified; regression suite runs the existing bulk specs. |

---

## 17. Recommendation

Adopt **Option C**: two tables, immutable versions, product-scoped templates with
optional variant overrides, opaque stable field keys, server-side rendering
through the existing composer, archive-only deletion, and two permissions
(`templates:read`, `templates:write`) for `super_admin` and
`catalogue_manager`.

This is the smallest architecture that satisfies every requirement:

* It stores no credentials and has no value columns.
* It creates no second delivery format: the composed record is byte-identical to
  the raw path and is encrypted by the existing writer.
* It cannot retroactively alter inventory or orders, because nothing on the
  delivery path reads a template.
* It resolves D5 with least privilege and no unused publish permission.
* It requires one additive migration and no backfill.

What it deliberately does **not** do: global templates, drafts/publishing,
placeholder interpolation, per-account bulk templating, hard delete, or copying
templates on product duplicate. Each is additive later if a real need appears;
none is required for the stated workflow.

---

## 18. Owner decisions requested

| ID | Question | Recommendation |
| --- | --- | --- |
| **D5** | Permission model | `templates:read` + `templates:write`; `super_admin` + `catalogue_manager`; no `templates:publish`. |
| **D7** | Delete semantics | Archive only in the admin UI; no hard delete. |
| **D8** | Scope | Product-scoped with optional variant override; no global templates in v1. |
| **D9** | Product duplicate | Do not copy templates. |
| **D10** | Rollout | Additive migration + `NK_DELIVERY_TEMPLATES` default off for the first deploy, then enable. |

No implementation, migration, database mutation, push or deployment has been
performed for this proposal.
