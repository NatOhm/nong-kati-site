# Nong Kati Admin 3.0

**Creative approval proposal · 10 December 2026**

## Recommendation

Approve eight workspaces organized around staff tasks. Keep the existing destinations and permission checks during the first implementation phase. Add contextual entry points wherever work crosses a boundary. A payment with an uncertain slip stays traceable to its order. A paid order waiting for stock opens its exact product variant. Customer messages retain their order context.

The discovery baseline is local deploy reference `d1e260a`. Business Operations 01 is a separate local candidate, pinned for this review at `3752bb7` with functional finance work at `024ce2c`. Current checkout source and historical documentation were used to cross-check navigation and intent. Production behavior, active provider settings, live role memberships and deployment parity were outside this source audit. The independent usability findings supplied in the brief are prior evidence. This prototype requires its own employee study.

## Existing route and navigation inventory

All route suffixes below are relative to `/management`; `/` denotes that root. The visible label is from `src/lib/adminNav.ts` at the baseline. Scope indicates the navigation gate when present. Actual API and field-level gates apply independently. The current menu has one dashboard leaf plus six grouping headers. Product structure is a nested group. All 30 administrator pages are represented.

| Route | Existing menu and capability | Scope | Proposed destination |
|---|---|---|---|
| `/` | Admin entry redirect | Session flow | Preserve entry and destination handling |
| `/login` | Sign-in, 2FA and session flow | Pre-session | Existing authentication flow |
| `/dashboard` | แดชบอร์ด · counters, alerts, recent work, sales | dashboard:read | ภาพรวม |
| `/orders` | คำสั่งซื้อและการชำระเงิน › คำสั่งซื้อ · search, statuses, slips, code delivery, resend, refunds | orders:read | คำสั่งซื้อ › รายการ / รอตรวจสลิป / รอส่ง / คืนเงิน |
| `/topups` | คำสั่งซื้อและการชำระเงิน › ประวัติเติมเงิน · wallet loads and approval | topups:read plus mutation guard | การเงิน › เติมเครดิต; customer history links |
| `/reconciliation` | คำสั่งซื้อและการชำระเงิน › กระทบยอด (Reconciliation) · payment and delivery exceptions, email outbox, recovery | orders:read nav; verify handler access | การเงิน › รายการรอตรวจสอบ; คำสั่งซื้อ › ส่งมอบติดปัญหา; diagnostic email tools under ตั้งค่า |
| `/products` | แคตตาล็อกและคลังสินค้า › สินค้า · product CRUD, variations, publish, duplicate, import, pricing and stock batches | products:read | สินค้าและคลัง › รายการสินค้า, bulk actions |
| `/inventory` | แคตตาล็อกและคลังสินค้า › คลังสินค้า · stock and code/account records, upload, void, reveal/export with guards | inventory:read | สินค้าและคลัง › สต็อกพร้อมส่ง, record actions inside variant |
| `/delivery-templates` | แคตตาล็อกและคลังสินค้า › เทมเพลตการส่งมอบ · draft capability for reusable delivery formats and versions | templates:read; feature flag | Reserved under สินค้าและคลัง › รูปแบบข้อมูลส่งมอบ; disabled |
| `/categories` | แคตาล็อกและคลังสินค้า › จัดโครงสร้าง › หมวดหมู่ · category administration | categories:read | สินค้าและคลัง › หมวดหมู่ |
| `/tags` | แคตาล็อกและคลังสินค้า › จัดโครงสร้าง › แท็ก · product tags | products:read | สินค้าและคลัง › แท็ก |
| `/customers` | ลูกค้าและโปรโมชั่น › ลูกค้า · list, history, block, wallet support | customers:read | ลูกค้า › รายชื่อลูกค้า |
| `/coupons` | ลูกค้าและโปรโมชั่น › คูปองส่วนลด · code rules, dates, usage | coupons:read | การตลาด › คูปองส่วนลด |
| `/promotions` | ลูกค้าและโปรโมชั่น › โปรโมชัน · automatic discounts and targeting | promotions:read | การตลาด › โปรโมชัน |
| `/tickets` | ฝ่ายสนับสนุน › ตั๋วสนับสนุน · ticket list, status, staff handling | tickets:read | ลูกค้า › ข้อความลูกค้า |
| `/analytics` | วิเคราะห์และรายงาน › Analytics · trend and breakdown views | reports:read | การเงิน › แนวโน้มยอดขาย |
| `/reports` | วิเคราะห์และรายงาน › รายงาน · management reporting entry and exports | reports:read | การเงิน › รายงานและส่งออก |
| `/reports/customer-sales` | วิเคราะห์และรายงาน › ยอดซื้อรายคน · customer sales detail/export | reports:read | การเงิน › ยอดซื้อตามลูกค้า; linked from ลูกค้า |
| `/reports/slow-stock` | วิเคราะห์และรายงาน › สินค้าค้างสต๊อก · slow-stock report | reports:read | สินค้าและคลัง › สินค้าขายช้า |
| `/staff` | การดูแลระบบ › พนักงาน · employee lifecycle, roles and reset controls | staff:read | ตั้งค่า › ทีมและสิทธิ์ |
| `/audit` | การดูแลระบบ › Audit Log · admin action history | audit:read | ตั้งค่า › ประวัติการทำรายการ |
| `/pdpa` | การดูแลระบบ › คำขอ PDPA · privacy requests and gated actions | pdpa:read | ลูกค้า › คำขอข้อมูลส่วนบุคคล; cross-link from ตั้งค่า |
| `/faq` | การดูแลระบบ › คำถามที่พบบ่อย · storefront FAQ editor | settings:read | จัดการหน้าร้าน › คำถามที่พบบ่อย |
| `/trust-badges` | การดูแลระบบ › ป้ายความน่าเชื่อถือ · homepage trust copy | settings:read | จัดการหน้าร้าน › ข้อความสร้างความน่าเชื่อถือ |
| `/promo-banner` | การดูแลระบบ › แบนเนอร์โปรโมชัน · promotional placement and visual | settings:read | จัดการหน้าร้าน › แบนเนอร์โปรโมชัน; linked from การตลาด |
| `/product-frames` | การดูแลระบบ › กรอบรูปสินค้า · decorative card frames | settings:read | จัดการหน้าร้าน › กรอบรูปสินค้า |
| `/og-share` | การดูแลระบบ › รูปแชร์ลิงก์ (OG) · link-preview image and text | settings:read | จัดการหน้าร้าน › รูปและข้อความเมื่อแชร์ลิงก์ |
| `/settings` | การดูแลระบบ › ตั้งค่า · nine tabs | settings:read plus per-action permissions | See settings mapping |
| `/patch-notes` | การดูแลระบบ › บันทึกแพตช์ · release history | settings:read | ตั้งค่า › บันทึกการอัปเดต |
| `/dev-seed` | Hidden developer-only sample data entry point | Development + existing guards | Preserve dev-only exclusion |

There are 27 menu destinations including the flag-gated entry. The endpoint appendix distinguishes implemented methods and registry entries.

### Settings panels and controls

| Existing route/panel | Existing capability | Proposed owner |
|---|---|---|
| `?tab=store` | Store identity and contact settings | ตั้งค่า › ข้อมูลร้าน |
| `?tab=vat` | VAT configuration and tax-document related controls | ตั้งค่า › ภาษีและเอกสาร |
| `?tab=payment` → ManualTransferSettings | Receiving account and transfer instructions; candidate adds instant top-up option | ตั้งค่า › ช่องทางรับเงิน › โอนธนาคาร |
| `?tab=payment` → PaymentSettings + Slip2GoProbeCard | Payment options and Slip2Go verification/account probe | ตั้งค่า › ช่องทางรับเงิน › ตรวจสลิป; provider diagnostics disclosed on demand |
| `?tab=email` | Mail configuration/status and legacy SMTP controls; actual delivery is env-configured Resend | ตั้งค่า › อีเมล › สถานะการส่ง |
| `?tab=security` | Account/security settings and password-change panel | ตั้งค่า › ความปลอดภัย; self-service via account menu |
| `?tab=notifications` | Notifications, integration settings and Discord test | ตั้งค่า › การแจ้งเตือน |
| `?tab=announcement` | Announcements, enable/disable and display content | จัดการหน้าร้าน › แถบประกาศ |
| `?tab=banner` | Homepage hero/banner content and slides | จัดการหน้าร้าน › แบนเนอร์หน้าแรก |
| `?tab=appearance` | Storefront theme and movement controls | จัดการหน้าร้าน › รูปลักษณ์ร้าน |
| Standalone FAQ, trust badges, promo banner, product frames, sharing | Individual storefront settings routes above | จัดการหน้าร้าน |
| Tax invoice settings endpoint | Tax document configuration support | ตั้งค่า › ภาษีและเอกสาร; confirm actual editor and permissions before integration |

Keep old tab deep links. Route bookmarks to the same content with working return links. Preserve panel-level save behavior. Existing header save only reaches mounted registered panels; banner and email need their own actions. Use visible save scope and local feedback in implementation.

### Capabilities, gates and findability

| Area | Finding | Decision |
|---|---|---|
| Money and fulfillment | Reconciliation combines order delivery recovery, money exceptions and email failures | One owning queue per incident type; link to the same record from other workspaces |
| Reporting | Overview, analytics and reports all expose sales concepts; “ยอดขาย” may be read as cash receipts | Overview uses an actionable summary. Finance owns definitions, period and exports |
| Inventory | Products and inventory both start stock tasks; “stock” can stand for a stored number or eligible deliverable records | One variant detail with distinct eligibility count and nominal stock. Show action wherever staff enter |
| Promotions | Discount rules, hero images, announcement strip and promo placement can all look like “promotion” | Marketing owns offer rules. Storefront owns placement and copy |
| Support | ตั๋วสนับสนุน and a separate customer workspace conceal the link between a message and an order | Customer inbox owns conversation. Orders link to the existing thread when available |
| Settings | SMTP status/controls imply a sending route that the documented runtime never uses | Keep operational visibility and authorized diagnostics; review legacy controls with owner |
| Roles | Some pages use a broad visual shell role and nav gates can differ from API permissions | Determine visible navigation from authenticated permissions and handler capability. Independently verify server denial, field masking and action guards |
| Reserved features | Registry has historical unbuilt method entries such as gateway verify, tier change and old staff action paths | Keep design inventory entries as reserved. Map real replacement handlers where present |
| PIX-I05 | `NK_DELIVERY_TEMPLATES` defaults off. Template APIs return FEATURE_DISABLED, template stock mode is rejected, and controls remain unavailable | Keep disabled. Preserve raw/structured/bulk stock |
| Dev seed | Production route blocked by dev-only condition | Keep out of workspaces and search |
| Payment toggles | Slip/account settings and provider mode affect available checks; instant top-up is candidate configuration, with manual queue fallback | Surface connected/disabled state to authorized admins with plain Thai explanations; retain backend enforcement |
| Storefront/integration toggles | Announcements, hero/banner, appearance, storefront content visibility, VAT and notification settings affect their corresponding surfaces | Treat as existing config, with local preview and save boundaries. Runtime values require an authorized environment check |
| Role and data access | Six built-in admin roles. Customer-facing identity, wallet and support sessions are separate. API registry includes narrower export/reveal/refund/block/publish/delete/PDPA actions | Use real server permissions and actual handler predicates. Keep password-change, sessions, 2FA and personal data masking intact |

## Workflow and backend reuse

All API paths below are under `/api/v1`. The appendix enumerates actual exported methods and the declared permission registry for both local revisions. Scope decisions must be tested against handler guards as part of engineering handoff.

| Workflow | Existing reuse | Design and integration notes |
|---|---|---|
| Start of shift | `admin/dashboard`, `admin/orders`, `admin/reconciliation`, `admin/inventory`, `admin/tickets`; candidate unread handler | Show role-scoped current queues. Use Bangkok date boundaries for historical metrics |
| Find order | `admin/orders`, `admin/orders/search`, `admin/orders/[id]` | Filter by customer/order within server policy; show distinct payment and delivery badges |
| Check payment | Existing verify-payment, payment slip verification and signed viewing flow where available | Existing payment/receiver/replay checks own the verdict; keep operator assertion visible as a claim |
| First delivery | Existing assign-code/manual fulfillment plus reconciliation rerun when appropriate | Show eligible stock or explicit reason. A first delivery can consume an available code. Reconciliation retries use existing guarded recovery |
| Send again | `admin/orders/[id]/delivery` and `resend-email` with their existing independent permissions | Preview who receives it. Resend reuses original delivery. An existing delivery view may expose credentials only under the dedicated gate |
| Refund | `admin/orders/[id]/refund` | Show exact amount, destination, changes to order/delivery, reason, and return to recorded event |
| Product and pricing | `admin/products`, product ID, duplicate, publish, import, `variants/[id]`, `pricing/bulk`, categories, tags | Preserve publication and destructive guards. Persist selling price and candidate cost fields on supported path |
| Stock | `admin/inventory`, variant codes, code reveal/void, `stock/record`, `stock/bulk`, `stock/bulk-void`, `reports/slow-stock` | Availability must come from fulfillment eligibility. Confirm holds and product modes. Do not equate row count with available quantity |
| Finance | Existing dashboard, analytics and sales reports; candidate `reports/financials.ts` plus date range, revenue series, top-up, wallet and verification paths | Recognized sales include wallet-funded sales. Count supported external order receipts and verified deposits separately, then sum each once. Claims and historical unclassified amounts remain visible. Candidate profit uses historical snapshots and ex-VAT known-cost revenue |
| Credit and top-ups | `admin/topups`, top-up ID, customer detail/history and customer wallet routes | Separate deposits, spend, staff-granted credit and refund credit. Keep current/manual/auto handling and candidate release status explicit |
| Customer case | `admin/customers`, detail/history/block, `admin/tickets`, ticket ID, customer support/account paths; candidate reply notifications and unread counts | Make case → order and order → case traceable where relation exists. Keep reply, closure, and customer visibility rules |
| Marketing and store | Coupons, promotions, hero slides, announcement, upload and individual settings handlers | Keep content placement separate from discount rules. Preserve assets and existing storefront renderers |
| Settings and staff | Auth APIs, staff, audit log, settings routes and existing privacy request controls | Display current role and authorized surface. Preserve password change, audit, approval and masking semantics |
| Search and notifications | Reuse existing order, product, customer and support readers plus dashboard counts | Incrementally query authorized domains. Unified ranking and persisted seen state need decisions before implementation |

## Administrator design system

| Token or pattern | Proposal |
|---|---|
| Surfaces | Warm cream canvas `#F8F5EF`, pale cream nav `#F2EBE0`, paper card `#FFFDFA`, border `#E8DFD3` |
| Text and actions | Cocoa `#30251F`, secondary `#695D53`, primary button cocoa `#3B2A23`, accent text `#9B461B`, restrained orange selected surface `#F4DFCD` |
| Typography | Anuphan 400–700, 15 px default, 12–14 px secondary labels, 19 px section heading, 34 px page heading. Tabular currency and counters |
| Shape and density | 8 px controls, 12 px surfaces, low-shadow base layer. 222 px desktop rail, 66 px collapsed rail. Keep Thai labels whole and allow one horizontal table scroll in tight layouts |
| Status | Text always present. Green confirmed, orange review, red blocked, blue actionable, neutral historical. Separate payment and delivery badges |
| Hierarchy | Sidebar chooses business area. Local tabs scope current work. Breadcrumbs identify deep records. Primary action appears beside the current state |
| Interaction | Keyboard focus and native modal behavior. Confirm consequences for send, resend, refund and closing. Show action result with record history and status |
| Brand | Existing mascot as a compact sidebar mark. Dark cocoa surfaces only for high-emphasis controls. No decorative customer-store artwork |
| Responsive | Desktop expanded nav; tablet rail and overlay at narrow widths. At 820 px stacks work queue and finance. Tables scroll independently |
| Acceptance to verify | Contrast across implementation states, keyboard operation, accessible naming, screen reader announcements, 200% zoom and Thai wrapping. Automated prototype runs cover core paths only |

## Decisions for creative approval

1. Default to work that can be acted on today. Range controls change financial summaries while queues explicitly reflect current work.
2. Distinguish financial provenance from operational status. An order can be recorded as paid while an independent receipt is unverified; wallet spend does not add cash again.
3. Show why a delivery is blocked and which variant needs attention. Include permission-aware handoff text when an employee cannot open inventory.
4. Display cost coverage near gross profit. Historical cost gaps remain visible. The product list uses indicative price-minus-cost, while finance uses known-cost historical lines.
5. Put services and site settings at the end of the sidebar. Preserve contextual entry points and bookmarks.
6. Make role switching a prototype review control. Production continues to display the signed-in employee and effective permissions.
7. Keep existing product and customer storefront design out of this initiative.

## Genuine missing business capabilities to scope separately

| Capability | Evidence and decision needed |
|---|---|
| Persistent daily closing | Requires close records, evidence, ownership, outstanding-item carry-forward and rules for corrections/reopening. Prototype demonstrates intent |
| Independent bank settlement reconciliation | Uploaded slips and provider verdicts give order-level evidence. Statement ingestion and durable bank-to-ledger matching need a separate decision |
| Net profit and fees | Candidate aggregation reports unavailable fees and unknown procurement recovery. Need verified fee/recovery data before adding net-profit figures |
| Historical cost coverage | Earlier lines can lack snapshots. An audited backfill policy needs sources; never assume zero cost or overwrite historical values from today’s catalogue |
| Queue ownership and escalation | A shared sense of pending work needs agreement on assignees, reminders and escalation. Current queues and notification surfaces can be reorganized first |
| Durable cross-workspace search and notification inbox | Existing readers can serve an initial search; permission-aware omnibox ranking, reliable unread/seen history and aggregation need implementation decisions |
| Supported stock eligibility contract | Per-variant available count must reflect the real assignment rules at request time. If no reusable read model exists, add a read contract and reconcile against fulfillment outcomes |
| Customer-to-supplier operational handoff | Candidate adds customer/admin replies and unread alerts. Confirm whether supplier conversations, escalation, and delivery notification are separate needs before promising a supplier inbox |

Labels, menu consolidation, contextual links, status explanations, and review dialogs are UX changes that can reuse current capabilities.

## Phased implementation proposal for Freebuff

| Phase | Work | Exit criteria |
|---|---|---|
| 0 · Approval | Review prototype, run first-time staff study, confirm Thai terms and queue owners | Staff discover workspaces and explain critical decisions using browser only |
| 1 · Shell and route compatibility | Role-driven nav, breadcrumbs, existing pages, bookmark continuity and accessibility | Permission checks and old deep links pass for all six roles; PIX-I05 stays off |
| 2 · Orders and inventory | Read-only exception views first, then point approved controls at existing handlers | Linked blocked order → exact variant; available count and permissions match actual fulfillment; first delivery and resend separately validated |
| 3 · Finance and customer work | Integrate approved candidate features after release status is confirmed; adopt shared date definitions; add support entry points | Cash and sales reconcile against known synthetic cases, including wallet spend, legacy claims, refunds and missing costs |
| 4 · New business capabilities | Scope closing, provenance and ownership separately | Owner approves data model, authorization, audit and rollback before transactional implementation |

### Evidence basis

- `src/lib/adminNav.ts`, `src/types/auth.ts`, `src/lib/featureFlags.ts`, `src/app/management`, `src/app/api/v1` at the baseline and verified candidate branch.
- `docs/admin-manual-th.md`, `docs/review/admin-ui-2.0-report.md`, project `Doc/11-admin.md`, and the provided operational notes.
- The 2.0 design report and historical manual describe their own snapshots. Where they diverge from the local route tree, use the revision-specific inventory.


