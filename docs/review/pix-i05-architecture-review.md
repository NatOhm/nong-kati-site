# PIX-I05 — Architecture Review addendum and I05-A–E plan

**Status:** read-only review. No implementation, migration, database mutation,
production access, push or deployment was performed.
**Baseline:** `5d2675d` on `redesign/nong-kati-2.0` (PIX-I01–I04 accepted).
**Companion:** `docs/review/pix-i05-delivery-templates-proposal.md` (the
original proposal; this document resolves its open points and adds the
implementation/acceptance plan).
**Verification basis:** the code paths named below were read at `5d2675d`;
every claim is tied to a file, a line of code or the accepted I04 record.

---

## 0. What this review concludes

The direction is sound and stays accepted: **two tables, immutable versions,
product/package scope, opaque stable field keys, server-side rendering through
the existing composer, archive-only removal, two dedicated permissions,
nullable batch provenance, one additive migration with no backfill, and a
default-off flag.**

Five points needed resolution before implementation, and three of them refine
the proposal rather than merely restate it:

| # | Point | Resolution in this review |
| --- | --- | --- |
| R-1 | Scope check on apply | Preview checks the current binding; **apply renders the pinned version and does not re-check the binding**, so an in-flight draft survives a reassignment. Response carries `templateRebound`. (§4.3) |
| R-2 | Reuse across several packages | The two-table schema supports *all packages* (product default) and *one package* (override). Reuse across a **subset** is an explicit **copy-to-packages** action, not a shared link or a third table. (§3.3) |
| R-3 | Formatting fidelity | The template path is byte-identical to the **structured composer**, not to an arbitrary pasted block. The owner's ONED example normalises in three known ways; that is accepted and testable. (§6) |
| R-4 | Credential containment | Structural for values (there is no value slot anywhere), best-effort for free text. The limits of automated detection are stated, not hidden. (§5) |
| R-5 | Rollout | Migration before code, code before flag, flag before UI, UI before permission rollout to staff. Three rollback levels, none touching inventory. (§7) |

Everything else in the proposal stands unchanged. No new model, column or
permission is introduced by this review.

---

## 1. Accepted direction — restated precisely

| Accepted item | Binding implementation rule |
| --- | --- |
| `DeliveryTemplate` + `DeliveryTemplateVersion` | Two tables only. No field table, no `SiteSetting` key, no polymorphic scope table. |
| Immutable versioned JSON field definitions | Version rows are insert-only. Edits create `n + 1`. Rollback copies forward. |
| Stable server-generated field identifiers | `fld_` + 12 `[a-z0-9]` characters, generated server-side, never accepted from a client. |
| Server-side rendering | The browser sends **values only**; the server resolves `(templateId, version)` to labels and calls `composeStructuredRecord()`. |
| Existing encrypted payload compatibility | `addCodesToVariant()` remains the only writer. `GiftCode` columns, `codeHash`, `keyVersion` and masking are untouched. |
| Archive-only administrative removal | No `DELETE` route, no hard-delete control. Archive is idempotent and reversible. |
| `templates:read` + `templates:write` | Granted to `super_admin` and `catalogue_manager` only; no `templates:publish`; `products:write` not reused. |
| Nullable batch provenance | `CodeUploadBatch.deliveryTemplateVersionId`, nullable, `ON DELETE SET NULL`, written only by template-mode adds. |
| Additive migration, no backfill | Two `CREATE TABLE`s + one nullable `ADD COLUMN` + FKs/indexes. No `UPDATE`, no rewrite of `GiftCode`, `StockMove` or `OrderItem`. |
| Default-off `NK_DELIVERY_TEMPLATES` | Flag off = routes return `404 FEATURE_DISABLED`, UI entry absent, `mode: "template"` refused; raw/structured/bulk unchanged. |

### 1.1 What the review explicitly does **not** change

* No global (cross-product) templates in v1.
* No drafts/publish state, therefore no `templates:publish`.
* No placeholder interpolation, no per-account bulk templating, no template in
  the bulk route.
* No re-render of existing inventory or orders; no "apply current template"
  maintenance action.
* No new crypto, no new delivery reader, no change to `fulfilOrder()`.

### 1.2 Refinements the owner is asked to accept with D5/D7–D10

1. **R-1 pinned apply** — apply trusts the previewed version, not the current
   binding (§4.3). Without this, a harmless reassignment dead-ends an operator
   holding typed credentials.
2. **R-2 copy-to-packages** — the reusable-subset answer is a copy action, not
   shared identity (§3.3). This keeps the schema at two tables.
3. **R-3 normalised layout** — the ONED example renders in the composer's
   normal form, not the supplier's blank-line/indent layout (§6). If the owner
   wants the exact pasted layout, that is a **new** layout feature (D11) and
   must not be smuggled into v1.

---

## 2. Owner decision sheet — exact wording for D7–D10

These are written so the owner can accept them verbatim. D5 is restated because
the proposal resolves it and this review confirms it.

### D5 — Template permissions (resolution of the original open decision)

> **Approve `templates:read` and `templates:write` as dedicated permissions,
> granted only to `super_admin` and `catalogue_manager`. Do not add
> `templates:publish`, and do not reuse `products:write` for template
> management. Template definitions are not secret; no reveal/mask permission is
> added.**

*Recommendation: approve.* Evidence: only those two roles hold
`inventory:upload` (`src/types/auth.ts`, `ROLE_PERMISSIONS`), so the permission
adds no reach to any other role. `templates:publish` would guard a state that
does not exist. Reusing `products:write` would couple price editing to rewriting
the format every new account follows.
*If rejected:* the fallback is `products:write` + a UI warning, which over-grants
`products:delete`/publish holders and breaks the least-privilege requirement.
Not recommended.

### D7 — Delete semantics

> **Approve archive-only removal of delivery templates. The admin UI exposes
> archive and unarchive, never a permanent delete. Archived templates keep every
> version and every batch provenance link, disappear from pickers by default,
> and remain readable with an explicit `includeArchived` request for audit and
> history. The only physical removal is the existing catalog purge cascade,
> which is already guarded and audited.**

*Recommendation: approve.* A permanent delete destroys the explanation of how a
past batch was composed and saves a few kilobytes. Provenance is
`ON DELETE SET NULL`, so even the cascade cannot touch stored codes.
*If rejected:* add an audited `DELETE` restricted to `super_admin` with a typed
confirmation; it still must not touch `GiftCode`. This is more code and more
risk, for no operational benefit.

### D8 — Scope and reuse

> **Approve product-scoped templates with an optional package override: a
> template belongs to exactly one product and either applies to all of that
> product's packages (`variantId = null`) or to exactly one package. Global
> templates are deferred. Reuse across a subset of packages is done by an
> explicit copy-to-packages action that creates independent templates; there is
> no shared template identity and no inheritance/merge between a product
> default and a package override.**

*Recommendation: approve.* This is the smallest model that satisfies "default
for the product", "different format for one package" and "same format on three
packages" without a join table or a precedence engine. Copy semantics also make
divergence explicit: editing the copy never silently changes another package.
*If rejected in favour of shared multi-package identity:* that requires a link
table plus per-package override resolution, i.e. a third table and a new
precedence model. It must be re-proposed; it is not a configuration change.

### D9 — Product duplication

> **Approve that duplicating a product does not copy its delivery templates.
> The duplicate starts with no templates; the operator copies or creates them
> explicitly.**

*Recommendation: approve.* A duplicate is a draft with zero inventory; cloning a
delivery format silently is how a stale format reaches a new product. The
copy-to-packages action (R-2) already gives an explicit path when wanted.
*If rejected:* add `copyTemplates: true` to the duplicate contract, copy
versions as new rows, and audit it. Additive later; not needed for v1.

### D10 — Rollout, flag and enablement

> **Approve shipping the additive migration and the application code with
> `NK_DELIVERY_TEMPLATES` unset (off), then enabling the flag only after the
> I05-E acceptance run on a scratch database and a signed-off smoke test. The
> new permission grants ship with the code but remain inert while the flag is
> off. There is no inventory backfill in any step.**

*Recommendation: approve.* The flag is one server-side read, not a second code
path; it lets the owner withdraw the workflow without a schema rollback. The
migration is additive, so it can be applied before the flag is ever turned on.
*If rejected (no flag):* the feature is still inert until a template exists, but
the only reversible lever becomes an application rollback. Acceptable, but the
flag costs almost nothing.

### Authorization block

Accepting **D5 + D7 + D8 + D9 + D10 + R-1 + R-2 + R-3** authorises I05-A–E as
planned in §9. Partial acceptance is scoped down explicitly:

| Accepted subset | Authorised work |
| --- | --- |
| D5 + D7 + D8 only | I05-A and I05-B only (schema, migration, pure core, read APIs). |
| + D9 | No change to A–C; D9 only affects the duplicate flow, which I05 does not touch. |
| + D10 + R-1..R-3 | I05-C, I05-D, I05-E. |
| R-2 rejected | I05-C/D lose the copy action; product default + one-package override only. |
| R-3 rejected | I05-A adds a layout model; re-plan before I05-B. |

---

## 3. Scope model — product defaults, package overrides, reuse

### 3.1 What each level means

| Level | Row shape | Applies to | Typical use |
| --- | --- | --- | --- |
| **Product default** | `productId = P`, `variantId = null`, `scopeKey = "product:P"` | Every package of `P` at selection time | "Every ONED package uses the same mail/pass/exp block." |
| **Package override** | `productId = P`, `variantId = V` (V belongs to P), `scopeKey = "variant:V"` | Exactly package `V` | ONED private vs shared packages need different note text. |
| **Reusable across a subset** | N independent rows, one per target package, created by copy | The chosen packages only | "The same format for the 2-share and 3-share packages, not private." |

There is no fourth level. A template row always has exactly one binding; the
word "reusable" describes an operator action, not a stored relationship.

### 3.2 Resolution algorithm (selection, not rendering)

```
candidates(productId P, variantId V) =
    templates where isArchived = false and variantId = V and productId = P
  ∪ templates where isArchived = false and variantId is null and productId = P
```

* Order: package templates first (newest `updatedAt` first), then product
  defaults (newest first). This is presentation order, not precedence.
* If exactly one candidate exists, pre-select it but keep the choice visible.
* If several exist, no default is applied. The operator chooses.
* **No merging.** Choosing an override uses that override's fields and
  instructions in full; the product default contributes nothing. This avoids
  duplicate labels, orphan field keys and "why is this line here" ambiguity.
* If none exist, the dialog stays on raw/structured. Nothing is required.

### 3.3 Copy-to-packages (the reuse answer)

`POST /api/v1/admin/delivery-templates/:id/copy`

```json
{ "productId": "prod_…", "variantIds": ["var_a", "var_b"], "nameSuffix": " (แพ็ก 2)" }
```

Contract:

* Source must be readable (`templates:read`) and the caller needs
  `templates:write` to create the copies.
* All targets must belong to `productId`; any foreign variant fails the whole
  request with `TEMPLATE_SCOPE_MISMATCH` before any insert.
* One transaction creates N templates, each with **all** source versions cloned
  (same `version` numbers, same `fields` JSON, fresh `contentHash` recomputed
  from the canonical JSON), plus one audit row per copy.
* Names must be unique per scope: default `${source.name}${nameSuffix ?? ''}`
  with ` (2)`, ` (3)` … on collision, bounded to 8 attempts then
  `TEMPLATE_NAME_TAKEN`. Names are data; the operator can rename after.
* Copies are independent: a later edit to the source does not propagate. This is
  the point — a shared format that silently changes three packages is a worse
  failure than three copies to maintain.
* Limit: at most 20 targets per request (a product may have more packages; the
  operator can run it again).
* No inventory, order or batch row is read or written.

### 3.4 Why not a join table

A `DeliveryTemplateTarget` table would add: a third model, many-to-many
uniqueness, per-target override/merge rules, a "which version does target X
use" question, and a cascade surface on variant purge — to model a relationship
that has no shared mutable state. Nothing on the delivery path reads it. The
copy action delivers the same operator outcome with one table fewer and an
obvious divergence story.

### 3.5 Scope invariants (must be tested)

1. `variantId` is either null or a variant whose `productId` equals the
   template's `productId` — validated on create, copy, reassign and preview.
2. `scopeKey` is derived server-side; a client-sent value is rejected with
   `STRICT_BODY`.
3. `(scopeKey, name)` unique; archived rows keep their name reserved (an
   archived template is not silently reusable under the same name).
4. A product may have any number of product defaults with different names; the
   UI lists them, nothing auto-applies.
5. A package may have any number of package templates; same rule.

---

## 4. An open inventory draft vs template changes

### 4.1 Draft definition

The draft is **client state only**; the server stores nothing until apply:

```ts
interface TemplateDraft {
  productId: string;
  variantId: string;      // the explicit package
  templateId: string;
  version: number;        // the pinned version that was previewed
  latestVersion: number;  // what the list said at selection time
  values: Record<string, string>; // keyed by fld_…, never labels
  previewed: boolean;     // a successful apply:false response
  previewedAt: string;
}
```

Nothing in the draft is a credential stored by the template: the values are the
same plaintext the operator would have pasted, held in the dialog's memory.

### 4.2 Template updated (new version) while the draft is open

| Moment | Behaviour |
| --- | --- |
| Update commits **before** preview | Preview uses the version the client pinned. If that is stale, the response sets `templateStale: true` and `latestVersion`; the dialog shows “มีเทมเพลตเวอร์ชันใหม่ (v4)” with two explicit actions: **ใช้เวอร์ชันที่เลือก (v3)** or **โหลด v4 ใหม่**. |
| Update commits **after** preview, before apply | Apply renders **v3**, exactly the bytes previewed. Response `templateStale: true`. The stored record is what the operator approved. |
| Update commits during apply | Impossible to interleave: apply reads the immutable `(templateId, version)` row; a concurrent insert of v4 does not touch v3. |
| Operator chooses “โหลด v4” | Values are preserved by field key. Keys are stable, so values survive; a removed key is dropped with a visible notice, a new required key is shown empty and blocks apply until filled. |

Rule: **the server never silently re-renders a newer version.** Staleness is
reported, never applied.

### 4.3 Template reassigned (moved) while the draft is open

Reassignment changes `productId`/`variantId`/`scopeKey` on the template row,
not its versions.

| Moment | Behaviour |
| --- | --- |
| Move commits before preview | The template no longer appears for the old product; a direct preview fails `TEMPLATE_SCOPE_MISMATCH` and the UI tells the operator to pick another template. |
| Move commits after preview, before apply | **Apply succeeds** with the pinned version and returns `templateRebound: true`. Rationale (R-1): the operator already saw and approved the bytes; the move is an administrative act, not a revocation. |
| Apply of a moved template to the *new* product | Allowed only after a fresh preview in the new scope; the preview is the scope check. |
| Reassignment target collides on name | `409 TEMPLATE_NAME_TAKEN`, nothing moves; the draft is unaffected. |

This is the one place the review deliberately relaxes the proposal's
“reject scope mismatch on render” rule: **scope is a selection-time concern;
apply's contract is “store exactly what was previewed”.**

### 4.4 Template archived while the draft is open

| Moment | Behaviour |
| --- | --- |
| Archive commits before preview | Not listed; direct preview returns `409 TEMPLATE_ARCHIVED`. |
| Archive commits after preview, before apply | Apply returns `409 TEMPLATE_ARCHIVED`; **nothing is written**. |
| Operator reaction | The dialog stays open with every value intact and offers: (a) choose another template, (b) **“บันทึกเป็นข้อความอิสระ”** — an explicit downgrade to the existing structured path. The client composes the same normalised text with the I03 composer, the server validates it and records no template provenance. This is the only way an operator's typed credentials survive an archive, and it is never automatic. |
| Archive after successful apply | No effect: the stored ciphertext is self-contained. |

Raw/structured are always available, so archiving a template can never make the
inventory write surface unusable.

### 4.5 Catalog purge while the draft is open

`DeliveryTemplate` cascades from product/variant purge. A draft pinned to a
purged template gets `TEMPLATE_NOT_FOUND` on apply, with the same structured
fallback as archive. `GiftCode` history is detached by the existing purge
logic, not by the template FK.

### 4.6 Two operators, one draft each

No shared mutable state: each request carries its own values and pinned
version. `codeHash` still deduplicates identical records. There is no
template-level lock to hold.

### 4.7 Draft state machine

```
[choose package]
      │
      ├─ no template ───────────────► raw / structured (unchanged)
      │
      └─ choose template (pins id+version)
                │
          preview (apply:false) ── stale? ──► offer reload, keep values
                │
          apply (apply:true)
                │
      ┌─────────┼──────────────┬─────────────────┐
      │         │              │                 │
   success   ARCHIVED      NOT_FOUND         CONFLICT/validation
   clear      keep values   keep values       keep values + reason
   values     + fallback    + fallback
```

### 4.8 Server-side rules (numbered, testable)

* **DR-1** Apply never resolves “current version”; it resolves the requested
  version row.
* **DR-2** Apply rejects archived, missing version, missing field values and
  unknown keys; it does not reject a changed binding (R-1).
* **DR-3** Preview performs the binding check.
* **DR-4** A stale version is reported (`templateStale`), never substituted.
* **DR-5** A failed apply writes no `GiftCode`, `StockMove`, batch or audit
  “restock” row.
* **DR-6** The fallback path is an explicit client action and produces the same
  bytes as the normalised template render.

---

## 5. Credential containment

### 5.1 Structural guarantee — what is actually impossible

Through every supported input, a template **cannot be a credential store**:

| Control | Effect |
| --- | --- |
| No `value`, `defaultValue`, `example`, `sample`, `secret` member in the field schema | A field definition has `{ key, label, type, required, placeholder? }` only. |
| Strict body parser | Unknown top-level keys and unknown field members are rejected (`STRICT_BODY`), not ignored. |
| No interpolation | `{{…}}` is rejected; labels/instructions are literal text, so a template cannot reference or embed a value. |
| Values exist only in the request | `values` are consumed by the renderer and passed to the existing writer; they are never written to a template table, audit row or log. |
| Responses | Template endpoints return definitions only. The stock preview returns line/character counts and a mask, never the record or values. |
| Audit | Template writes store ids, version, method, field keys/types and `contentHash`; never instructions text, never values. |
| Access | Template definitions are readable by `templates:read`; they are not secret and are not encrypted. |

Therefore a delivered credential can never be *stored by* a template, and a
template edit can never alter a credential that is already encrypted on a
`GiftCode`. `password` and `code` are **input types** (masked in the form),
not storage: their values go into the rendered record and are encrypted by the
existing writer.

### 5.2 Where free text still leaks — the honest boundary

`header`, `instructions`, labels and placeholders are free text written by a
`templates:write` holder. A determined operator can type a real password into
“instructions”. The structural rules cannot prevent that; only a screen can
discourage it.

The proposed screen rejects a line whose left side names a credential and whose
right side is a concrete value:

```
(pass(word)?|รหัสผ่าน|pin|otp|code|redeem|serial|คูปอง)\s*[:=：\-]\s*\S+
```

…unless the right side is an explicit placeholder (`(ระบุ)`, `<...>`, `...`).
It returns `TEMPLATE_CREDENTIAL_MATERIAL` with the offending line number, never
the line text.

### 5.3 Documented limitations of automated detection

This screen is **advisory, not a security control**. It does not catch:

| Miss | Example |
| --- | --- |
| Unlabelled secret | `abc123XYZ` on its own line under “หมายเหตุ”. |
| Secret split across lines/fields | `pass` on one line, the value on the next; or value in the “ชื่อผู้ใช้” field. |
| Non-keyword label | `PW`, `Pass`, `pwd`, `รหัส`, emoji-labelled fields. |
| Encoded material | Base64, JSON blobs, a URL with a token in the query, a screenshot path. |
| Obfuscation | Zero-width characters, Cyrillic homoglyphs, spaces inside the keyword. |
| Secret in a placeholder | `placeholder: "oned30days"` (placeholder is a supported member). |
| Secret in the template **name** | Names are not screened for values today. |
| Wrong type chosen | Operator types a password into a `text` field's *value* — that is a real account being saved, which is the intended inventory write, not a template leak. |

Even a perfect screen cannot distinguish a supplier's public demo password from
a customer's real one. **The control is the architecture:** no value column, no
defaults, no interpolation, one writer, audit-by-hash, and `templates:read`
limited to two roles.

### 5.4 Residual risks and required mitigations

| Risk | Mitigation (in I05-D) |
| --- | --- |
| Operator pastes a live account into instructions | Screen (best-effort) + a persistent banner in the editor: “เทมเพลตเก็บเฉพาะรูปแบบ ไม่เก็บรหัสผ่านจริง” + save-time confirmation when the screen fires. |
| A `templates:write` holder reads another operator's pasted secret from a template | Same two-role boundary as inventory upload; audit records who wrote which version. No `templates:reveal` exists because nothing should be there. |
| Definition contains a supplier example credential | Allowed by design (it is not a customer credential); the UI labels placeholders as examples. |
| Detector creates false confidence | This limitation is part of the acceptance record (§10, AC-08) and the editor copy; it is not presented as prevention. |
| Entropy heuristics | Optional warning-only later; not in v1. A hard entropy block would reject legitimate long URLs/tokens in instructions and train operators to bypass. |

### 5.5 Tests that pin the boundary

* A field definition with `value`, `defaultValue`, `example` or `sample` is
  rejected, not stripped.
* A top-level `values` key on create/version is rejected (`STRICT_BODY`).
* `{{mail}}` in instructions is rejected.
* A line `รหัสผ่าน : realpass` is rejected; `รหัสผ่าน : (ระบุ)` is accepted.
* A line `demo-pass-123` alone is accepted — and the test documents that this is
  a known miss, not a pass of the detector.
* A template write audit row contains no `instructions`, no placeholder value,
  no field value.
* A template response contains no `values` key at any nesting level.

---

## 6. Formatting fidelity — the owner's ONED example

### 6.1 Source fixture

The exact supplier block already pinned by
`tests/bulk-stock-records.test.ts` (from the 2026-10-14 customer repro):

```
✿シ 𝗢𝗡𝗘𝗗 𝟯𝟬 𝗱𝗮𝘆𝘀 [ไม่ชน]

𝗠𝗮𝗶𝗹 : silip23527@bejum.com
𝗣𝗮𝘀𝘀 : oned30days
    𝐄𝐱𝐩 : 4-9-26

✦ เข้าได้ 1 อุปกรณ์เท่านั้น
✦ จอหารไม่ชน จอชนแจ้งยึด

มีปัญหาแจ้งแอดมินได้เลย
```

### 6.2 Template definition (synthetic credentials)

```
name            ONED 30 วัน (ไม่ชน)
scope           product = ONED 30 วัน (÷)2 ไม่ชน, variant = that package
deliveryMethod  email
destinationKey  fld_7k2m9q4x1b8c   (the 𝗠𝗮𝗶𝗹 field)
header          ✿シ 𝗢𝗡𝗘𝗗 𝟯𝟬 𝗱𝗮𝘆𝘀 [ไม่ชน]

fields
  fld_7k2m9q4x1b8c  label 𝗠𝗮𝗶𝗹  type email     required
  fld_3v8n5r2t6wya label 𝗣𝗮𝘀𝘀  type password  required
  fld_9c4j7h1s0pdx label 𝐄𝐱𝐩   type text      required

instructions
  ✦ เข้าได้ 1 อุปกรณ์เท่านั้น
  ✦ จอหารไม่ชน จอชนแจ้งยึด

  มีปัญหาแจ้งแอดมินได้เลย
```

Values used for the projection:

```
𝗠𝗮𝗶𝗹  demo.one@example.com
𝗣𝗮𝘀𝘀  Example-Pass-01
𝐄𝐱𝐩   4-9-26
```

### 6.3 Actual rendered record

Whitespace-exact (`\n` line endings, no trailing newline):

```
✿シ 𝗢𝗡𝗘𝗗 𝟯𝟬 𝗱𝗮𝘆𝘀 [ไม่ชน]
𝗠𝗮𝗶𝗹 : demo.one@example.com
𝗣𝗮𝘀𝘀 : Example-Pass-01
𝐄𝐱𝐩 : 4-9-26
✦ เข้าได้ 1 อุปกรณ์เท่านั้น
✦ จอหารไม่ชน จอชนแจ้งยึด

มีปัญหาแจ้งแอดมินได้เลย
```

Measured: **186 characters, 378 UTF-8 bytes, 8 lines.** Caps: 4 000 chars /
100 lines / 8 000 bytes → passes with a wide margin. Longest field value is 20
chars (≤ 500); longest label is 4 characters (≤ 60).

### 6.4 Deltas from the pasted block (same synthetic values)

| Layout element | Pasted | Template | Why |
| --- | --- | --- | --- |
| Blank line after the header | present | **removed** | The composer pushes the header then field lines with single `\n`. |
| 4-space indent before `𝐄𝐱𝐩` | present | **removed** | `composeStructuredRecord()` trims the label. |
| Blank line before the `✦` block | present | **removed** | Instructions are appended with one `\n`; only blank lines *inside* instructions survive. |
| Total | 192 chars / 384 bytes / 10 lines | 186 / 378 / 8 | Six characters of pure layout. |

Preserved exactly: the decorative prefix `✿シ`, the Unicode mathematical bold
text (`𝗢𝗡𝗘𝗗 𝟯𝟬 𝗱𝗮𝘆𝘀`, `𝗠𝗮𝗶𝗹`, `𝗣𝗮𝘀𝘀`, `𝐄𝐱𝐩`), the bracket note
`[ไม่ชน]`, the ` : ` separator, all Thai copy, the internal blank line between
the `✦` lines and the closing sentence, and the absence of a trailing newline.

### 6.5 Fidelity verdict

**Confirmed against the contract that exists:** the template path produces
exactly the same bytes as the accepted structured composer for the same
header/fields/instructions. It is **not** byte-identical to the supplier's
pasted layout, and the proposal never claimed that; the three deltas above are
the normalisation PIX-I03 already ships.

Two consequences the owner should accept with R-3:

1. The customer sees a clean, consistent block, not the supplier's spacing. This
   is the same text a structured I03 entry already produces.
2. If a supplier's meaning depends on layout (a blank line that separates two
   accounts, an indent that denotes a sub-field), that record must stay in
   **raw** mode. The template is a format, not a layout engine.

### 6.6 Known value-level limitation

`composeStructuredRecord()` trims each value's leading/trailing whitespace. A
password that legitimately starts or ends with a space would be altered by both
the I03 structured path and the template path. Such accounts must be saved raw
(a paste keeps bytes exactly). This is pre-existing I03 behaviour and is
recorded here so template fidelity is not overstated.

### 6.7 If exact layout is required (D11, not v1)

An additive `layout` enum on the version (`compact` = today, `spaced` = blank
line after header and before instructions, `indentFields` = preserve leading
spaces) would produce the pasted shape. It changes `composeStructuredRecord()`
or adds a second renderer, and it changes the stored bytes for new records only.
Recommendation: **do not** add it now. Revisit only if the owner rejects R-3.

### 6.8 Test that will pin this (I05-A/E)

* Golden fixture: template + synthetic values → the 186/378/8 record above.
* Property: `renderTemplateRecord(t, values)` equals
  `composeStructuredRecord({header, fields, instructions})` for every generated
  template, byte for byte.
* Preview: `maskCode()` on this record returns a multi-line summary
  (`[บัญชี 8 บรรทัด · 186 ตัวอักษร]`), never the text.
* Above-cap fixture (21 fields / 501-char value / 4 001-char result) is
  rejected with the existing codes.

---

## 7. Migration compatibility, feature-disabled behaviour, rollback

### 7.1 Compatibility matrix

| Schema | Application | Result |
| --- | --- | --- |
| Old (2 migrations) | Old (`5d2675d`) | Baseline, unchanged. |
| **New** (3 migrations) | Old | Safe. Old Prisma client selects only known fields and omits the new nullable column on insert (→ `NULL`); the new tables are never referenced. |
| New | New, flag **off** | Safe. Routes 404, stock route refuses `mode:"template"`, raw/structured/bulk behave as baseline. |
| New | New, flag **on**, no templates | Safe. Feature is inert; pickers show raw/structured. |
| Old | New, flag **on** | **Unsupported.** Prisma would query missing tables (`P2021`). Deploy order forbids it; the flag makes an accidental enable loud rather than silent. |

### 7.2 Deploy sequence (when authorised)

1. `prisma migrate deploy` on the target (new tables + column). Old app keeps
   serving; verify `prisma migrate status` = up to date.
2. Deploy the new build with `NK_DELIVERY_TEMPLATES` unset/off. Health and
   `/api/v1/products` as usual; `GET /api/v1/admin/delivery-templates` returns
   `404 FEATURE_DISABLED`.
3. Smoke: raw single-record add, bulk paste, one order delivery unchanged.
4. Set `NK_DELIVERY_TEMPLATES=1` in the environment and let the panel restart
   the app (saving the environment re-execs Passenger; no separate restart
   click is needed).
5. Verify the flag path with a super-admin account: create a template, preview,
   apply, archive, raw fallback. Then enable for `catalogue_manager` users
   (their sessions pick the grant up on the next 15-minute refresh, §7.4).
6. Record the build id and the flag state in the release notes.

### 7.3 Feature-disabled behaviour (exact)

| Surface | Flag off |
| --- | --- |
| `GET /delivery-templates…` | `404 { "error": "FEATURE_DISABLED" }` (not 403: do not advertise an unavailable feature). |
| `POST/PATCH /delivery-templates…` | Same 404 before body parsing; nothing written. |
| `POST /stock/record` with `mode:"template"` | `400 { "error": "FEATURE_DISABLED" }`; no preview, no write. |
| `POST /stock/record` raw/structured | Unchanged. |
| `POST /stock/bulk` | Unchanged; never accepts a template. |
| Admin UI | No template control. A deep link renders a plain notice + raw entry. |
| Audit/DB | No template tables read or written. |

The flag is checked in one server helper (`isDeliveryTemplatesEnabled()`), so a
route cannot accidentally skip it. It is not a client-side hide.

### 7.4 Permission rollout timing (verified)

Admin permissions are embedded in the 15-minute access JWT
(`src/lib/rbac.ts`), and `refreshAdminSession()` re-derives them from
`ROLE_PERMISSIONS[user.role]` before minting a new token
(`src/api/adminAuth.ts:587`). Therefore:

* A `catalogue_manager` already signed in when the grants ship gets 403 until
  the access token refreshes (≤ 15 min, or on the next 401-triggered refresh).
* A role change invalidates the session outright (`verifyAdminJwt` re-reads live
  state), so no stale role can ride a token.
* The UI must gate on the permission it received, not on the role name, so it
  cannot show a control that 403s during that window.
* Release note: “ทีมแคตตาล็อกอาจต้องรอถึง 15 นาทีหรือออกแล้วเข้าใหม่เพื่อเห็นเมนูเทมเพลต”.

### 7.5 Migration DDL notes (MySQL/MariaDB)

* Create `DeliveryTemplate`, then `DeliveryTemplateVersion` (FK to template),
  then `ALTER TABLE CodeUploadBatch` — the FK needs its target to exist.
* `deliveryTemplateVersionId` must be **nullable** for `ON DELETE SET NULL`
  (MySQL rejects `SET NULL` on a `NOT NULL` column).
* Drop the proposal's `ON UPDATE CASCADE`: cuids never change, and it adds a
  trigger-like constraint for no benefit.
* Index names must stay under MySQL's 64-character identifier limit; Prisma's
  generated `CodeUploadBatch_deliveryTemplateVersionId_fkey` is 46 characters
  and the index name is 45.
* `CodeUploadBatch` is small; the `ADD COLUMN` is a short metadata operation, but
  it still takes an exclusive lock briefly. Run it in the same low-traffic
  window used for the previous two migrations.
* `fields Json` maps to `JSON` (MariaDB alias for `LONGTEXT` + `CHECK`); no
  functional index is needed because nothing queries inside it.
* Use a plain `@@index([templateId, version])`, not `sort: Desc`: MariaDB parses
  but ignores descending index order, and the unique `(templateId, version)`
  key already serves the version lookup.
* `contentHash` is `VARCHAR(64)` hex SHA-256; unique is **not** required (two
  templates can legitimately have identical content).

### 7.6 Rollback levels

| Level | Action | Data loss | Inventory/orders |
| --- | --- | --- | --- |
| **R0 — app only** | Redeploy `5d2675d` (flag irrelevant once the code is gone). Schema stays. | None. | Untouched. |
| **R1 — feature only** | Set `NK_DELIVERY_TEMPLATES` off and restart. Routes 404; templates and versions remain. | None. | Untouched. |
| **R2 — schema** | Run the reverse SQL below on a verified backup, with the app stopped (or flag off and no template writes in flight). | Template definitions, version history and batch provenance values. | Untouched; `GiftCode` ciphertext, `StockMove`, `OrderItem` unchanged. |

Reverse SQL (documented, **not executed** by this review):

```sql
ALTER TABLE CodeUploadBatch
  DROP FOREIGN KEY CodeUploadBatch_deliveryTemplateVersionId_fkey,
  DROP INDEX CodeUploadBatch_deliveryTemplateVersionId_idx,
  DROP COLUMN deliveryTemplateVersionId;

DROP TABLE DeliveryTemplateVersion;
DROP TABLE DeliveryTemplate;

-- Prisma has no down migrations: after a manual reverse, remove the ledger row
-- so a future `migrate deploy` does not consider it applied.
DELETE FROM _prisma_migrations WHERE migration_name = '<timestamp>_delivery_templates';
```

Order matters: the batch FK references the version table, so the column goes
first. Keep the reverse script in `prisma/migrations/<ts>_delivery_templates/`
as `rollback.sql` at implementation time (it is not run by Prisma).

### 7.7 No-backfill proof (part of acceptance)

Before and after `migrate deploy`, on the same database:

* `COUNT(*)` for `GiftCode`, `StockMove`, `OrderItem`, `CodeUploadBatch`,
  `Order` is identical.
* A stored `GiftCode` fixture decrypts to the same bytes (key version included).
* No `UPDATE`/`INSERT` appears in the migration file except DDL.
* A pre-migration order's delivery endpoint returns the same decrypted text.
* Batch provenance is `NULL` for every pre-existing batch (provenance starts at
  the first template-mode add).

---

## 8. Permission reconciliation with every inventory role

### 8.1 Current state (verified in `src/types/auth.ts`)

| Role | `inventory:read` | `inventory:upload` | `inventory:void` | `inventory:export` | `inventory:reveal` | `products:write` |
| --- | --- | --- | --- | --- | --- | --- |
| `super_admin` | yes | yes | yes | yes | yes | yes |
| `catalogue_manager` | yes | yes | yes | yes | **no** | yes |
| `order_manager` | no | no | no | no | no | no |
| `support_agent` | no | no | no | no | no | no |
| `finance_viewer` | no | no | no | no | no | no |
| `marketing_manager` | no | no | no | no | no | no |

Only two roles can add inventory. That is the entire reconciliation surface.

### 8.2 Proposed state

| Role | `templates:read` | `templates:write` | Why |
| --- | --- | --- | --- |
| `super_admin` | yes | yes | `ALL_PERMISSIONS`, already everything. |
| `catalogue_manager` | yes | yes | Owns products and is the role that adds stock; must see the list the picker offers and fix a format. |
| `order_manager` | no | no | Fulfils orders; does not add stock. Templates are not needed to deliver (delivery never reads them). |
| `support_agent` | no | no | No catalog write surface; same reason. |
| `finance_viewer` | no | no | Read-only finance. |
| `marketing_manager` | no | no | `products:read` only; cannot add stock. |

### 8.3 Invariants to enforce in code and tests

* **P-1** Every role holding `inventory:upload` also holds `templates:read`.
  Otherwise the inventory dialog would offer a template list the role cannot
  load. Today: exactly `super_admin` + `catalogue_manager`.
* **P-2** Every role holding `templates:write` also holds `templates:read` and
  `inventory:upload`. Editing a format without being able to add an account is a
  dead permission in v1.
* **P-3** No role gains `inventory:reveal` or `inventory:export` through this
  change.
* **P-4** `templates:write` does not imply `products:write` (a template editor
  cannot change prices or delete a product).
* **P-5** The stock route's permission stays `inventory:upload`; a template-mode
  body does not require `templates:read` (it loads the pinned version under the
  write permission it already has).

P-1…P-5 are asserted against `ROLE_PERMISSIONS`, not a hand-written table, so a
future role edit cannot silently break them.

### 8.4 Route map additions (exact)

| Route | Permission |
| --- | --- |
| `GET /api/v1/admin/delivery-templates` | `templates:read` |
| `GET /api/v1/admin/delivery-templates/:id` | `templates:read` |
| `GET /api/v1/admin/delivery-templates/:id/versions` | `templates:read` |
| `GET /api/v1/admin/delivery-templates/:id/versions/:version` | `templates:read` |
| `POST /api/v1/admin/delivery-templates` | `templates:write` |
| `POST /api/v1/admin/delivery-templates/:id/versions` | `templates:write` |
| `POST /api/v1/admin/delivery-templates/:id/copy` | `templates:write` |
| `PATCH /api/v1/admin/delivery-templates/:id` | `templates:write` |
| `POST /api/v1/admin/stock/record` | `inventory:upload` (unchanged) |

Every entry must exist on disk with the matching handler or sit on the
`KNOWN_UNBUILT` ratchet; `tests/admin-authz-matrix.test.ts` derives role
expectations from `ROLE_PERMISSIONS`.

### 8.5 Why not give `order_manager` read access

`order_manager` fulfils orders and reveals delivery text. Templates contain no
delivery text and no values; reading them would add a permission with no task
behind it. If a future need appears (“why did this batch look like this”), the
batch provenance + `templates:read` is the answer, and granting it then is a
one-line change.

---

## 9. I05-A–E implementation plan

Each slice is independently reviewable and independently revertible. No slice
ships with production access, push or deployment unless separately authorised.

### I05-A — Schema, migration and the pure core

**Objective:** make the data model and the pure template logic exist and be
proven, with no route and no UI.

| Deliverable | Detail |
| --- | --- |
| `prisma/schema.prisma` | `DeliveryTemplate`, `DeliveryTemplateVersion`, nullable `CodeUploadBatch.deliveryTemplateVersionId`; relations exactly as proposed in §3.2 of the companion proposal, minus `ON UPDATE CASCADE`. |
| `prisma/migrations/<ts>_delivery_templates/migration.sql` | DDL only: 2 tables, unique `(scopeKey, name)`, unique `(templateId, version)`, indexes, FKs, nullable column + index, batch FK `SET NULL`. Plus `rollback.sql` (not executed). |
| `src/lib/deliveryTemplate.ts` | Types; `newFieldKey()` (`fld_` + 12 base-36 chars from `crypto.randomBytes` with rejection sampling); `parseTemplateFields()` whitelist; `validateTemplateContent()` (limits, strict body, type immutability, destination, credential screen); `canonicalTemplateJson()`; `contentHash()`; `renderTemplateRecord()` calling `composeStructuredRecord()`; `credentialMaterialFindings()`. |
| `src/lib/featureFlags.ts` (or existing home) | `isDeliveryTemplatesEnabled()` reads `NK_DELIVERY_TEMPLATES` server-side, default false; one helper, no per-route env reads. |
| Tests | `tests/delivery-template.test.ts` — key shape/uniqueness, strict body, type immutability across history, destination, 20/60/500/2000/16 KiB caps, ONED golden fixture (186/378/8), render parity property, credential screen positives/negatives (including the documented miss). |

**Exit gate:** `npx tsc --noEmit`, `npm run lint`, `npx vitest run`; migration
applies to a scratch MariaDB and `prisma migrate status` is clean; old app +
new schema smoke (raw add, bulk paste, one delivery) unchanged.

**Non-goals:** no route, no permission, no UI, no flag-on behaviour.

### I05-B — Read APIs and permissions

**Objective:** expose definitions read-only and make the permission model real.

| Deliverable | Detail |
| --- | --- |
| `GET /delivery-templates` | Filters `productId`, `variantId` (optional), `includeArchived`; returns current-version summary and `isArchived`; package matches first, product defaults second; cap 100. |
| `GET /delivery-templates/:id` | Metadata + current version schema; 404 for missing, archived included only with `includeArchived=1`. |
| `GET /:id/versions` | `limit` 50, `beforeVersion` cursor; `{version, method, contentHash, createdAt, createdById}`; no fields unless `?includeFields=1` (bounded by 16 KiB each). |
| `GET /:id/versions/:version` | One version for diff/restore; 404 if absent. |
| `src/types/auth.ts` | Two permissions, role grants, route entries. |
| Tests | Authz matrix rows; 401/403 per role; flag-off 404; `templates:read` without `inventory:upload` cannot exist (P-1); response contains no `values`; archived filtering. |

**Exit gate:** authz matrix green; no write path exists; flag-off behaviour
proven.

**Non-goals:** no create/edit, no stock integration, no UI.

### I05-C — Write APIs and stock integration

**Objective:** create/edit/version/archive and the template-mode inventory add,
with provenance — still no admin UI.

| Deliverable | Detail |
| --- | --- |
| `POST /delivery-templates` | Version 1 in the same transaction as the template row; `scopeKey` derived; variant ownership checked; name uniqueness pre-checked and P2002 mapped. |
| `POST /:id/versions` | `expectedVersion` CAS; insert `n+1`; guarded update `where currentVersion = expectedVersion`; 0 rows → `409 TEMPLATE_CONFLICT` and rollback; unique `(templateId, version)` backstop. |
| `PATCH /:id` | Rename / move / archive / unarchive; name-scope collision → 409; archive idempotent; move validates ownership and recomputes `scopeKey`. |
| `POST /:id/copy` | Copy-to-packages (§3.3), 20 targets max. |
| `POST /stock/record` | `mode:"template"`; loads pinned version; renders; validates with the existing validator; preview masked; duplicate check on the rendered hash; provenance passed to the writer. |
| `src/lib/inventoryWrite.ts` | `CodeBatchTarget` gains optional `deliveryTemplateVersionId`; batch create writes it; audit metadata adds `deliveryTemplateId`, `templateVersion`; no other behaviour change. |
| Audit | One row per template create/version/move/archive/copy; metadata `contentHash`, version, scope ids, field keys/types; no instructions, no values. |
| Tests | CAS two-editor race (one 200, one 409, one new version); archive-during-apply (409, zero codes); rebound apply (200 + `templateRebound`); copy atomicity (all-or-nothing on a foreign variant); provenance row; duplicate template-mode record is a no-op; strict body; credential rejection. |

**Preservation note:** template mode adds through `addCodesToVariant()`, so the
stock increment, `GiftCode` row shape, `StockMove`, batch and audit behaviour are
the same as any other single-record add. Stock allocation and fulfilment never
read a template; they claim codes exactly as today.

**Exit gate:** unit + real-MariaDB fixture green; no UI; raw/structured/bulk
regression suites untouched and passing.

**Non-goals:** no template editor screen, no global templates, no bulk template.

### I05-D — Admin UX on the accepted I04 concept

**Objective:** reuse Codex's accepted quick-surface pattern; add no new design
language.

The accepted concept is the one implemented and verified in PIX-I04 (readiness
record §14) — the external concept package is not a file in this repository, so
the shipped I04 behaviour is the binding reference. Reused, not reinvented: one
dialog with explicit product + package; a mode control (raw / structured /
template); server-rendered masked preview; sticky footer; “บันทึกแล้วเพิ่มต่อ”;
values cleared only after `added === 1`; cards below 1024 px; bottom sheet on
phones; `RowActionMenu` for per-row actions; permission-filtered controls; Thai
copy from a code map; no `dangerouslySetInnerHTML`; no portal/`transform`
regressions.

| Deliverable | Detail |
| --- | --- |
| `QuickAddRecordDialog` | Third mode **เทมเพลต**: template picker (package first, product second), field inputs by key, stale/rebound/archived notices, structured fallback button, preview + save reuse. |
| `/management/delivery-templates` | List (cards < 1024, table above), create/edit drawer, version list + diff, restore-as-new-version, archive/unarchive, copy-to-packages dialog. |
| Field editor | Ordered rows (up/down), add/remove, label, type, required, destination radio; keys shown read-only (copyable) but never typed; duplicate-label allowed. |
| Notices | Credential banner; `TEMPLATE_CONFLICT` reload; `TEMPLATE_STALE` “ใช้เวอร์ชันที่เลือก / โหลดใหม่”; archive fallback; archived badge; permission-hidden actions. |
| Tests | Component tests for mode switch, stale and archived flows, fallback preserves values, conflict reload, keyboard/focus, 44 px targets, no control without its permission. |

**Exit gate:** `tsc`, lint, unit, `next build`, local browser pass at 390/820/
1440 (once implementation is authorised; screenshots then, not now).

**Non-goals:** no redesign of the accepted storefront, no mobile table change,
no drag-and-drop dependency.

### I05-E — Acceptance, rollout rehearsal and evidence

**Objective:** prove the whole slice on a scratch database and rehearse
enable/rollback before the owner enables the flag.

| Deliverable | Detail |
| --- | --- |
| Migration rehearsal | Fresh scratch MariaDB → `migrate deploy` → schema/index/FK inspection → old-app smoke. |
| Historical fixture | A `GiftCode` encrypted before the migration decrypts byte-identically after; its order delivery is unchanged. |
| Full acceptance | AC-01…AC-16 (§10), including the ONED golden record and the draft lifecycle. |
| Rollback drill | R1 on the scratch environment; R2 on a copy with a backup; verify inventory/order counts and one decryption before/after. |
| Evidence pack | Command transcripts, test counts, fixture ids, flag state; no credentials, no record text. |
| Release note | Flag name/default, permission timing, archive semantics, copy semantics, ONED normalisation. |

**Exit gate:** every AC passes; zero inventory/order mutation attributable to
the feature; owner sign-off on R-1/R-2/R-3.

---

## 10. Acceptance plan

### 10.1 Acceptance criteria

| ID | Criterion | Evidence |
| --- | --- | --- |
| **AC-01** | Migration applies cleanly on MariaDB: two tables, both unique keys, indexes, batch column nullable with `SET NULL`. | `migrate deploy`, `SHOW CREATE TABLE`, `migrate status`. |
| **AC-02** | No backfill: row counts unchanged for `GiftCode`, `StockMove`, `OrderItem`, `CodeUploadBatch`, `Order`; a pre-existing ciphertext decrypts identically. | Before/after counts + decrypt fixture. |
| **AC-03** | Flag off equals baseline: template routes 404 `FEATURE_DISABLED`, `mode:"template"` 400, raw/structured/bulk unchanged. | Route tests + one manual smoke. |
| **AC-04** | Permission matrix: only `super_admin` and `catalogue_manager` get `templates:read/write`; P-1…P-5 hold; 401/403 per role. | Authz matrix + invariant test. |
| **AC-05** | Scope: product default applies to every package; package override replaces it fully; one candidate pre-selects; several require a choice; copy creates N independent templates with all versions. | Route/DB fixture + unit. |
| **AC-06** | Stable keys: generated `fld_[a-z0-9]{12}`; unchanged across versions; label edit keeps key; type change rejected; unknown key rejected; removed key re-add only with original type. | Unit. |
| **AC-07** | Render parity: ONED golden record is exactly 186 chars / 378 bytes / 8 lines; property test equals `composeStructuredRecord`; caps enforced; preview is masked. | Unit + golden fixture. |
| **AC-08** | Credential containment: `value`/`defaultValue`/`example`/`sample` rejected; top-level `values` rejected; `{{…}}` rejected; labelled secret line rejected; the documented unlabelled miss is recorded as a miss. | Unit + acceptance note. |
| **AC-09** | Open draft + new version: apply renders the pinned version, sets `templateStale`, never substitutes; values survive a reload by key. | Route test + component test. |
| **AC-10** | Open draft + archive: apply 409, zero writes, values retained, explicit structured fallback saves the same bytes; open draft + move: apply 200 with `templateRebound`. | Route + component tests. |
| **AC-11** | Two editors, same `expectedVersion`: exactly one 200, one 409, exactly one new version; no partial row. | Real-DB race test. |
| **AC-12** | Historical delivery: delivery/fulfilment paths contain no template lookup; a code added before I05 delivers the same text after; an edit/archive changes no existing code or order. | Static assertion + fixture + existing fulfilment suite. |
| **AC-13** | Provenance: a template-mode batch points at the version; archiving keeps it; a physical delete (if ever performed) nulls it and the code still decrypts. | DB fixture. |
| **AC-14** | Rollback: R1 hides everything with no data loss; R2 drops only template data; inventory/orders unchanged; ledger row removed. | Scratch drill. |
| **AC-15** | UX: I04 patterns reused; mode switch, preview, save-and-add-another, archive fallback, conflict reload work at 390/820/1440; Thai copy only; no control that 403s; keyboard/focus intact. | Component tests + browser pass. |
| **AC-16** | Gates: `tsc`, `lint`, unit, real-DB fixture, full Playwright, `next build` all green; counts recorded. | CI/local transcript. |

### 10.2 Requirement → acceptance traceability

| Owner requirement | Where answered | Acceptance |
| --- | --- | --- |
| D7–D10 wording | §2 | Owner sign-off |
| Product defaults / overrides / reuse | §3 | AC-05 |
| Draft vs update/archive/reassign | §4 | AC-09, AC-10 |
| Credential containment + detector limits | §5 | AC-08 |
| ONED formatting fidelity | §6 | AC-07 |
| Migration compatibility / flag / rollback | §7 | AC-01, AC-02, AC-03, AC-14 |
| Permissions vs every inventory role | §8 | AC-04 |
| Raw + bulk preserved | §1, §9-C | AC-03, AC-16 |
| Historical payloads / orders / stock | §1, §7.7, §9-C, §10.1 | AC-02, AC-12, AC-13 |
| Accepted storefront design | §9-D non-goals | AC-15 |

### 10.3 Environment and data rules for the acceptance run

* Scratch schema only (a unique `nk_pix_i05_*` database), never the production
  or shared database; no production access is requested or used.
* Synthetic credentials only; the ONED fixture uses
  `demo.one@example.com` / `Example-Pass-01`, never the supplier's real values.
* No upload path is exercised (RP-02 remains untriggered).
* No push and no deployment; the flag is enabled only in the scratch
  environment during the drill.
* Evidence stores counts, ids and hashes — never record text, field values or
  environment values.

### 10.4 Stop conditions

Any of these stops the slice and returns to review:

* A migration that rewrites or reads `GiftCode`/`OrderItem`.
* Any delivery path gaining a template lookup.
* A role other than the two gaining template or inventory reach.
* A preview that can differ from apply for content reasons.
* A template render that loses or reorders a supplied value.
* An archive/conflict path that clears the operator's typed values.
* Any acceptance criterion closed by weakening a test.

---

## 11. Risk register — additions to the proposal's list

| # | Risk | Mitigation |
| --- | --- | --- |
| 13 | Reuse-by-copy multiplies maintenance | Copy is explicit, limited to 20 targets, names the copies, and audits the source; product default is the cheaper path for "all packages". |
| 14 | Detector creates false confidence | §5.3 limitations are part of acceptance AC-08 and the editor copy; the architecture, not the regex, is the control. |
| 15 | Stale JWT hides the new menu for up to 15 min | UI gates on `perms`; release note states the delay; refresh recomputes grants. |
| 16 | Reassigned template applied to a stale draft | Deliberate (R-1): pinned bytes already previewed; response flags `templateRebound`; selection-time scope check prevents new misuse. |
| 17 | Archived template dead-ends an operator | Values retained + explicit structured fallback; raw remains the default. |
| 18 | Layout expectations exceed the composer | R-3 acceptance + ONED golden test; exact layout is a separate, additive feature (D11). |
| 19 | Manual schema rollback leaves the Prisma ledger inconsistent | `rollback.sql` includes the `_prisma_migrations` cleanup and is drilled in AC-14. |
| 20 | Copy/versions growth on a large catalog | Versions are a few KB and low-volume; list endpoints are paginated/capped; no pruning in v1. |

---

## 12. Authorization request

**Decisions requested:** D5, D7, D8, D9, D10 and refinements R-1, R-2, R-3.
**Recommended:** accept all eight as written in §1.2 and §2.

On acceptance, the implementation proceeds **in stages**:

1. **I05-A** (schema, migration, pure core) — the only slice that touches the
   database definition; reviewed before B starts.
2. **I05-B** (read APIs + permissions).
3. **I05-C** (write APIs + stock integration).
4. **I05-D** (UX on the accepted I04 concept).
5. **I05-E** (acceptance, rollout rehearsal, evidence).

Each stage ends at its exit gate and reports back; no stage rolls into the next
without a green gate. No push, deployment, production access or inventory
mutation is part of any stage.

**Still explicitly out of scope even after acceptance:** global templates,
draft/publish workflow, placeholder interpolation, bulk templating, hard delete
in the UI, product-duplicate template copying, exact supplier layout (D11), and
any change to checkout, payment, fulfilment or the storefront.

---

## 13. What was done here, and what was not

**Done (read-only):** read the proposal, the delivery composer and caps, the
inventory writer, the stock record route, the schema, the permission registry
and RBAC refresh path, the catalog purge, the accepted I03/I04 records and the
ONED fixture; computed the ONED projection (186 chars / 378 bytes / 8 lines);
wrote this review.

**Not done:** no source change, no schema change, no migration file, no
database read or write, no test run against an application database, no
production access, no push, no deployment, no commit. The pre-existing
`docs/review/sprint-01-integrated/capture.mjs` modification and the untracked
proposal are untouched.

---

## Amendments applied during engineering acceptance (2026-11-29)

The approved architecture is unchanged; three clarifications were forced by
running the behaviour rather than reviewing it.

### A1. R-1 — reassignment needs an explicit confirmation (replaces "apply never asks")

`POST /stock/record` with `mode:"template"` now returns **409
`TEMPLATE_REBOUND_CONFIRM`** when the pinned template's package binding no longer
matches the requested package, together with `template.name`, `template.version`
and `movedToVariantId`. Nothing is written on that response. The dialog renders a
confirmation block ("ยังไม่ได้บันทึกอะไร — ยืนยันเพื่อบันทึกตาม v…") and only the
second send, which carries `confirmRebound: true`, stores the pinned bytes and
answers `templateRebound: true`.

Why: the previous rule reported the move *after* the write. A move can also mean
the operator is now adding an account for a package the template no longer
belongs to, which is exactly the case a person should see before it becomes an
encrypted, immutable delivery record.

### A2. D8 — a product-wide default is not a "rebound"

The scope test used `(template.variantId ?? null) !== input.variantId`, so a
product default (`variantId = null`) applied to *any* package counted as
rebound: preview answered `TEMPLATE_SCOPE_MISMATCH` and the default was unusable.
The rule is now:

| Template binding | Requested package | Verdict |
|---|---|---|
| `null` (product default) | any package of the product | valid, no confirmation |
| package A | package A | valid |
| package A | package B | rebound → 409 confirmation (A1) |
| another product's template | any | rebound → 409 confirmation |

The list still ranks package-specific templates before product defaults, so a
package override wins by being chosen, never by being merged.

### A3. Client-facing surfaces do not show internal identifiers

The editor's field cards showed the raw `fld_…` key and the version history
showed a truncated `contentHash`. Both are identifiers the operator never types
and cannot act on; the editor now shows "มีประวัติแล้ว" and the history row shows
version, timestamp, method and content summary only. Keys and hashes remain in
the payload and in the database.

### A4. AC-01 — assignment and version are one write

`POST /:id/versions` now accepts `assignment: { name?, variantId? }`. The rename and the
package move ride the SAME compare-and-set `updateMany` that advances `currentVersion`, inside
the transaction that inserts the version. The editor sends one request when both changed, so
validation failure, a name collision, an archived template or a lost CAS leaves the original
name/package exactly as it was. No route can move a template "first" any more; the separate
`PATCH` remains only for a rename/move with no definition change.

### A5. AC-02 / AC-03 — the draft is a thing the operator owns

- Changing the package or the template while any value is typed is a QUESTION ("…และล้างค่าที่กรอกไว้?"),
  not an action; declining leaves both the selection and the values untouched.
- A preview that reports `TEMPLATE_SCOPE_MISMATCH` no longer clears the pinned template or the
  values. The operator chooses another template deliberately, through the same question.
- Nothing is written to `localStorage`/`sessionStorage`: a draft lives in component state only.
- Save & add another clears the account values, drops the one-account template override and
  restores the package default: the package's own template if exactly one exists, else the
  single product-wide default. More than one candidate at the winning level is AMBIGUOUS and is
  reported instead of guessed; no candidate is reported too. A failed or duplicate submission
  never clears anything.

### A6. AC-04 — the preview is the layout, not a blob

The dialog is a split panel on a wide screen (entry left, sticky preview right) and a
single column on a phone where the preview collapses behind a 44 px toggle
(`aria-expanded`/`aria-controls`, Enter/Space operable). The panel shows the heading, each
field's label in order with its formatting, the reusable instructions, and masks the values it
displays: passwords/codes become bullets, an email keeps its first character and domain, text
and links stay readable so the operator can compare what they typed. Values are masked in the
browser from what the operator typed; the server still returns only `masked` + counts, so no
plaintext credential can travel back. Server-side validation and the pinned-version contract
are unchanged.
