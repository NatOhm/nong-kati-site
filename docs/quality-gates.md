# Quality Gates — Nong-Kati

คู่มือรวม quality gates ทั้งหมดของโปรเจกต์: แต่ละ gate **enforce อะไร**, **อยู่ไฟล์ไหน**, **รันยังไง** และ **แก้อย่างไรเมื่อแดง**

> ทุก gate ถูกทดสอบด้วย negative control แล้ว (ฉีด violation ปลอมเข้าไป → ต้องแดงทันที) และ scanner ของ gate ที่รันบน browser มี control ในตัว self-verify ทุกครั้งที่รัน

---

## ภาพรวม

| #     | Gate                                                  | ไฟล์ test                          | ตัวรัน               | CI job                 |
| ----- | ----------------------------------------------------- | ---------------------------------- | -------------------- | ---------------------- |
| BIZ-OPS-01 | Business Operations Update 01 — Bangkok-time ranges, immutable cost snapshot / gross profit, unknown cost never zero, one verified bank reference across order + top-up | `tests/business-operations-01.test.ts` | `npm test` (vitest) | Unit Tests |
| R1–R6 | Design-token / duplicate-ID (static source scan)      | `tests/design-token-gates.test.ts` | `npm test` (vitest)  | Unit Tests             |
| CU    | Colour utilities resolve — ทุกคลาสสี (`bg-*` / `text-*` / `border-*` …) ใน `src/` ต้อง compile ออกมาเป็น CSS จริง ผ่่าน Tailwind config ของโปรเจกต์; คลาสที่ตาย (`bg-jade-600`, `bg-overlay`, `bg-surface-raised`) ทำให้ suite แดงทันที | `tests/colour-utilities-resolve.test.ts` | `npm test` (vitest) | Unit Tests |
| SHELL-G | Admin shell geometry — 232 / 64 / 256 / 60 / 24 / 16 ต้องมีเจ้าของเดียวใน `[data-admin]` (tokens.css); `w-64` / `w-16` / `h-14` ใน AdminShell·AdminSidebar·AdminTopBar ทำให้ suite แดงทันที · accent ramp และ motion duration ถูก pin ใน scope เดียวกัน เพื่อไม่ให้ Appearance ของหน้าร้านเปลี่ยนหน้าตาแอดมิน | `tests/admin-shell-geometry.test.ts` | `npm test` (vitest) | Unit Tests |
| LIST-SURFACE | T02 data-table primitives — `DataTable` ต้องมีชื่อเข้าถึงได้, `colgroup` ที่กำหนดความกว้างคอลัมน์จริง, scroll อยู่ในกรอบ (ไม่ดันหน้า), และ four states ต้องไม่ถูกยุบเป็นประโยคเดียว: loading / empty / not-loaded / error · retry มีเฉพาะ error · density toggle เก็บค่าและประกาศ `aria-pressed` | `tests/admin-list-surface.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| DRAWER-A11Y | Admin mobile drawer — `role="dialog" aria-modal` ต้องทำงานจริง: focus เข้า drawer ตอนเปิด, `Tab`/`Shift+Tab` วนใน drawer, `Escape` ปิด, focus กลับไปที่ปุ่มที่เปิด, และ `body` ถูกล็อกการเลื่อนตลอดเวลาที่เปิด (คืนค่าเดิมเมื่อปิด/ถอด) · ก่อนหน้านี้ Tab หลุดออกไปหลังจอ และหน้าหลังจอเลื่อนตามนิ้ว | `tests/admin-drawer-a11y.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| OPERATIONAL-SURFACE | T05 operational primitives — `StatusBanner` ต้องประกาศ role (error = alert, อื่น ๆ = status) และ retry มีเฉพาะเมื่อมี handler · `SummaryTile`/`ConversationMessage` เป็น presentation ล้วน · `OrderDetailWorkspace` ต้องเป็น `role="dialog"` ที่ Escape ปิดได้, ปุ่มยืนยัน/ส่งซ้ำ/เปิดเผยโค้ด/คืนเงิน ต้องปรากฏตามสถานะเดิมเท่านั้น และห้ามเพิ่ม action ใหม่ | `tests/admin-operational-surface.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| VISUAL-EDITOR | T04 visual-editor primitives — `PreviewFrame` ต้องประกาศว่าเป็น `ใช้งานจริง` / `ยังไม่บันทึก` / `ตัวอย่าง` (พรีวิวห้ามดูเหมือนของจริงโดยไม่บอก), `EditorSaveButton` ต้องเปลี่ยนข้อความตาม phase และกดไม่ได้ตอน saving/ไม่พร้อมบันทึก, `EditorFeedback` ต้องเป็น alert เมื่อบันทึกพลาด (มี retry) และเป็น status เมื่อเป็นหมายเหตุขอบเขต, `ImageField` ต้องส่งไฟล์ให้หน้าเป็นเจ้าของ upload และซ่อนปุ่มลบเมื่อไม่มีรูป, `EnableField` เป็น `role="switch"` ที่ประกาศสถานะและกดไม่ได้ตอน disabled | `tests/admin-visual-editor.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| REPORT-SURFACE | T06 report/analytics primitives — `MoneyValue` ต้องเป็น tabular และไม่ตัดบรรทัด โดย `null` = “ไม่มีข้อมูล” (—) ไม่ใช่ ฿0.00 ขณะที่ 0 ที่วัดได้ยังเป็น ฿0.00 · monthly summary 3 คอลัมน์ที่ 768 และ 5 ที่ 1280 (5 คอลัมน์ที่ 768 ทำให้ค่าเงินตัดบรรทัด) · `PeriodTabs` ประกาศช่วงที่เลือกด้วย `aria-pressed` · `BarChart` อยู่ในกรอบ scroll ของตัวเองและมีชื่อเข้าถึงได้ · `ReportCard` เป็นเจ้าของหัวข้อ/คำอธิบาย/footer | `tests/admin-report-surface.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| AUTH-SURFACE | T07 authentication presentation — ฟอร์มเข้าสู่ระบบ/ยืนยันตัวตน/ตั้งค่า 2FA ต้องมี label จริง (ไม่ใช่ aria-label ลอย), error เป็น `role="alert"` ที่ผูกกับฟอร์ม, ปุ่มแสดงรหัสผ่านประกาศ `aria-pressed`, และทุกขั้นใช้ปุ่มสูง 44px; ขั้นตอนเดิม (credentials → 2FA / ตั้งค่าครั้งแรก) และการเริ่มใหม่เมื่อ challenge หมดอายุต้องไม่เปลี่ยน | `tests/admin-auth-surface.test.tsx` | `npm test` + `tmp/admin-ui-capture/batch6.mjs` | Unit + Browser |
| SETTINGS-SCOPE | T03/B05 settings navigation และขอบเขตการบันทึก — `?tab=` ต้องสะท้อนส่วนที่เปิดและ Back กลับได้, ตัวเลือกส่วนเป็นแถวเต็มความกว้างก่อน `lg`, ปุ่มหัวหน้าชื่อส่วนที่บันทึก, และเซกชันที่อ่านไม่ได้ (403) ต้องแสดง "ไม่มีสิทธิ์" แทนฟอร์มว่างและต้องไม่ลงทะเบียน saver | `tests/admin-settings-navigation.test.tsx` | `npm test` + `tmp/admin-ui-capture/batch6.mjs` | Unit + Browser |
| FRAME-PREVIEW | PF-R05 preview theme independence — `ProductFrame` ที่ได้ `themeOverride` ต้องใช้สีพื้นหลัง และโลโก้เพลตของธีมนั้นจริง (ไม่ใช่ `dark:` ของหน้าแอดมิน) ขณะที่เส้นทางหน้าร้านที่ไม่มี override ยังใช้คู่ `light … dark:` เพื่อกันสีกระพริบก่อน hydration; overlay ต้องเป็นไฟล์ของธีมที่พรีวิว | `tests/admin-product-frame-preview-theme.test.tsx` | `npm test` | Unit Tests |
| STOREFRONT-STAGE | Immersive Storefront 02 — environment tokens (`--stage-*`) ต้องเป็นสีฉากแบบ fix ไม่ผูกกับ `--accent-ramp-*`/`peach`/`coral` (D1) และ scope เฉพาะ `.storefront-stage` · ชั้นตกแต่งต้อง paint อย่างเดียว ห้ามทิ้ง `transform`/`will-change` บนบรรพบุรุษของ fixed chrome และ `mascot-poke` ต้องไม่มี fill ที่ค้าง transform · navbar `data-nav-surface="stage"` มาจาก layout ไม่ใช่การย้าย DOM · easter egg: ไม่มีเสียง/ที่เก็บสถานะ/คะแนน, `aria-hidden` บนรอยเท้า, greeting mount เฉพาะตอนแสดง, ปุ่มมีชื่อและลดการเคลื่อนไหวตาม preference | `tests/storefront-stage.test.ts` | `npm test` (vitest) | Unit Tests |
| NK2-NIGHT | Movie Night parity (2026-12-04) — ทุกพื้นผิวที่ถือข้อความจริงต้องมีคู่กลางคืน: แถบ header ที่เคยเป็นครีม literal ต้องอ่าน `--bg-nav`, ตัวอักษร GT-03/04/09/10 ต้องถูก re-ink, step card + platform, product stage/title/meta/wishlist, FAQ card และโทเคนหมึกของร้าน (ยกเว้น `--nk-text-promo` ที่อยู่บนงานศิลป์สีชมพู) · แถบความน่าเชื่อถือบนมือถือต้องไม่ถูก clamp | `tests/theme-parity-movie-night.test.ts` | `npm test` (vitest) | Unit Tests |
| TYPE-NK2 | Approved typography (2026-12-03) — Playpen Sans Thai 600–700 + Anuphan 400–700 ต้องเป็น self-hosted woff2 ที่ sha256 ตรงแพ็กเกจ, `@font-face` ครั้งเดียวต่อ font family พร้อม SIL OFL, และ `.nk-type` ต้อง scope เฉพาะ shell ของหน้าร้าน (แอดมินยัง Mitr + Noto) · บทบาท: hero/steps/categories/CTA = Playpen, product/price/body = Anuphan (มี ฿ fallback) · สี CTA: golden-orange `#421f17` ink, strawberry-pink `#381b14` ink ตาม token ที่ตรวจแล้ว | `tests/typography-integration.test.ts` | `npm test` (vitest) | Unit Tests |
| CLS-FIRSTPAINT | Chrome ที่อยู่เหนือเนื้อหาต้องอยู่ใน first paint: ประกาศอ่านจากเซิร์ฟเวอร์ (`AnnouncementProvider`) และคำตอบคุกกี้ต้องเป็นคุกกี้ (`nk_cookie_consent`) ให้ layout ตัดสินว่าจะเรนเดอร์แบนเนอร์หรือไม่ — หลีกเลี่ยงการแทรก DOM หลัง hydration ที่ดันทั้งหน้า (CLS 0.15) | `tests/first-paint-cls.test.tsx` | `npm test` (vitest) | Unit Tests |
| NAV-BRAND | โลโก้หัวเว็บและท้ายเว็บเป็นงานศิลป์เดียวกัน (30 พ.ย. 2569) — `NavBrandMark` ต้องเรนเดอร์ `mascot-base` (rev 3) แบบ `<picture>` AVIF/WebP ไม่ใช่ `HamsterFace`/`HamsterMascot` แบบ SVG อีก, การอัปโหลดของเจ้าของร้าน (`appearance.mascotUrl`) ต้องชนะและไม่ถูก transform ใด ๆ, ภาพที่ decode ไม่ได้ต้องถอยไป SVG ที่กล่องเดิม, `size={38}` ของท้ายเว็บต้อง pin ขนาดเดิมไว้ (PA-R03) ขณะที่หัวเว็บยังใช้ CSS 38/31px · footer ต้องเรียกคอมโพเนนต์เดียวกับหัวเว็บ ไม่ใช่ `SiteMascot` · (CR-01B) ขนาด 38/19 → 44/22 ที่ 390px และทั้งสามพื้นผิวใช้ `BrandLockup` เดียวกัน | `tests/nav-brand-mark.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| CR01 | CR-01 final visual direction (30 พ.ย. 2569) — ฮีโร่ 140/175/189px ที่ 320/360/390–430 พร้อม gutter 8px และ gap 4px ใน `.hero-grid` (desktop ยัง 364px), brand lockup เดียว (38/19 ใต้ 390, 44/22 ตั้งแต่ 390) ที่ header · drawer · footer ใช้ `BrandLockup`, C5 พาดหัวสติกเกอร์สองบรรทัด (โกโก้/สตรอว์เบอร์รี) ขอบครีม 4px + เงา, drawer shortcut 8 แอพจริงใน `.drawer-scroll`, category badge 40/48px ที่มุมขวาล่างโดยเฉพาะ count ที่กันที่ | `tests/cr01-final-direction.test.ts` | `npm test` (vitest) + `tmp/cr01/capture-final.mjs` | Unit + Browser |
| PV    | Slip provider verdicts ↔ route maps — every code the route maps is producible, every producible code has a status + message (a dead `SLIP_DELAYED` branch shipped silently for weeks) · ทุก verdict ที่แอดมินเห็นมีป้ายภาษาไทย (SC5) | `tests/slip-provider-code-coverage.test.ts` | `npm test` (vitest) | Unit Tests |
| MW    | Manual-transfer settings — เตือนชัดเจนเมื่อเลขบัญชีรับเงินของร้านว่าง (auto-verify ปฏิเสธทุกสลิปจนกว่าจะกรอก) · normalize เป็นชุดตัวเลขเดียวกับ route (ช่องว่าง/ขีด = ว่าง) | `tests/manual-transfer-account-warning.test.tsx` | `npm test` (vitest) | Unit Tests |
| SLIP-RECHECK | สลิปที่ธนาคารยังไม่พบต้องถูกตรวจซ้ำเอง (23 พ.ย. 2569) — BBL/GSB publish ช้า 2–3 นาที `SLIP_DELAYED` จึงเป็นคำตอบแรกปกติของสลิปจริง แต่ฝั่งเซิร์ฟเวอร์ไม่เคยลองซ้ำเลย (ปิดแท็บ = เงินค้างจนแอดมินเห็น) · `scheduleSlipRecheck()` ตั้ง timer 2.5 นาทีหลัง verdict และ sweep `internal/orders/slip-recheck` (ทุกรอบ 10 นาที) ตามเก็บ attempt ที่ timer หาย · ยืนยันผ่าน `confirmVerifiedSlip` ตัวเดียวกับ route ไม่ใช่ transaction ชุดที่สอง · ไม่มี schema change: `updatedAt` เป็น clock ของ backoff, `gatewayResponse.rechecks` นับครั้ง, ครบ 3 ครั้ง = attempt `failed` และหลุดจาก sweep · CAS บน `updatedAt` กัน timer กับ sweep จ่าย credit ซ้ำ · ไม่เรียก provider เมื่อออเดอร์ไม่ payable หรือไฟล์สลิปหาย · ปิดงานโดยไม่ยืนยันแจ้งแอดมินผ่าน `notifyPaymentPending` · resubmit พา `rechecks` เดิมไปต่อ ไม่รีเซ็ตเพดาน | `tests/slip-recheck.test.ts` | `npm test` (vitest) | Unit Tests |
| A     | Admin authz matrix (53 endpoints × no-auth + 6 roles) | `tests/admin-authz-matrix.test.ts` | `npm test`           | Unit Tests             |
| P     | PII masking (permission-scoped response)              | `tests/admin-pii-masking.test.ts`  | `npm test`           | Unit Tests             |
| W     | Coupon per-customer cap, wallet path (Serializable + P2034 retry) | `tests/wallet-coupon-race.test.ts` | `npm test` (vitest) | Unit Tests |
| W2    | Coupon cap guard on the real claim helper (over-cap throws, first-wins) | `tests/coupon-cap-race.test.ts` | `npm test` (vitest) | Unit Tests |
| C     | Concurrency (DB races — refresh CAS, lockout)         | `tests/admin-concurrency.test.ts`  | vitest + live server | Concurrency (DB races) |
| S1    | Admin auth-mutation CSRF (origin + double-submit)      | `tests/admin-csrf.test.ts`          | `npm test` (vitest)  | Unit Tests             |
| S2    | Webhook signature length-safe + production review fixes | `tests/security-fixes.test.ts`     | `npm test` (vitest)  | Unit Tests             |
| S3    | Secrets fail closed in every environment (no fallback literal), entropy floor, magic-link deliverability | `tests/security-remediations.test.ts` | `npm test` (vitest) | Unit Tests |
| S4    | Same-origin redirect sanitiser                        | `tests/safe-redirect.test.ts`       | `npm test` (vitest)  | Unit Tests             |
| I1    | Identity hardening (logout invalidation, atomic fail counters, PDPA persist) | `tests/identity-hardening.test.ts` | `npm test` (vitest) | Unit Tests             |
| I2    | Lockout / lockout-expiry boundaries                   | `tests/lockout-expiry.test.ts`     | `npm test` (vitest)  | Unit Tests             |
| PR    | Password reset — single-use token claim, revocation    | `tests/password-reset.test.ts`     | `npm test` (vitest)  | Unit Tests             |
| O1    | Phone OTP sign-in (pure logic, no DB/network)          | `tests/phone-otp.test.ts`          | `npm test` (vitest)  | Unit Tests             |
| M1    | Manual-transfer settings validator (incl. bank-QR URL allowlist) | `tests/manual-transfer-settings.test.ts` | `npm test` (vitest) | Unit Tests             |
| SA    | Staff audit hardening (crypto temp password, tx-scoped audit) | `tests/staff-audit-hardening.test.ts` | `npm test` (vitest) | Unit Tests             |
| X1    | JSON-LD XSS escaping                                  | `tests/jsonld-xss.test.ts`         | `npm test` (vitest)  | Unit Tests             |
| D1    | Client-doc drift — 20 gates over 4 docs               | `tests/client-docs-consistency.test.ts` | `npm test` (vitest) | doc-consistency        |
| F1    | E2E fixture images are real, complete, non-degenerate | `tests/test-fixture-images.test.ts` | `npm test` (vitest)  | Unit Tests             |
| CF    | Client-feedback round 2 (out-of-stock, CSP blob:, Slip2Go) | `tests/client-feedback-fixes.test.ts` | `npm test` (vitest) | Unit Tests             |
| Q1    | This inventory itself — every tests/ suite (`.test.ts` + `.test.tsx`) is documented, with no phantom entries | `tests/quality-gates-coverage.test.ts` | `npm test` (vitest) | Unit Tests             |
| RF    | Admin refund — authz, validation, atomic Refund+void+audit | `tests/admin-refund.test.ts`       | `npm test` (vitest)  | Unit Tests             |
| RL    | Customer resend-email cap (3/order/hour, no quota burn on a failed email match) | `tests/customer-resend-rate-limit.test.ts` | `npm test` (vitest) | Unit Tests |
| AR    | Admin resend-email — error contract (EMAIL_SEND_FAILED, not a transport string) | `tests/admin-resend-email.test.ts` | `npm test` (vitest) | Unit Tests |
| CE    | CI env secrets meet the minimums the code enforces | `tests/ci-env-secrets.test.ts`   | `npm test` (vitest)  | Unit Tests             |
| NB    | Navbar layout — nav keeps natural width, search yields (no one-glyph-per-line Thai) · G5/G6 popovers portaled + measured · G7 notification/coupon bell must not be hidden on phones (client feedback 2026-11-01: coupon codes were desktop-only) | `tests/navbar-layout-gates.test.ts` | `npm test` (vitest) | Unit Tests             |
| CK    | Combobox keyboard — arrow nav, aria-activedescendant, Enter fallthrough (WCAG 2.1.1) | `tests/combobox-keyboard.test.ts` | `npm test` (vitest) + `e2e/smoke.spec.ts` | Unit Tests + Browser Smoke |
| NV    | Admin sidebar IA — 17 items → 7 sections, narrow `dashboard:read`, route preservation | `tests/admin-nav-sections.test.ts` | `npm test` (vitest) | Unit Tests |
| A3    | Admin 3.0 workspace model — 8 workspaces in the accepted order, every `/management` page reachable, role pruning follows `ROLE_PERMISSIONS`, active state + menu search never offer a forbidden page | `tests/admin-3-workspaces.test.ts` | `npm test` (vitest) | Unit Tests |
| ST    | Stock ledger ⇄ counter — a clamp accounts for its overshoot, not one unit; real drift still fails | `tests/stock-reconcile.test.ts` | `npm test` (vitest) | Unit Tests |
| GV    | Database guard — an `available` GiftCode must belong to a variant; proven by applying the migration to a probe table | `tests/giftcode-available-invariant.test.ts` | **`Concurrency (MariaDB)` CI job** — the suite skips without a loopback `DATABASE_URL`, and the `test` job has none, so until 2026-11-19 it skipped everywhere | Concurrency (MariaDB) |
| IO    | Inventory `orphans` block — both counts, masked rows, 200-row cap, `(อ่านไม่ได้)` fallback | `tests/inventory-orphans.test.ts` | `npm test` (vitest) | Unit Tests |
| DR    | Detached-code retire on a REAL MariaDB — status/audit/no-stock read back in SQL, attached void still moves stock | `tests/retire-detached-integration.test.ts` | **`Concurrency (MariaDB)` CI job** (same step as GV, which asserts 7 executed / 0 skipped); locally `DATABASE_URL=mysql://…@127.0.0.1/… npx vitest run tests/retire-detached-integration.test.ts` | Concurrency (MariaDB) |
| HM    | Production health monitor — idle reap vs unexpected restart, alert threshold, CLI flag mapping, workflow wiring | `tests/prod-health-monitor.test.ts` | `npm test` (vitest) | Unit Tests + Production Health Monitor |
| CC    | Coupon cap under REAL concurrency (8 simultaneous claims) | `tests/coupon-cap-concurrency.test.ts` | vitest + live server | **(ยังไม่ต่อ CI — ดูหัวข้อข้างล่าง)** |
| TA    | Training deliverable — page restates no manual fact, beats match SRT, no cue overlap | `tests/admin-training-artifacts.test.ts` | `npm test` (vitest) | Unit Tests |
| RH    | Restock-account how-to — every staff-facing claim pinned to the route/dialog/role matrix | `tests/admin-restock-howto.test.ts` | `npm test` (vitest) | Unit Tests |
| EX    | Unpaid-order expiry sweep — CAS safety, batching, no stock side effects, cron-route gating | `tests/order-expiry-sweep.test.ts` | `npm test` (vitest) | Unit Tests |
| CSO   | Stock-aware catalog — availability leads every sort, available-only filter, slice of one global order | `tests/catalog-stock-ordering.test.ts` | `npm test` (vitest) | Unit Tests |
| PP    | Pricing persistence — coupon/VAT allocation, preview parity, promotion snapshots; seven-blocker coverage (VAT satang allocation across lines, snapshot sums reconcile to order totals) | `tests/pricing-persistence.test.ts` | `npm test` (vitest) | Unit Tests |
| PS    | Promotion percent/fixed discounts, timing/scope/minimum-spend, and no coupon stacking; coupon-only checkout remains available | `tests/promotion-stacking.test.ts` | `npm test` (vitest) | Unit Tests |
| VD    | VAT inclusive display, disabled state, configurable rate | `tests/vat-display.test.ts` | `npm test` (vitest) | Unit Tests |
| VW    | VAT settings write path — ค่าที่ผิดต้องได้ 400 พร้อมชื่อ field ไม่ใช่ถูกแทนด้วย 7 เงียบ ๆ (ก่อน 3 พ.ย.: `rate` ที่ไม่ใช่เลขบวกกลายเป็น 7 และ `enabled` เป็น `=== true` → ส่ง `"true"`/`"7"` มาแล้ว VAT ถูกปิดหรือกลับมาเป็น 7% ด้วยสถานะ 200) | `tests/vat-settings.test.ts` | `npm test` (vitest) | Unit Tests |
| RL2   | Rate-limit rule table — checkout reads (`orders/preview`, `orders/vat`) ต้องมี bucket ของตัวเอง 60/min ไม่ให้ share กับ rule สร้างออเดอร์ 10/min (มิฉะนั้น preview ที่ยิงทุกครั้งที่แก้ตะกร้าจะทำให้ `POST /orders` จริงโดน 429 กลาง checkout — คว่ำโดย Browser Smoke gate) + rule เฉพาะต้องอยู่ เหนือ rule รวม ในตาราง เพราะ prefix match เจอตัวแรกก่อน | `tests/rate-limit-rules.test.ts` | `npm test` (vitest) | Unit Tests |
| FV    | Vendored webfonts — ห้าม import `next/font/google` ใน `src/` (build ต้องไม่ fetch ฟอนต์จาก CDN ตอน build — เคสจริง: next/font พังบน CI runner 2 ใน 3 builds จน Browser Smoke แดงทั้งที่โค้ดปกติ) · ทุก `url()` ใน `fonts.css` ต้องชี้ไฟล์ woff2 จริงใน `public/fonts/` (wOF2 magic ครบ — ไฟล์หาย = ข้อความไทยเป็นสี่เหลี่ยม) · ตัวแปร `--font-mitr`/`--font-noto-sans-thai-looped`/`--font-jetbrains-mono` ยังถูกนิยามใน `fonts.css` (เดิม next/font ฉีดผ่าน `<html>` className) | `tests/font-vendoring.test.ts` | `npm test` (vitest) | Unit Tests |
| IU    | Admin image upload 5 MB byte limit, dimensions, and pixel-area limits | `tests/image-upload-validation.test.ts` | `npm test` (vitest) | Unit Tests |
| SK    | Slip2Go account-info probe (no-purchase connectivity check) — raw-secret scheme first, Bearer fallback only on auth rejection, no fetch when unconfigured, secret never in any result | `tests/slip-account-info.test.ts` | `npm test` (vitest) | Unit Tests |
| DS    | Discord webhook is environment-only; legacy DB value is ignored; one-click test probe (`sendTestDiscordMessage`) reports the truth — ไม่ config → ไม่ fetch, Discord ปฏิเสธ → คืน status จริง, เน็ตตาย → UNREACHABLE, ไม่ leak URL | `tests/discord-secret-config.test.ts` | `npm test` (vitest) | Unit Tests |
| TU    | Top-up Discord ping (พบการเติมเงินเข้าระบบ, 27 ต.ค.) — เติมเครดิตบวก → `notifyTopUp` ยิง 1 ครั้งหลัง commit พร้อม email/ยอด/คงเหลือจริง · หักเครดิต (ลบ) เงียบ · credit ถูกปฏิเสธ เงียบ — ปิดการเติมเงินที่หายไปจาก Discord โดยไม่มีใครสังเกต | `tests/topup-notify.test.ts` | `npm test` (vitest) | Unit Tests |
| TDE   | Top-up embed payload จริงบน wire (พบการเติมเงินเข้าระบบ) — title สีเขียว fields ยอดเติม/คงเหลือตรง · webhook มาจาก env เท่านั้น (ค่า poison ไม่ใช่ Discord = ไม่ fetch) · Discord ตาย → resolve ไม่ reject | `tests/topup-discord-notify.test.ts` | `npm test` (vitest) | Unit Tests |
| TW    | Wallet-payment Discord visibility (fix 27 ต.ค.) — pay-wallet จ่ายสำเร็จ → `notifyPaymentConfirmed` + `notifyStockAlertsForVariants` (null variantId ถูก filter) ครั้งเดียวหลัง commit · ทุก failure path (no session / insufficient / stock hole) เงียบ + pin ชื่อ embed ตาม Torishop (พบการซื้อสินค้า / สินค้าหมดแล้ว, สต๊อกใกล้หมด คงเดิม) · post-commit ทั้งบล็อกมี guard เดียว: lookup พังหลัง commit ยังตอบ 200 (ไม่เช่นนั้น UI จะพาลูกค้าไปจ่าย PromptPay ซ้ำ) | `tests/pay-wallet-notify.test.ts` | `npm test` (vitest) | Unit Tests |
| NSA   | Post-commit stock policy delegation (fix 28 ต.ค.) — `notifyStockAlertsForVariants` เป็นเจ้าของ policy เดียว: stock 0 → 🚫 สินค้าหมดแล้ว, stock ต่ำกว่าเท่า threshold → ⚠️ สต๊อกใกล้หมด, เหนือ threshold → ไม่ยิง · threshold อ่านจาก SiteSetting (default 5) · findMany reject → resolve ไม่ reject (slip-verify / verify-payment / omise await ได้หลัง commit โดยไม่ต้อง try) · empty/all-null → ไม่ query | `tests/notify-stock-alerts.test.ts` | `npm test` (vitest) | Unit Tests |
| OMW   | Omise webhook wiring + LD-10 (fix 28 ต.ค.) — charge.complete ผ่าน route จริง → `notifyStockAlertsForVariants` เรียกครั้งเดียวพร้อม variant ids ที่ dedupe/filter แล้ว + findMany เดียวมาจาก helper (ไม่มี inline query ใน route) · stock query reject → helper swallow → ยัง 200 · helper reject เอง → ยัง 200 (LD-10 ไม่พึ่งสัญญา no-throw) | `tests/omise-webhook-wiring.test.ts` | `npm test` (vitest) | Unit Tests |
| SI    | Store contact settings persist a configurable HTTPS LINE URL | `tests/store-info-settings.test.ts` | `npm test` (vitest) | Unit Tests |
| PN    | Customer promotion alerts include discount, conditions, expiry, description, and item links | `tests/promotion-notifications.test.ts` | `npm test` (vitest) | Unit Tests |
| RP    | Recommended catalog includes only active, admin-featured products | `tests/recommended-products.test.ts` | `npm test` (vitest) | Unit Tests |
| GC    | Stored accounts + manual assignment to an order — audited reveal, atomic void, masked list; declared-vs-built route ratchet | `tests/admin-stored-accounts.test.ts` | `npm test` (vitest) | Unit Tests |
| FP    | Forced password change — never looks like a permissions problem; layout redirect cannot loop | `tests/admin-forced-password-change.test.ts` | `npm test` (vitest) | Unit Tests |
| AUTH05 | Live role permissions — effective perms derive from the live AdminUser role, not the sign-in snapshot, so the role label, sidebar and API agree after a permission-map change | `tests/admin-live-permissions.test.ts` | `npm test` (vitest) | Unit Tests |
| FR    | FAQ rich-text answers — allowlisted tags only, hardened links, browser block markup normalized to line breaks | `tests/faq-richtext.test.ts` | `npm test` (vitest) | Unit Tests |
| FQ    | FAQ section visibility toggle — flag `enabled` ใน `SiteSetting['faq']` (row เดิมที่ไม่มี flag = ยังแสดง, ปิด/เปิดได้โดยไม่ลบคำถามที่บันทึกไว้, PUT เปลี่ยนเฉพาะ visibility ต้องบันทึกได้แม้ item list ว่าง) | `tests/faq-settings.test.ts` | `npm test` (vitest) | Unit Tests |
| TB    | Trust badges (ส่วน "ทำไมต้อง Nong-Kati?") — flag `enabled` + หัวข้อ + รายการป้ายใน `SiteSetting['trustBadges']` (row เดิม/JSON พัง = ใช้ชุดเริ่มต้น, icon ที่ไม่รู้จัก fallback เป็น shield แทนการลบป้าย, toggle/หัวข้อต้องรอดแม้ payload ไม่มี item ที่ใช้ได้, cap 8 ป้าย) | `tests/trust-badges.test.ts` | `npm test` (vitest) | Unit Tests |
| PB    | Promo banner settings (D16) — `SiteSetting['promoBanner']` ปิดเป็นค่าเริ่มต้น, ข้อความถูก trim/clamp และเป็น plain text, ปลายทาง CTA รับเฉพาะ path ภายในหรือ http(s) (ปฏิเสธ `//host`, `javascript:`, `data:`), เปิดโดยไม่มีหัวข้อ = ไม่แสดงอะไรเลย | `tests/promo-banner-settings.test.ts` | `npm test` (vitest) | Unit Tests |
| PF1   | Product-frame overlay assets (P1) — 40 ไฟล์ lossless WebP ที่อนุมัติแล้วใน `public/brand-frames/` ต้องมีจริง หนักเท่าที่ registry ระบุ (รวม 750,404 ไบต์), เป็นสี่เหลี่ยมจัตุรัสมี alpha, ชื่อไฟล์มี SHA-256 ของตัวเอง, ไม่มี PNG/มาสเตอร์ 1254px หลุดเข้า `public/`, `srcset` มี 5 ความกว้างเรียงจากเล็กไปใหญ่ และ fallback = 256 px | `tests/product-frames.test.ts` | `npm test` (vitest) | Unit Tests |
| PF2   | Product-frame settings + campaign scheduling (P4) — `SiteSetting['productFrames']` ปิดเป็นค่าเริ่มต้น, parse ไม่ throw, ปฏิเสธ preset ที่ไม่รู้จัก/เวลาเริ่มหลังสิ้นสุด/ช่วงเวลาทับกัน, เก็บเวลาเป็น UTC แต่กรอกเป็นวันที่ไทย (+07:00, วันสิ้นสุดรวมวันนั้น), ช่วงเวลาเป็น [start, end) และไม่ค้างบนแคมเปญที่หมดแล้ว, ธีมที่เลือกเฉพาะสินค้าชนะแคมเปญ และสวิตช์ปิดหลักชนะทุก override · สินค้าจะใส่กรอบได้เมื่อแอดมินยืนยันว่าเป็นโลโก้เท่านั้น | `tests/product-frame-settings.test.ts` | `npm test` (vitest) | Unit Tests |
| OG    | Weblink card + รายละเอียดตอนแชร์ — ข้อความการ์ด OG / `og:title` / `og:description` ใน `SiteSetting['ogShare']` (row เดิม/JSON พัง/field ว่าง = ใช้ชุดที่เคย hardcode, cap ตามลิมิต meta, ทุก consumer ต่อผ่าน lib ตัวเดียว) + `Product.shortDescription` ที่ admin แก้ได้ (create/update/list API ครบ, sanitize + cap 160) | `tests/og-share-settings.test.ts` | `npm test` (vitest) | Unit Tests |
| ON    | Order-number allocation — numbering จากเลขสูงสุดของปีปัจจุบัน (ไม่ใช่ `COUNT(*)`) เพราะ row ถูกลบไป 1 อัน = count ตามจริงไม่ทัน → insert ซ้ำ → Postgres abort tx → เดิม retry ใน tx เดิมได้ 25P02 ทุกครั้ง = checkout 500 ทุกลูกค้า | `tests/order-numbering.test.ts` | `npm test` (vitest) | Unit Tests |
| BK    | Bulk account-paste — counter นับเท่ากับที่ route แยกจริง (CRLF / NBSP blank-run / บล็อกในบัญชีเดียว) และ raw error code ห้ามหลุดถึงจอ (NO_VARIANTS → ข้อความไทย) | `tests/bulk-stock-records.test.ts` | `npm test` (vitest) | Unit Tests |
| VR    | Variant reconcile by id ใน PUT admin/products — สินค้าที่มี gift codes บันทึกได้ไม่ชน FK (ไม่มี deleteMany), ตัวเลือกไม่ถูกสร้างซ้ำทุกครั้งที่เซฟ, StockMove นับตาม variant id + `/search?category=` ค้นทั้ง subtree และ chip นับเฉพาะสินค้า active | `tests/product-variant-reconcile.test.ts` | `npm test` (vitest) | Unit Tests |
| PMS   | การ์ดโอนเงินในขั้นชำระเงิน (render จริง) — การ์ดบัญชีร้าน/QR ขึ้นตามที่ตั้งค่า, ไม่มีบัญชี = ไม่มีการ์ด, wallet โผล่เฉพาะมียอด, กดเลือกวิธีจ่ายแล้ว `onChange` ยิงค่าถูก | `tests/PaymentMethodSelector.test.tsx` | `npm test` (vitest) | Unit Tests |
| SUP   | แผงอัปสลิปหลังลูกค้าโอน (render จริง) — โหมดตรวจอัตโนมัติ + fallback ไปแอดมิน, นับ request จริงเพื่อไม่ให้อัปซ้ำเมื่อเซิร์ฟเวอร์เก็บภาพแล้ว, ห้ามโชว์รหัส error ดิบ, แสดงโค้ดที่ได้ทันทีเมื่อยืนยันผ่าน, สลิปที่ธนาคารขึ้นช้าได้ปุ่มตรวจสลิปอีกครั้ง (ซ่อนช่องอัปโหลดเฉพาะกรณีนั้น) และสลิปที่ถูกปฏิเสธด้วยเหตุอื่นยังอัปโหลดไฟล์ใหม่ได้ | `tests/SlipUploadPanel.test.tsx` | `npm test` (vitest) | Unit Tests |
| AB    | แถบประกาศหน้าแรก — ขึ้นเมื่อแอดมินเปิด (ไม่ล็อกซ่อนค้างจาก render แรก) และไม่ขึ้นเมื่อปิด | `tests/announcement-bar.test.tsx` | `npm test` (vitest) | Unit Tests |
| CARTCLR | `clearCart()` ต้องเขียนลง storage ทันทีที่เรียกคืน (ไม่รอ effect) — เส้นทางจ่าย QR สำเร็จเรียก `clearCart()` แล้วตั้ง `window.location.href` ใน tick เดียวกัน ถ้าการเขียนรอ commit เอกสารจะถูก unload ก่อน ทำให้ตะกร้ายังมีสินค้าที่ซื้อแล้ว (เคส `mobile-payment-flow` ที่ล้มสลับ viewport) | `tests/cart-clear-persistence.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| DFT   | `useDeleteFlow` — ลบที่ค้างต้อง timeout เป็นข้อความ retry และปลดล็อก dialog, reject ทางเน็ตได้ข้อความเดียวกัน, คำปฏิเสธจากเซิร์ฟเวอร์คงเลขออเดอร์ไว้โชว์ | `tests/delete-flow-timeout.test.tsx` | `npm test` (vitest) | Unit Tests |
| PVT   | สวิตช์เปิด/ปิดแพ็กเกจในตัวแก้ไขสินค้า — กดแล้วพลิก และ PUT ส่ง `isActive: true` พร้อม variant id เดิม (แก้ในที่ ไม่ลบแล้วสร้างใหม่) | `tests/product-variant-toggle.test.tsx` | `npm test` (vitest) | Unit Tests |
| MT    | แผงโอนเงินแมนนวล render จริง — บัญชีที่โหลดมาต้องถูกเซฟกลับครบทุกช่อง, ค่าที่แก้ในฟอร์มชนะค่าที่โหลด, เซฟที่ถูกปฏิเสธต้องเห็น error และห้ามขึ้น "บันทึกแล้ว" | `tests/manual-transfer-form.test.tsx` | `npm test` (vitest) | Unit Tests |
| SCD   | Slip confirmation ต้องแยก unique violation ของ `slipVerifiedRef` ออกจาก constraint อื่น (coupon/redemption/outbox) — เดิมข้อความ `Unique constraint` ใด ๆ กลายเป็น `duplicate_slip` แล้วบอกลูกค้าที่ธนาคารยืนยันเงินแล้วว่า "สลิปนี้ยืนยันออเดอร์อื่นไปแล้ว" โดยไม่เขียน reconciliation · **และ unique ที่ระบุชื่อ index ไม่ได้ต้องไม่ถูกตีความเป็น `duplicate_slip`** — park + เปิด `slip_confirm_unresolved_unique` · และ success code ของ Slip2Go (200000/200200) ที่ payload หาย/มาแบบ non-200 ต้องเป็น `UPSTREAM_ERROR` ไม่ใช่ "สลิปไม่ถูกต้อง" | `tests/slip-confirm-duplicate-classification.test.ts` | `npm test` (vitest) | Unit Tests |
| BRAND | ทะเบียนภาพประกอบ raster ที่อนุมัติแล้ว — ทุกไฟล์อยู่ใต้ `public/brand/`, ชื่อไฟล์มี SHA-256 นำหน้า, ไบต์/ขนาด/ฟอร์แมตตรงกับทะเบียน, มี AVIF+WebP ความกว้างเดียวกัน, ไม่มี PNG (และไม่มี master) หลุดเข้า public | `tests/brand-assets.test.ts` | `npm test` (vitest) | Unit Tests |
| MART  | `MascotArt` — AVIF/WebP `<picture>` + ขนาด intrinsic กัน layout shift, โหลดรูปไม่ขึ้นต้องถอยไป SVG เดิมในกล่องเดิม, mascot ที่แอดมินอัปโหลดยังชนะทุกกรณี, และภาพเป็น decorative (aria-hidden) | `tests/mascot-art-fallback.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| E1    | Disabled-state affordance (WCAG 1.4.1)                | `e2e/disabled-state.spec.ts`       | `npm run test:e2e`   | (local/preview)        |
| E2    | No hardcoded white in dark mode                       | `e2e/no-hardcoded-white.spec.ts`   | `npm run test:e2e`   | (local/preview)        |
| E3    | Duplicate DOM ids (ทั้งไซต์ผ่าน sitemap)              | `e2e/duplicate-ids.spec.ts`        | `npm run test:e2e`   | (local/preview)        |
| E4    | Text contrast ≥ 4.5:1 (WCAG 1.4.3)                    | `e2e/contrast.spec.ts`             | `npm run test:e2e`   | (local/preview)        |
| E5    | Touch targets 44px + stats consistency                | `e2e/touch-targets.spec.ts`        | `npm run test:e2e`   | (local/preview)        |
| E6    | Admin refund + resend controls on the order detail modal | `e2e/order-refund-resend.spec.ts` | `npm run test:e2e`   | **Browser Smoke** (run ใน CI ด้วย) |
| E7    | Admin order search / customer history / delivery reveal — masked vs full PII, cancel-path, allowed + denied roles | `e2e/admin-search-history-reveal.spec.ts` | `npm run test:e2e` | **Browser Smoke** (run ใน CI ด้วย) |
| RT    | Payment red-team (24 พ.ย. 2569) — ยิงจากฝั่งผู้โจมตี: ยอดเพี้ยนทุกทิศ (8.99/9.01/`0x09`/`1e1`/`9,00`/`๙.๐๐`/ติดลบ/หาย), ผู้รับผิดบัญชีหรือหน้ากากผิดความยาว, การฟอกคำปฏิเสธผ่าน fallback, replayed payload, request ที่สองที่ซื้อเปล่า, MIME polyglot — ล็อกทั้งด่านที่ต้องผ่านและด่านที่ห้ามผ่าน | `tests/payment-redteam.test.ts` | `npm test` (vitest) | Unit Tests |
| SF    | Slip flow — auto-verify dispatch (Slip2Go→SlipOK fallback), เก็บหลักฐานสลิป before check, ping แอดมินเมื่อต้องตรวจเอง + entry-point boundaries (30 ต.ค.): bad token 403 ก่อนเรียก provider, order ไม่ payable 409, duplicate `200501`→422, JSON body เกิน 5 MB → 413, evidence write พัง = ยังตรวจต่อ + `slipStored:false`, ไม่ได้ตั้งบัญชีร้าน = **ปฏิเสธ auto-verify** 503 `RECEIVER_UNCONFIGURED` + เก็บหลักฐาน/ping แอดมิน (fail-closed 21 พ.ย.: ไม่มีบัญชีให้เทียบ = ไม่มีใครตรวจผู้รับ) · 24 พ.ย. 2569: provider ตอบสำเร็จแต่**ไม่มีบัญชีผู้รับที่เทียบได้** (ทั้ง `receiverAccount: null` และหน้ากากที่ไม่มีตัวเลขเลย เช่น `xxx-x-xxxx-x`) = 502 `RECEIVER_MISSING` ห้ามยืนยัน — เดิม `checkReceiverMatch` ตีความว่า «ไม่ผิดอะไรให้เทียบ» จึงปล่อยผ่าน และ `checkReceiver` ฝั่งธนาคารพิสูจน์แล้วว่าไม่ทำงาน (ส่งบัญชีผิดก็ได้ `200200`) ⇒ สลิปที่จ่ายเข้าบัญชีใครก็ได้จะยืนยันออเดอร์ | `tests/slip-flow.test.ts` | `npm test` (vitest) | Unit Tests             |
| MC    | Manual confirmation reference — one bank transfer can settle ONE order: the admin confirm sends the reference printed on the slip, it is written to `PaymentAttempt.slipVerifiedRef` (the same unique index the provider path uses) inside the confirmation transaction, and a reference another order holds is refused 409 `BANK_REF_ALREADY_USED`; retry by the same order is idempotent, NFKC/full-width spellings fold onto one value, and nothing beyond presentation is merged. Concurrent confirmations are proved on real MariaDB (index decides, exactly one winner) · 30 พ.ย. 2569 | `tests/manual-confirmation.test.ts` | `npm test` (vitest); concurrent/duplicate proof on real MariaDB via `npm run test:db` | Unit Tests |
| RV    | Slip receiver enforcement (28 ต.ค.) — ยอดตรงแต่บัญชีผู้รับไม่ใช่ร้าน ห้าม auto-confirm/ปล่อยโค้ด: `checkReceiver` bank-side (`200401`→`RECEIVER_MISMATCH`) + local trailing-4 guard (ตอนนี้อยู่ใน `receiverPolicy.ts` ที่ route เรียกหลัง provider สำเร็จ), ออเดอร์ค้างจ่าย+สลิปอยู่คิวมือ · `slipVerifiedBy` บันทึก provider จริง (`slip2go:auto`/`slipok:auto`) ทั้ง confirm และ recovery path | `tests/slip2go-receiver.test.ts` | `npm test` (vitest) | Unit Tests             |
| RCV   | Receiver policy ที่เดียว (30 ต.ค.) — `src/lib/payment/receiverPolicy.ts` เป็นเจ้าของกฎ "บัญชีไหนร้านรับ" (normalize digits + resolve บัญชีร้าน + เทียบ trailing-4): ร้านไม่ได้ตั้งค่า = `slip-verify` ปฏิเสธ auto-verify และ park สลิปให้แอดมิน (fail-closed 21 พ.ย.) · หน้ากากสั้นกว่า 4 หลัก = ข้าม (และตั้งแต่ 24 พ.ย. 2569 การยืนยันไม่ใช้ทางนั้นแล้ว: flow ปฏิเสธ `RECEIVER_MISSING` ก่อนถึงกฎนี้ เมื่อฝั่งสลิปเทียบไม่ได้) · **บัญชีร้านที่ได้ต่ำกว่า 4 หลักถือว่า «ยังไม่ได้ตั้งค่า»** (fail-closed — เดิม `12` นับว่า «ตั้งแล้ว» แต่กฎเทียบข้ามทั้งเส้นเพราะสั้นกว่า 4 หลัก) · หน้ากากคือไม้บรรทัด (23 พ.ย. 2569): เทียบตำแหน่งต่อตำแหน่ง — mask หนึ่งตัวซ่อนหนึ่งหลัก หลักที่มองเห็นต้องตรงกับหลักของร้านในช่องเดียวกัน และความยาวต้องเท่า (เดิมเดา prefix/suffix ทำให้บัญชีอื่นที่บังเอิญมีเลขชุดเดียวกันผ่านได้) · ไม่ตรงชัดเจน = `RECEIVER_MISMATCH` เฉพาะ last-4 ใน detail (เลขเต็มห้ามเข้า log) | `tests/receiver-policy.test.ts` | `npm test` (vitest) | Unit Tests             |
| SLIP-TX | การยืนยันสลิปต้องรอดจาก transaction หมดอายุ (5 พ.ย. 2569) — P2028 บนออเดอร์ NK-2026-000183 ทำให้ธนาคารตอบ OK แต่ลูกค้าได้ 500 และออเดอร์ค้าง `pending_payment` · ตอนนี้ 30s/10s + retry 1 ครั้ง และมี suite ที่ **จำลอง transaction หมดอายุจริง** (ทำงานบน draft แล้วทิ้ง ไม่ commit) โดยไม่แตะ timeout ของ production: R1 retry กู้ได้ → 200 `confirmed`, provider ถูกเรียกครั้งเดียว, attempt บันทึกครั้งเดียว; R2 retry หมด → 200 `pending_manual_fulfilment` (ไม่ใช่ 500) และ park ออเดอร์; R3 park พังด้วย → 500 `RECONCILIATION_REQUIRED` + reconciliation row และไม่มี state ค้าง; R4 error ที่ไม่ใช่ P2028/P2034 ต้องไม่ถูก retry | `tests/slip-verify-tx-retry.test.ts` | `npm test` (vitest) | Unit Tests |
| CLAMP | สต็อกติดลบต้องไม่ลบของที่แอดมินเพิ่งเติม (6 พ.ย. 2569) — `fulfilOrder` ลดสต็อกแล้วปัดเป็น 0 ด้วย `update` เปล่า ๆ ซึ่งเป็นคนละ statement กัน: ถ้าแอดมินเติมสต็อก (เช่น 10) commit ระหว่างสองคำสั่ง ค่า 10 ถูกเขียนทับเป็น 0 และของที่เติมหายเงียบ ๆ (StockMove บันทึก `stockAfter: 0`) · ตอนนี้ปัดด้วย `updateMany ... where stock < 0` และมี suite ที่ fake DB เคารพ `where` เหมือน Postgres: C1 สต็อก 0 สั่ง 2 → จบที่ 0; C2 เติม 10 ระหว่างกลาง → ต้องเหลือ 10; C3 สต็อก 5 สั่ง 2 → เหลือ 3 และไม่แตะ clamp | `tests/fulfilment-stock-clamp.test.ts` | `npm test` (vitest) | Unit Tests |
| RECENT | ชีตค้นหาบนมือถือ (6 พ.ย. 2569) — ปุ่ม ค้นหา ในแท็บล่างเปิดชีตเต็มจอ (ยกเลิก · คำแนะนำสด · ชิปหมวดหมู่จาก `/api/v1/categories` · ดูล่าสุด) แทนการพาไปหน้า /search · "ดูล่าสุด" เก็บใน localStorage (`nk-recent-products`) ผ่าน `withRecent`: ใหม่สุดอยู่หน้า, เปิดซ้ำย้ายไปหน้าโดยไม่ซ้ำ, เก็บไม่เกิน 8 · `readRecentProducts` กัน JSON เสีย/ไม่มี window และ `rememberProduct` กลืน private mode/quota — ของพังใน storage ต้องไม่ทำให้ชีตพัง | `tests/recently-viewed.test.ts` | `npm test` (vitest) | Unit Tests |
| SITE-URL | ลิงก์ที่ส่งให้ลูกค้ามีเจ้าของเดียว (6 พ.ย. 2569) — ที่อยู่ออเดอร์ถูกประกอบสองที่ และพังคนละแบบ: `lib/fulfilment.ts` fail-closed (production โยนเมื่อไม่มี `NEXT_PUBLIC_SITE_URL`) แต่ `src/api/orderLookup.ts` ซึ่งเป็นเส้นทาง "ส่งเมลซ้ำ" ตกไปที่ `?? 'http://localhost:3000'` → production อาจส่งลิงก์ออเดอร์ที่ชี้เข้าเครื่องลูกค้าเอง · ตอนนี้ย้ายมา `src/lib/siteUrl.ts` ที่เดียว และทั้งสองเส้นทางต้องโยนก่อนแตะอีเมล/outbox ในโหมด production | `tests/site-url.test.ts` | `npm test` (vitest) | Unit Tests |
| PHONE-MENU | เมนูบัญชีบนมือถือต้องเปิด/ปิดถูกต้อง (6 พ.ย. 2569) — ปุ่มบัญชีของแอดมินในแท็บล่างเปิด chooser (เข้าแดชบอร์ด / โปรไฟล์ผู้ดูแล) เมนูที่เปิดค้างไว้จะทับเนื้อหาหลังผู้ใช้กดไปหน้าอื่น และ `aria-expanded` ที่ไม่ตรงคือaccessibility ที่พังเงียบ ๆ · เทสต์ jsdom ยึดสี่ข้อ: ปิดตอน mount, เปิดด้วยการแตะครั้งเดียว, ปิดเมื่อ pathname เปลี่ยน, และไม่มีแท็บล่างใน /management | `tests/mobile-bottom-nav-menu.test.tsx` | `npm test` (vitest) | Unit Tests |
| VS    | Inventory shelf panel (21 ต.ค. 2569) — `POST /stock/bulk` รับ `variantId` pin ได้ (unknown variant = 400 ห้าม fallback เงียบ ๆ) + round-robin เดิมไม่เปลี่ยน · `GET /admin/inventory` คืน `variants[]` ครบทุกตัว (additive — field เดิมครบ) · PIX-I01: เพิ่ม field availability และ endpoint ยังต้องมี `inventory:read` (401/403 ไม่คืน pending demand) | `tests/inventory-variants-shelf.test.ts` | `npm test` (vitest) | Unit Tests |
| AV    | Stock availability read-model (PIX-I01) — แยก nominal / ready / base sellable, pending unpaid demand เป็น **ประมาณการ** (clamp ที่ 0, ไม่เขียนอะไรเลย), ยอดรวมคือผลบวกของ min ต่อแพ็กเกจ ไม่ใช่ min ของผลรวม, และข้อความไทยบอกว่าไม่ใช่การจอง | `tests/availability.test.ts` | `npm test` (vitest) | Unit Tests |
| HD    | Pending unpaid-demand projection (PIX-I01) — query เดียวแบบ groupBy, เฉพาะ `pending_payment`, `createdAt > cutoff` แบบ strict จาก payment timeout ตัวเดียวกับ `createOrderInner` (parity กับ checkout), ข้ามบรรทัด detached, ไม่มี id = ไม่ query | `tests/holds.test.ts` | `npm test` (vitest) | Unit Tests |
| QP    | Quick product writes (PIX-I02) — `PATCH /admin/products/:id` เป็น partial ที่ **ไม่ลบ** แพ็กเกจที่ไม่ได้ส่งมา (ต่างจาก PUT โดยตั้งใจ) และ `expectedUpdatedAt` เป็น compare-and-swap ⇒ แก้พร้อมกันสองคนได้ 200 หนึ่ง 409 หนึ่ง ไม่มี lost update · `POST /products/:id/duplicate` คัดลอกเฉพาะโครงสร้าง: สต๊อก 0, ไม่มี GiftCode/CodeUploadBatch/StockMove/InventorySnapshot, `isActive:false`, `sku:null`, slug `-copy` · SKU ซ้ำ = 409 `SKU_TAKEN` (pre-check + P2002) ไม่ใช่ 500 · `DELETE` ต้องมี `products:delete` (D1) | `tests/product-quick-writes.test.ts` + `tests/db/product-quick-writes.test.ts` | `npm test` (vitest) · `npm run test:db` | Unit Tests + Concurrency (MariaDB) |
| IR    | Quick inventory writes (PIX-I03) — `POST /admin/inventory` เติมแบบ atomic และปัดเศษติดลบด้วย `updateMany … where stock < amount` (restock ที่เกิดระหว่างสองคำสั่งไม่ถูกเขียนทับเป็น 0) · `POST /stock/bulk` และ `POST /stock/record` ใช้ `inventory:upload` ร่วมกับการเติมมือ (products:write เดี่ยว ๆ = 403) · preview คืน **ตัวอย่างที่ปิดบังบนเซิร์ฟเวอร์** ไม่มี plaintext เลย · `stockAfter` มาจากค่าที่ write คืน ไม่ใช่ค่าที่อ่านมาก่อน · caps 1 MiB / 5 000 รายการ / 4 000 ตัวอักษร / 100 บรรทัด · single record: เลือกสินค้า+แพ็กเกจชัดเจน, raw หรือ structured (ข้อความเดียวกัน), destination ตามช่องทาง, duplicate = no-op, stale `expectedStock` = 409 · `PATCH /inventory/codes/:id` ไม่ trim ข้อความเดิม และ `expectedUpdatedAt` เป็น CAS (409 `STALE_CODE`) | `tests/inventory-quick-writes.test.ts` + `tests/db/inventory-quick-writes.test.ts` | `npm test` (vitest) · `npm run test:db` | Unit Tests + Concurrency (MariaDB) |
| DT-CORE | Delivery-template core (PIX-I05) — `fld_` + 12 base-36 คีย์ที่เซิร์ฟเวอร์สร้างและคงที่ข้ามเวอร์ชัน · strict body: `value`/`defaultValue`/`example`/`sample`/`secret`, `values` ระดับบน และ `{{…}}` ถูกปฏิเสธไม่ใช่ถูกตัดทิ้ง · ชนิดช่องเปลี่ยนไม่ได้แม้ลบแล้วเพิ่มใหม่ · เพดาน 20 ช่อง / 60 ตัวอักษรชื่อช่อง / 500 ค่า / 2 000 หมายเหตุ / 16 KiB canonical JSON · ONED golden = 186 ตัวอักษร / 378 byte / 8 บรรทัด และ property test ยืนยัน `renderTemplateRecord` เท่ากับ `composeStructuredRecord` ทุกไบต์ · credential screen เป็นคำเตือน (miss ที่ไม่มีป้ายกำกับถูกบันทึกว่าเป็น miss) | `tests/delivery-template.test.ts` | `npm test` (vitest) | Unit Tests |
| DT-PERM | Delivery-template permissions (PIX-I05-D5) — `templates:read`/`templates:write` มีเฉพาะ `super_admin` + `catalogue_manager` · P-1 ทุก role ที่มี `inventory:upload` อ่านเทมเพลตได้ · P-2 write ต้องมี read + upload · P-3 ไม่ได้ reveal/export เพิ่ม · P-4 `products:write` เดี่ยว ๆ ไม่ให้สิทธิ์เทมเพลต · P-5 stock route ยังใช้ `inventory:upload` · ไม่มี `templates:publish`/`templates:reveal` | `tests/delivery-template-permissions.test.ts` | `npm test` (vitest) | Unit Tests |
| DT-FLAG | Delivery templates ปิดฟีเจอร์ = baseline (PIX-I05-D10) — flag ไม่ตั้ง = ปิด · template routes ตอบ 404 `FEATURE_DISABLED` หลัง 401/403 · `mode:"template"` ตอบ 400 ก่อนอ่านตารางเทมเพลต · raw/structured ไม่ถูก intercept · 401/403 ยังซื่อสัตย์เมื่อ flag ปิด | `tests/delivery-template-flags.test.ts` | `npm test` (vitest) | Unit Tests |
| DT-QA | Template mode ใน Quick Add (PIX-I05-D) — ตัวเลือกเทมเพลตปรากฏเฉพาะเมื่อเซิร์ฟเวอร์อนุญาต · preview ส่งเวอร์ชันที่ pin ไว้ · เวอร์ชันใหม่ถูก **รายงาน** พร้อมปุ่มโหลดใหม่ (ไม่แทนที่เอง) และคงค่าตาม key · เทมเพลตถูกเก็บถาวร = 409, ค่าทุกช่องยังอยู่, ทางออกคือปุ่ม "บันทึกเป็นข้อความอิสระ" ที่ยก header/labels/values ไป structured | `tests/delivery-template-quick-add.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| DT-PAGE | หน้าเทมเพลต (PIX-I05 AC-01/AC-05) — เก็บถาวรต้องยืนยันก่อน PATCH และการยกเลิกไม่เขียนอะไรเลย · แก้ทั้งขอบเขต/ชื่อและเนื้อหา = **คำขอเดียว** ไปที่ `/versions` พร้อม `assignment` (ไม่มี PATCH แยก การเปลี่ยนขอบเขตจึงไม่ค้างได้) · หัวข้อที่เอ่ยถึงแพ็กเกจอื่นของสินค้าเดียวกันขึ้นคำเตือน | `tests/delivery-templates-page.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| QAAN  | Save & Add Another (PIX-I04) — เคลียร์ข้อความบัญชี **หลังเซิร์ฟเวอร์ยืนยัน `added === 1` เท่านั้น** · HTTP 200 ที่ `added: 0` (duplicate/no-op) ไม่ถือว่าบันทึกสำเร็จ: ข้อความยังอยู่และไดอะล็อกไม่ปิด · validation, stale 409 และ network error คง draft ไว้ทั้งหมด · คงสินค้า แพ็กเกจ ช่องทางส่งมอบ header และหมายเหตุที่ใช้ซ้ำได้ · ป้องกันกดซ้ำด้วย single-flight (สองคลิกใน tick เดียว = หนึ่ง request) · header/notes อย่างเดียวส่งไม่ได้ | `tests/quick-add-another.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| ROWQ  | Quick actions + phone cards (PIX-I04) — ปุ่ม More ต่อแถวเป็นเมนูจริง (`aria-haspopup="menu"`, Arrow ขึ้น/ลง, Escape ปิดและคืน focus) และเลือกแล้วทำงานครั้งเดียว · ที่ viewport < 1024px (lg) หน้า products/inventory เรนเดอร์ **การ์ด** พร้อมตัวเลขรายแพ็กเกจ (สต๊อกที่กรอก / พร้อมส่ง / ประมาณ) และไม่มี `<table>` เลย ขณะที่ md ขึ้นไปยังเป็นตารางเดิม · คำอธิบายสต๊อกยาว ๆ เป็น `<details>` ที่เปิดได้ | `tests/admin-quick-actions.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| DRC   | Delivery-record composer (PIX-I03) — structured entry เป็น **ตัวประกอบข้อความ** ไม่ใช่รูปแบบเก็บที่สอง: `label : value` ต่อบรรทัด, header ก่อน, หมายเหตุท้าย, คงช่องว่างภายในค่า ⇒ paste ข้อความเดียวกันได้ byte ตรงกัน · destination ตามช่องทาง (email/URL/username/code/text) · package-prefix conflict ถูกปฏิเสธ ไม่ให้ชื่อแพ็กเกจซ้ำสองที่ · caps นับเป็น byte UTF-8 (ภาษาไทย 3 byte/ตัว) และปฏิเสธ control character ที่ไม่ใช่ `\n`/`\t` · ข้อความ error เป็นภาษาไทย ไม่ปล่อยรหัสดิบขึ้นจอ | `tests/delivery-record.test.ts` | `npm test` (vitest) | Unit Tests |
| BV    | Bulk-void + batchId correlation (22 ต.ค. 2569) — paste ทุก plan สร้าง batch + stamp ลง codes/StockMove/audit · `POST /stock/bulk-void` CAS เฉพาะ available, stock ไม่ติดลบ, idempotent, tx เดียว · `GET /admin/inventory` คืน `refId` (additive) ให้ chip ในตารางประวัติ | `tests/inventory-bulk-void.test.ts` | `npm test` (vitest) | Unit Tests |
| DM    | Dashboard money scope — panel "รายได้เดือนนี้" ต้องเป็นยอดเดือนนี้ไม่ใช่ all-time · PromptPay share หาจาก method name (ไม่ใช่ `[0]` ที่ DB คืน wallet ก่อน) · store ว่าง = 0% ไม่ใช่ NaN% | `tests/dashboard-month-scope.test.ts` | `npm test` (vitest) | Unit Tests |
| OS    | Order-status labels — คำสถานะออเดอร์ภาษาไทยมีที่เดียว `src/lib/orderStatus.ts` ( reconciliation เคยพิมพ์ "ยืนยันการชำระ/รอส่งมอบมือ" ขณะที่หน้าอื่นพิมพ์ "ชำระแล้ว/รอส่งโค้ด" ) · หน้า management ห้ามประกาศ label ไทยของ status ที่รู้จักเอง (allowlist เฉพาะแผนกที่เป็นคนละ domain: audit actions / gift-code / PDPA / top-ups) · ทุกหน้า badge ต้อง import lib ตัวเดียวกัน | `tests/order-status-labels.test.ts` | `npm test` (vitest) | Unit Tests |
| CP    | Catalog purge (สินค้า/หมวด hard delete) — guard สองตัวกันของมีค่า: in-flight order (`pending_payment`/`payment_confirmed`/`pending_manual_fulfilment` — แก้ 6 พ.ย. 2569: ลิสต์เดิมมี `paid`/`fulfilling` ซึ่งไม่มีโค้ดไหนเขียนจริง และขาด `payment_confirmed` ทำให้ออเดอร์ที่ **จ่ายเงินแล้วแต่ยังไม่ได้รับโค้ด** ไม่บล็อกการ purge) ต้องบล็อก ไม่งั้นดึง variant ออกจากใต้ออเดอร์ที่กำลังส่ง + reserved/delivered code ที่ไม่มี `orderId` อ้างอิงต้องบล็อก · เมื่อผ่าน guard ต้องลบ catalog ทั้งก้อน โดย **DETACH ประวัติแทนการลบ** (migration `20261025150000_nullable_catalog_variant_links` ทำให้ `OrderItem.variantId`/`GiftCode.variantId` nullable): order items + delivered codes โดน set variantId=null ไม่ใช่ลบ — เทสต์จับ regression ที่ playtest 25 ต.ค. เจอว่าโค้ดเดิมลบ order line ทิ้งจนออเดอร์ว่าง (หน้าคำสั่งซื้อโชว์ 0 รายการ) · unsold codes/upload batches ลบก่อน `product.delete` ไม่ชน FK · **Order แม่ไม่ถูกลบ** — ประวัติออเดอร์/ยอดขายรอดเพราะ snapshot อยู่ที่ OrderItem + dashboard group by `productNameTh` · audit row (`catalog.product_purge`) เดินใน tx เดียวกัน | `tests/catalog-purge.test.ts` | `npm test` (vitest) | Unit Tests |
| OV    | Order velocity caps (audit #1, 26 ต.ค.) — `POST /api/v1/orders` บังคับ `_order_velocity_email` 20/24h + `_order_velocity_ip` 30/24h ที่เคยมีในตาราง rule แต่ไม่มีใครเรียก (checkout ไม่มีเพดานต่อวัน มีแค่ burst 10/min) · email บีบ lowercase กัน case-variant bypass · empty email ไม่เข้า bucket ร่วม · **SECURITY 26 ต.ค.: email bucket นับเฉพาะ order ที่สร้างสำเร็จ** (pre-check แบบ read-only ไม่ increment) — ถ้านับ attempts คนร้ายล็อกอีเมลเหยื่อ 24 ชม. ด้วย POST เสีย ๆ 21 ครั้งโดยไม่ต้องสร้างออเดอร์เลย · IP bucket ยังนับทุก attempt (key = ตัวเอง ไม่มีคนที่สามให้ poison) | `tests/order-velocity.test.ts` | `npm test` (vitest) | Unit Tests |
| SR    | Slip evidence retention (audit #3, 26 ต.ค.) — `internal/settings/slip-retention` ลบเฉพาะ `slip:*` ที่ `updatedAt` เกิน 30 วัน (รูป base64 หลาย MB โตไม่รู้จบใน `SiteSetting` + เลขบัญชีธนาคารใน scope PDPA) · auth fail-closed: ไม่ตั้ง `NK_CRON_SECRET` = 503, token ผิด = 401 · เรียกผ่าน GitHub cron วันละครั้ง | `tests/slip-retention.test.ts` | `npm test` (vitest) | Unit Tests |
| CT    | Constant-time compare ตัวเดียว (audit #5, 26 ต.ค.) — `constantTimeEquals` แทน shim 4 จุด (orders/expire, promotions/expire, email-outbox/drain, jwt signature) · length mismatch = false ก่อน, UTF-8 semantics ตรง `===` ทั้ง ASCII/ไทย | `tests/constant-time-equals.test.ts` | `npm test` (vitest) | Unit Tests |
| SB    | server.js Infisical boot decisions (audit #7, 26 ต.ค.) — wired/skip เมื่อไม่มี credential, base URL ตัด trailing slash + default `prod`, panel override ชนะเสมอ (`=== undefined` ไม่ใช่ falsy — ค่า `""` นับว่าตั้งแล้ว), row ไม่มี `secretKey` ถูกข้ามไม่ใช่ crash · แยกเป็น `server-bootstrap.js` ให้ test ได้โดยไม่แตะ network/exit | `tests/server-bootstrap.test.ts` | `npm test` (vitest) | Unit Tests |
| HC    | Housekeeping cron wiring (audit #2, 26 ต.ค.) — `prod-health-monitor.yml` ต้องมีทั้ง cron ทุก 10 นาที (expire ×2 + drain) และ cron รายวัน `17 3 * * *` (slip retention) · ครบทั้ง 4 endpoint พร้อม header `x-cron-token` · retention ต้องอยู่ ใน branch ของ `github.event.schedule` (ไม่งั้นสแกน settings table ทุก 10 นาที) · ไม่ตั้ง `NK_CRON_SECRET` = ต้อง `exit 1` + `::error` ดัง ๆ (บั๊กต้นเรื่องคือปิดเงียบ) | `tests/housekeeping-cron.test.ts` | `npm test` (vitest) | Unit Tests |
| BS    | Build stamp ต้องบอกของจริง (audit #1, 27 ต.ค.) — `.next/GIT_SHA` มาจา working tree ไม่ใช่ HEAD (ของจริง: `/api/v1/version` บอก `dbe8acd` แต่เสิร์ฟโค้ด `b057e55` เพราะ build ก่อน commit) · tree รก = stamp `<sha>-dirty` + เตือนดัง ๆ แต่ยัง exit 0 (คนยังแก้ของอยู่ ห้ามบล็อก build) · untracked file ก็นับ dirty (route ใหม่ที่ยังไม่ commit ก็เข้า build ได้) · ไม่มี `.next/BUILD_ID` = exit 1 | `tests/build-stamp.test.ts` | `npm test` (vitest) | Unit Tests |
| PCV   | Payment-surface contrast (1 พ.ย. 2569) — ลูกค้าแจ้ง "ฟอนต์กลืนกับพื้นการ์ดตอนจ่ายเงิน": หน้าจ่ายเงินใช้สีแบบติดธีมเดียว (`bg-peach-50`/`bg-peach-100` เป็นครีมเสมอ, `bg-jade-900/20` + `text-jade-200` เป็นเข้มเสมอ) แต่ `text-fg*` พลิกตามธีม → แถบวิธีชำระที่เลือกในโหมดมืด (ธีมเริ่มต้น) วัดได้ **1.00:1** คือมองไม่เห็น · P1/P2 สแกน `components/checkout`, `components/order`, `app/checkout` ห้ามมี fill/สีตัวอักษรแบบธีมเดียว (ต้องประกาศ `dark:` คู่ หรือใช้ `bg-surface-brand-subtle`) · P3 คำนวณคอนทราสต์จริงจาก `tokens.css` ทั้ง light/dark ต้อง ≥ 4.5 (fg บน brand-subtle, fg-secondary บน surface, jade บนชิป 15%) และมี negative control ยืนยันว่าคู่เดิม (ฟ้าครืมใต้ตัวอักษรสว่าง) ยังถูกตัดสินว่าตก | `tests/payment-contrast-gate.test.ts` | `npm test` (vitest) | Unit Tests |
| RB    | Release badge — เวอร์ชันที่แอดมินเห็น ต้องเป็นของจริงทุกหน้า (29 ต.ค.) — `fetch('/api/v1/version')` มีที่เดียวใน `src/` หลัง module-level cache (ไม่งั้นทุก navigation ในแอดมินเรียกซ้ำ) · chip ต้องอยู่ใน top bar (ทุกหน้า) และ sidebar footer ทั้ง desktop rail กับ mobile drawer · dashboard card อ่านจาก hook เดียวกัน ไม่มี fetch ส่วนตัว · ข้อความ fail/ไม่มีข้อมูล + dirty warning + ปุ่มคัดลอก ต้องอยู่ครบ | `tests/release-badge.test.ts` | `npm test` (vitest) | Unit Tests |
| SC    | หมวดหมู่ที่เลือกบน /search ประกาศ aria-current และ `สินค้าทั้งหมด` ไม่แย่งสถานะ (1.1.6) · ชิปทุกใบพา `?available=` ต่อ และ slug ที่ไม่มีจริงถือว่าไม่กรอง + render test นับ `aria-current` ได้ 1 (1.1.7) | `tests/search-category-chip.test.ts` | `npm test` (vitest) | Unit Tests |
| SRCH  | Search refinement (15 ธ.ค. 2569) — Thai/English normalization (NFC, Thai digits, tone marks, karan), common Thai transliterations + product aliases, typo tolerance, partial words, exact-name priority, duration equivalents (1 เดือน = 30 วัน, 1 ปี = 12 เดือน, 1m/7d), seat/package variants (÷4, 4 จอ, แชร์ 4 คน), strict rejection of unknown tokens and mismatched durations (no misleading matches) | `tests/search-refinement.test.ts` | `npm test` (vitest) | Unit Tests |
| S1 | Search and Feature Simplification S1 (15 ธ.ค. 2569) — `คำค้นหาเพิ่มเติม` alias validation and ranking, effective payment capability display without secrets, and guarded removals: Tags hidden from primary nav/editor (filter preserved, assignments never cleared), four dead email switches, four dead report cards, Reviews nav, Facebook contact field, dev demo production 404 | `tests/search-simplification-s1.test.ts` | `npm test` (vitest) | Unit Tests |
| ME    | ประตูแอดมิน `/management` ต้องไม่ตอบ 404 (1.1.8) — มีหน้าทางเข้าจริงที่ redirect ไป `/management/login` ทางเดียว ไม่มี markup แอดมิน (ห้ามแฟลช dashboard ให้คนที่ยังไม่ล็อกอิน) และ `/management/login` ยังพา session ที่ยังดีไป dashboard ก่อนโชว์ฟอร์ม | `tests/management-entry.test.ts` | `npm test` (vitest) | Unit Tests |
| PN-PAGE | หน้า บันทึกแพตช์ ต้อง **render** ภาษาไทยได้จริง ไม่ใช่แค่มีไบต์อยู่ใน chunk: mount หน้าจริงด้วยข้อมูลที่สร้างจาก log แล้วตรวจหัวข้อ ปัญหา / สิ่งที่เปลี่ยน / ตรวจสอบแล้ว / หมายเหตุ, วันที่แบบไทย (5 พ.ย. 2569), รายละเอียดของ build ล่าสุดบนการ์ดบนสุด (ทั้งกรณีที่ build ที่รันอยู่มีแถวและยังไม่มี), และประวัติเปิดเฉพาะแถวของ build ที่รันอยู่ | `tests/patch-notes-page.test.tsx` | `npm test` (vitest, jsdom) | Unit Tests |
| PN    | หน้า `/management/patch-notes` ต้องตรงกับบันทึก deploy เสมอ (1.1.9) — JSON ที่หน้าใช้ถูกสร้างจากตารางใน `docs/hostatom-live.md` และเทสต์ fail ทันทีที่แก้ log แล้วลืมรัน `npm run patch-notes`; รายการเรียงใหม่→เก่า BUILD_ID ไม่ซ้ำ ไม่มีวันที่อนาคต ทุกแถวมี commit/BUILD_ID/วันที่/หัวข้อ/รายละเอียดครบ และแถวที่ไม่ใช่ build (cleanup, rotate secret) ไม่หลุดเข้ามา | `tests/patch-notes.test.ts` | `npm test` (vitest) | Unit Tests |
| OG    | การกันขายเกินสต๊อก + lookup ที่กันการเดา (1.1.11) — ออเดอร์ `pending_payment` ต้องถูกนับเป็น "ถือของ" ตอนสร้างออเดอร์ใหม่ (inside transaction เดียวกับ insert) ยอดที่ขายได้ = `sellableStock` ลบของที่ออเดอร์ค้างถือ และตัวกรองต้องเป็น `status: 'pending_payment'` เท่านั้น (แถว `expired` ต้องหลุดจากยอดเองเมื่อ sweep 30 นาทีทำงาน) · `POST /api/v1/orders/lookup` ต้องมี bucket ต่อ IP (10/15 นาที) และต่ออีเมล (5/15 นาที) โดยอีเมลถูก **peek** ก่อนคิวรีและนับเฉพาะเมื่อเจอออเดอร์จริง — คนแปลกหน้าจึงเผาโควตาของเหยื่อด้วยคำขอผิด ๆ ไม่ได้ | `tests/order-guards.test.ts` | `npm test` (vitest) | Unit Tests |
| WALLET | กระเป๋าเงินต้องบอกความจริง (5 พ.ย. 2569) — "เติมเงินในเดือนนี้" ต้องมาจาก aggregate ของ **ยอดบวกเท่านั้น** (`amountThb > 0`, `completed`, ตั้งแต่ต้นเดือนกรุงเทพ) ไม่ใช่ผลรวมของ 20 แถวล่าสุด (เดิมยอดโอนผ่านบัญชีหายไปเพราะแถวซื้อด้วยเครดิตลบกลบ) · "ประวัติการใช้จ่าย" ต้องมาจาก **ออเดอร์ที่ completed** (ออเดอร์จ่ายผ่านธนาคาร/สลิปไม่เคยเขียนแถว `wallet_spend` จึงไม่เคยขึ้น) · ไม่มีคุกกี้เซสชัน = 401 ไม่ใช่กระเป๋า 0 บาท | `tests/wallet-month-totals.test.ts` | `npm test` (vitest) | Unit Tests |
| TAXINV | สวิตช์เปิด/ปิดการรับคำขอใบกำกับภาษี (5 พ.ย. 2569) — เจ้าของร้านออกใบกำกับภาษีไม่ได้ จึงต้องปิดได้ทั้งระบบ: ค่าเริ่มต้นเมื่อไม่มีแถวต้องเป็น **เปิด** (ห้ามลบฟีเจอร์เงียบ ๆ), JSON เสียก็เปิด, `PUT` ที่ส่ง `"false"`/`0`/`null` ต้อง 400 ไม่ใช่เดาแทน, และบันทึก `updatedBy` · ฝั่งลูกค้า (checkout, order API, เมนูบัญชี) อ่านค่าจาก `/api/v1/settings/tax-invoice` ที่ไม่ถูก cache | `tests/tax-invoice-setting.test.ts`, `tests/checkout-tax-invoice-gate.test.tsx` | `npm test` (vitest + jsdom) | Unit Tests |
| CREDIT-MAIL | การปรับเครดิตต้องถึงกล่องเมลลูกค้า (5 พ.ย. 2569) — PATCH `action:credit` ส่งอีเมลทั้งตอนเพิ่มและตอนหัก (ยอดมีเครื่องหมาย + เครดิตคงเหลือ + หมายเหตุ), อีเมลพังหรือ throw ต้องไม่ทำให้รายการที่ commit แล้วล้มเหลว (ตอบ 200 + `emailed:false`) และรายการที่ถูกปฏิเสธต้องไม่ส่งอะไรเลย | `tests/credit-adjustment-email.test.ts` | `npm test` (vitest) | Unit Tests |
| CODES-DIALOG | ใบเสร็จหลังจ่ายด้วยเครดิต (5 พ.ย. 2569) — หลัง pay-wallet สำเร็จ ต้องเห็น **ทุก** โค้ดทันที: บล็อกหลายบรรทัดต้องแสดงตรงตัว, "คัดลอกทั้งหมด" ต้องได้ทุกโค้ดคั่นด้วยขึ้นบรรทัดใหม่, และปิดได้ทั้ง Escape และปุ่มปิด (โฟกัสถูกย้ายเข้า dialog). P4 กันเคสที่หลุดจริงบนเครื่องจริง: จ่ายด้วยเครดิตแล้ว `clearCart()` ทำให้ `/checkout` เข้าสาขา "ตะกร้าว่างเปล่า" ทันที — dialog ต้องถูกเรนเดอร์ในสาขานั้นด้วย ไม่ใช่แค่หลัง guard (อ่านซอร์สของ page เพื่อยืนยันตำแหน่ง) | `tests/delivered-codes-dialog.test.tsx` | `npm test` (vitest, jsdom) | Unit Tests |
| DASH-TU | "ประวัติการเติมเงิน" บนหน้าโปรไฟล์ต้องเป็นเงินเข้าเท่านั้น (5 พ.ย. 2569) — endpoint คืน ledger ทั้งก้อนและแถวซื้อเป็นค่าติดลบ `wallet_spend` เดิมหน้านี้พิมพ์ 5 แถวแรกตรง ๆ จึงเห็นการซื้อถูกเรียกว่าเติมเงิน และเห็นสตริง `wallet_spend` ดิบ · ต้องกรอง `amountThb > 0` และมี label ภาษาไทยสำหรับ `admin_credit`/`bank_transfer` | `tests/account-dashboard-topups.test.tsx` | `npm test` (vitest, jsdom) | Unit Tests |
| WALLET-CALC | ตัวเลข "เติมเงินในเดือนนี้" ต้องมาจากข้อมูลจริง (5 พ.ย. 2569) — เดิมเทสต์ W1 ของ `wallet-month-totals` ป้อน `_sum` สำเร็จรูปให้ route จึงพิสูจน์ได้แค่ว่า route ถามคำถามถูก ไม่ได้พิสูจน์ว่าตัวเลขบนการ์ดคือยอดของลูกค้าจริง · เทสต์ชุดนี้รัน `GET /api/v1/wallet` ตัวจริงบน fake prisma ที่ **กรอง ledger ตาม semantics ของ where** (`amountThb > 0`, `completed`, `createdAt >= ต้นเดือน`) แล้วยืนยัน 25 รายการ = ฿750.00 (สูตรเดิมตอบ ฿580 บน fixture เดียวกัน), ยอดไม่ถูกตัดที่ 20 แถว, แถวซื้อไม่หักลบ (90 ไม่ใช่ −10), เครดิตเดือนก่อน/ที่ยังไม่ completed ไม่ถูกนับ และออเดอร์ completed ไปลงการ์ดใช้จ่ายเท่านั้น | `tests/wallet-topup-month-formula.test.ts` | `npm test` (vitest) | Unit Tests |
| TAXINV-ORDER | แท็บเก่าที่ขอใบกำกับภาษีตอนสวิตช์ปิด (5 พ.ย. 2569) — `POST /api/v1/orders` ต้อง **ทิ้ง** `requiresTaxInvoice: true` จากหน้าที่เปิดค้างไว้ แต่ยังสร้างออเดอร์ให้ (ลูกค้าซื้อของจริง) และเมื่อสวิตช์เปิดต้องเก็บ flag ตามเดิม | `tests/tax-invoice-order-drop.test.ts` | `npm test` (vitest) | Unit Tests |
| TAXINV-NAV | เมนูบัญชีต้องเชื่อสวิตช์ใบกำกับภาษี (5 พ.ย. 2569) — mount `AccountLayout` ตัวจริง: ปิดสวิตช์แล้วต้องไม่มีลิงก์ ใบกำกับภาษี (เมนูที่เหลือยังอยู่) เปิดแล้วต้องกลับมา | `tests/account-nav-tax-invoice.test.tsx` | `npm test` (vitest, jsdom) | Unit Tests |
| CODES | โค้ดที่ซื้อต้องคัดลอกได้บนมือถือ (5 พ.ย. 2569) — หน้า `/account/codes` เคยเรียก `navigator.clipboard.writeText` ตรง ๆ ไม่มี try/catch ทำให้บนเบราว์เซอร์มือถือ/เว็บวิวในแอป การแตะไม่ทำอะไรเลย: ต้องมีปุ่มคัดลอกทุกใบ (รวมโค้ดที่ใช้แล้ว), Clipboard API ที่ reject ต้องตกไปใช้ textarea + `execCommand` แล้วขึ้น "คัดลอกแล้ว", และ Clipboard ที่ทำงานต้องได้สตริงโค้ดตรงตัว (รวมบล็อกหลายบรรทัด) | `tests/account-codes-copy.test.tsx` | `npm test` (vitest, jsdom) | Unit Tests |
| IMG-GC | รูปที่อัปโหลดแล้วไม่มีใครอ้างถึงต้องถูกลบ (13 พ.ย. 2569) — รูปสินค้าเก็บเป็น SiteSetting row `image:<key>` · เปลี่ยนรูปแล้ว row เก่าค้างตลอดกาล (production มี 29 row / 16 MB ที่ไม่มีใครอ้างถึง) · pruner ลบเฉพาะ row ที่ไม่มี Product.imageUrl หรือ setting อื่นอ้างถึง และมีอายุเกิน 24 ชม. (แอดมินอัปโหลดก่อนกดบันทึกสินค้า) | `tests/image-orphan-cleanup.test.ts` | `npm test` (vitest) | Unit Tests |
| IMG-FILE | รูปสินค้าต้องไม่ถูกอ่านจากฐานข้อมูลทุกครั้งที่เปิดหน้า (14 พ.ย. 2569) — รูปเคยเก็บเป็น `data:image/…;base64` ใน SiteSetting row `image:<key>` (31 row / 34.4 MB, ใหญ่สุด 2.68 MB) ทำให้ทุกการดูรูปคือการอ่าน DB · ย้ายไปไฟล์ใต้ `NK_MEDIA_DIR` แล้ว: route อ่านดิสก์ก่อน ไม่แตะ DB, row เก่ายังเสิร์ฟได้เป็น fallback, และสลิปยังถูกปฏิเสธ 403 | `tests/image-file-store.test.ts` | `npm test` (vitest) | Unit Tests |
| SLIP-FILE | สลิปโอนเงินต้องไม่นั่งอยู่ในตาราง settings (15 พ.ย. 2569) — เดิมเกบเป็น row `slip:<32 hex>` ที่บรรจุ base64 ได้ถึง ~6.7 MB ต่อแถว ในตารางที่ทุกหน้าอ่าน และเป็นเอกสารการเงิน (เลขบัญชี/ยอดเงิน/PDPA) · ย้ายไปไฟล์ใต้ `NK_SLIP_DIR` = `<NK_MEDIA_DIR>/private/slips` (Subdirectory ที่ route รูปสาธารณะอ่านไม่ถึง), route ดาวน์โหลดอ่านไฟล์ก่อนและ fallback row เก่า, retention 30 วันลบทั้ง row และไฟล์บน cutoff เดียวกัน | `tests/slip-file-store.test.ts`, `tests/slip-retention.test.ts` | `npm test` (vitest) | Unit Tests |
| IMG-SWEEP | ไฟล์รูปที่ไม่มีใครอ้างถึงต้องถูกลบเป็นรอบ (15 พ.ย. 2569) — `pruneOrphanImageFiles` เดิมทำงานเฉพาะตอนแอดมินอัปโหลด ร้านที่ไม่มีการแก้ไขจึงไม่เคยคืนพื้นที่รูปเก่า · `sweepMediaOrphans` + `POST /api/v1/internal/media/sweep` (cron, `?apply=1`) เทียบไฟล์ใน `NK_MEDIA_DIR` กับ `Product.imageUrl` และ setting ที่ไม่ใช่ `image:` — **dry run เป็นค่าเริ่มต้น**, ชื่อที่ไม่ใช่ key รูปไม่แตะ, ไฟล์อายุ < 24 ชม. เก็บไว้ (อัปโหลดก่อนบันทึกสินค้า), รันซ้ำไม่ลบอะไรเพิ่ม, ไม่มี `NK_CRON_SECRET` = 503 (fail-closed) | `tests/media-orphan-sweep.test.ts` | `npm test` (vitest) | Unit Tests |
| DBSWITCH | การย้ายฐานข้อมูลต้องพิสูจน์ได้ทั้งก่อนและหลังสลับ (15 พ.ย. 2569) — **ก่อนสลับ** `scripts/archive-postgres/precutover-check.mjs` ต้องได้ 32/32 บน MariaDB (สร้างออเดอร์/โค้ด/สลิป/รูปจริง แล้วล้างของตัวเอง) และร้านที่ของหมดสต๊อกต้องไม่ทำให้เกตต์ปฏิเสธ (เติมสต๊อกให้ variant เดียวผ่าน route แอดมิน แล้วคืนค่าเดิมเป๊ะ) · **หลังสลับ** `scripts/postswitch-check.mjs --base=…` ต้องได้ 22/22: health, schema head, จำนวนสินค้าตรงกับ DB, ล็อกอินแอดมิน + คุกกี้, ออเดอร์, การแลกโค้ด, รูป/หน้าเว็บ — และชี้ไปฐานที่ยังไม่ได้โหลดข้อมูลต้องล้มที่ชื่อ `database` ไม่ใช่ stack trace | `scripts/archive-postgres/precutover-check.mjs`, `scripts/postswitch-check.mjs` | `node scripts/postswitch-check.mjs --base=…` (ต่อเครื่องจริง) | Integration |
| MOB-OVL | Overlay บนมือถือ — ปุ่มย้อนกลับ/สไวป์กลับปิด overlay และล็อกการเลื่อนแบบ iOS (13 พ.ย. 2569): หนึ่ง history entry ต่อ overlay, ซ้อนกันแล้วถอยออกจากตัวในก่อน, ปิดจาก UI ไม่ทิ้ง entry ค้าง, body ถูก freeze ที่ -scrollY และคืนค่าเดิมเป๊ะ | `tests/mobile-overlay.test.tsx` | `npm test` (vitest) | Unit Tests |
| TOPUP-REF | การอนุมัติ/ปฏิเสธเติมเงินต้องไม่เขียนทับสลิป (13 พ.ย. 2569) — `TopUpLog.reference` เก็บ path สลิปที่แอดมินตรวจ แต่ route เขียน `note` ทับทั้งคอลัมน์ ทำให้หลักฐานการโอนหายจากประวัติเติมเงิน · ต้องต่อท้ายเป็น "สลิป + หมายเหตุ" ตามที่ `ReferenceCell` แยกคอลัมน์ด้วยอักขระ pipe | `tests/admin-topup-review.test.ts` | `npm test` (vitest) | Unit Tests |
| ORDER-LABEL | รายการย่อยในออเดอร์ต้องบอกชื่อแพ็กเกจ (13 พ.ย. 2569) — `OrderItem.skuCode` เก็บ **label ของ variant** (pricing engine เขียน label ลงคอลัมน์นี้) ไม่ใช่รหัสสินค้า แต่ทุกหน้าออเดอร์พิมพ์เป็น `skuCode × จำนวน` ออเดอร์ NK-2026-000203 จึงขึ้นเป็น "2 × 3" ซึ่งแยกรายการที่ชื่อสินค้าเดียวกันไม่ออก · ต้องพิมพ์ "แพ็กเกจ {label} · จำนวน {n}" และตัด label ที่ว่างหรือ `default` ทิ้ง · การ์ดออเดอร์ลูกค้า หน้าสรุปการชำระเงิน รายละเอียดออเดอร์ฝั่งแอดมิน dialog เปิดโค้ด และประวัติลูกค้า ใช้ตัวจัดรูปแบบเดียวกัน | `tests/order-line-label.test.tsx` | `npm test` (vitest, jsdom) | Unit Tests |
| DEPLOY-ART | Deploy artifact ต้องพา gate ไปเองและปิดสัญญาณปลอม (15 พ.ย. 2569) — ที่เก็บ release คือ force-push ไป branch orphan `deploy-artifact` และ CI รู้ว่า "มี release" จาก subject ของ commit นั้นเท่านั้น · เทสต์ปั้น bare remote + clone จริง (master ไม่มีสคริปต์ gate, release มี) แล้วรัน `scripts/deploy-artifact.sh` ตัวจริง: tree ที่ publish ต้องมี `deploy-bundle.tar.gz` + workflow + สคริปต์ gate ที่ artifact พาไปเอง (ไม่งั้น release เก่าที่ source commit ไม่มี gate จะ certify ไม่ได้เลย) และ subject ต้อง parse ได้ · จากนั้น replay ขั้น git ของ workflow เพื่อพิสูจน์ว่า gate รันจาก commit ที่ subject ระบุ ไม่ใช่ default branch · และทุกทางล้มต้อง exit ไม่ใช่ศูนย์ (site ไม่เสิร์ฟ build นั้น, ไม่มี artifact ref, ไม่มี DB) — gate ที่ skip ตัวเองดูเหมือน release ที่ผ่าน | `tests/deploy-artifact-selftest.test.ts` | `npm test` (vitest) | Unit Tests |
| HSF   | Hero-slide create accepts a missing focal point — `เพิ่มสไลด์` answered 400 `INVALID_IMAGE_FOCUS` from 2026-10-06 because the panel omits `imageFocus` and `parseFocus(undefined)` read that as malformed; key absent → stored `null` (centred), `"abc"` → still 400 | `tests/hero-slides-focus.test.ts` | `npm test` (vitest) | Unit Tests |
| CAT-NARROW | การ์ดหมวดหมู่แคบ (320–430px) — ข้อความสดกับภาพประกอบต้องมีคอลัมน์ของตัวเอง ไม่ใช่ภาพขนาดเท่าการ์ดที่วาดทับชื่อ/จำนวน (6 ธ.ค. 2569) · คอลัมน์ภาพ `--nk-cat-art-col` + copy จบที่ `calc(100% - var(--nk-cat-art-col))` · ใต้ 768px ใช้ภาพแนวตั้งของชุด paint-only · ปฏิทินต้องถูกวาดครั้งเดียว (ไม่มี motif layer ซ้อน) · จำนวนสินค้าตัดบรรทัดได้ ห้ามลดขนาดตัวอักษรหรือ `nowrap` · สัญญานี้ผูกกับกลุ่ม ไม่ใช่ slug ของ Tools จึงครอบหมวด fallback ในอนาคตด้วย | `tests/category-card-collision.test.ts` | `npm test` (vitest) | Unit Tests |

**วิธีรัน:**

```bash
npm test                        # static gates R1–R6 + authz matrix + PII (concurrency skip ถ้าไม่มี server)
npm run test:e2e                # Playwright gates ทั้งหมด (ต้องมี dev/build server ก่อน)
npx vitest run tests/design-token-gates.test.ts        # รันเฉพาะ R1–R6
npx playwright test e2e/contrast.spec.ts               # รันเฉพาะ spec เดียว
```

Playwright เลือก target ตาม `E2E_BASE_URL` > localhost:4200 (dev) > :3000; ต่อ prod build เร็วกว่า dev หลายเท่า

---

## Static gates (vitest — จับตอนพิมพ์ ไม่ต้องเปิด browser)

ไฟล์เดียว: `tests/design-token-gates.test.ts` — สแกน raw text ของทุกไฟล์ `.ts/.tsx` ใน `src/` (ข้าม comment lines) แล้ว enforce 6 กฎ กฎไหนโดนจะรายงาน `file:line + ข้อความบรรทัดนั้น` กลับมาใน assertion message พร้อมคำแนะนำ

### R1 — ห้าม coral text บนพื้นสว่าง (light scope)

- **กฎ:** `text-coral-*` ทุก shade วัดได้แค่ 2.6–4.1:1 บน cream/white (ต่ำกว่า AA) ข้อความ error ต้องใช้ semantic token `text-fg-error` อนุญาตเฉพาะ `dark:text-coral-200|300|400` (ผ่าน 4.5:1 บนพื้น cocoa)
- **Violation ตัวอย่าง:** `<p className="text-coral-500">ไม่พบคำสั่งซื้อ</p>`
- **วิธีแก้:**
  - ข้อความ error → `text-fg-error`
  - ต้องการ coral จริงใน dark → `dark:text-coral-200` (เฉพาะ 200/300/400)
  - เป็น lucide icon ตกแต่ง (ไม่ใช่ text — WCAG 1.4.3 คุมข้อความ ไม่คุม stroke) → เพิ่ม allowlist entry ใน `ALLOWLIST` (rule `R1` + `file` + `content` เป็น substring ของบรรทัด + `why`) — ห้าม allowlist แบบไฟล์ทั้งไฟล์

### R2 — coral tint fill ต้องคู่ `text-fg-error`

- **กฎ:** `bg-coral-50…500` รวม alpha (`bg-coral-50/60`) ถ้าไม่มี `text-fg-error` ใน **บรรทัดเดียวกัน** = fail (coral-on-coral วัด 1.9–3.3:1)
- **Violation ตัวอย่าง:** `card: 'bg-coral-50 border-coral-200'` โดยข้อความบนการ์ดไม่ได้ผูก fg-error
- **วิธีแก้:**
  - ใส่คู่กันใน rule เดียว: `bg-coral-50 text-fg-error`
  - fill กับ text อยู่คนละบรรทัด (เช่น `STATUS_CONFIG` แยก `bgClass`/`textClass`) หรือ fill นั้นไม่มี text → เพิ่ม allowlist entry rule `R2` พร้อม `why`

### R3 — ห้าม `text-white` บน `bg-coral-50…600`

- **กฎ:** white บน coral อ่อน/กลาง < 4.5:1 เฉพาะ `bg-coral-700` ขึ้นไปที่ white ผ่าน (เคสต้นทาง: cart badge white บน coral-500 = 2.89:1 → coral-700 = 5.42:1) — **ไม่มี allowlist สำหรับกฎนี้**
- **วิธีแก้:** เปลี่ยน fill เป็น `bg-coral-700` หรือเข้มกว่า ถ้ายังอยากได้ tone อ่อน ให้ข้อความเป็น `text-fg-error` บน tint (ดู R2)

### R4 — `disabled:` ห้ามแต่งด้วย brand

- **กฎ:** ห้าม `disabled:bg-peach-400/500/600` และห้าม `disabled:shadow-brand-glow` / `disabled:shadow-clay-brand` — disabled ที่หน้าตาเหมือน CTA หลักทำลาย affordance (WCAG 1.4.1)
- **วิธีแก้:** disabled ใช้ muted surface (เช่น `bg-surface` + `text-clay-600` — อ้างอิงสถานะจริงของปุ่ม submit หน้า lookup) และถ้า disabled state เขียนแบบ ternary (ไม่มี `disabled:` utility เลย) R4 จับไม่ได้ — ตัวจับจริงคือ gate E1 ด้านล่าง ต้องผ่านทั้งคู่

### R5 — ห้าม `bg-white` hardcoded

- **กฎ:** `bg-white` (รวม `bg-white/80`) ห้ามปรากฏใน `src/` ทุกไฟล์ ยกเว้น 2 ไฟล์ใน `HARDCODED_WHITE_FILES`:
  - `src/components/checkout/PromptPayQR.tsx` — quiet zone ของ QR ต้องขาวจริงเพื่อให้ scanner อ่านได้ทุกธีม
  - `src/components/checkout/TaxInvoiceToggle.tsx` — knob สวิตช์ white-on-track
  - และไฟล์ allowlist ต้องมี marker `data-allow-hardcoded-white` ใน JSX ด้วย (ลบ marker เงียบ ๆ = gate กลับมาแดงทันที)
- **ที่มา:** `/orders/lookup` เคยใช้การ์ด bg-white ตายใน dark mode (label 1.35:1)
- **วิธีแก้:** ใช้ `bg-surface` ถ้าขาวจำเป็นจริง ให้ย้าย element เข้าไฟล์ allowlist เดิม หรือเพิ่มไฟล์ใหม่ใน `HARDCODED_WHITE_FILES` พร้อมเหตุผล + ใส่ marker — ต้องผ่าน gate E2 (rendered) ด้วยจึงจะสมบูรณ์

### R6 — ห้าม literal `id="..."` ใน `src/components`

- **กฎ:** ทุก `.tsx` ใต้ `src/components/` ห้ามเขียน `id="literal"` — ต้อง derive จาก `useId()` (`id={expr}` ผ่านหมด) ยกเว้น 4 ไฟล์ใน `HARDCODED_ID_FILES`: `ClayIconDefs.tsx` (registry gradient — id คือหน้าที่ของไฟล์), `app/layout.tsx`, `account/layout.tsx`, `FacebookLayout.tsx` (landmark ของ layout ที่ mount ครั้งเดียว) — เทียบแบบ suffix match
- **ที่มา:** `/orders/lookup` mount ฟอร์มแฝงสองชุด ทำ `#lookup-order` ซ้ำ → label/aria พัง
- **วิธีแก้:** `const id = useId()` แล้วอนุพันธ์ `input/forgot/error` ids จากมัน (ดูตัวอย่างจริงใน lookup form) — page files (`src/app/**`) ใช้ literal id ได้เพราะ mount ครั้งเดียว และมี gate E3 ตรวจ rendered reality ทั้งไซต์อยู่แล้ว

---

## Authz matrix — `tests/admin-authz-matrix.test.ts`

- **กฎ:**
  1. **Coverage บังคับ:** สแกน `src/app/api/v1/admin/**/route.ts` จริง — ทุก method ของทุก endpoint ต้องมี row ใน `ROUTE_COVERAGE` **endpoint ใหม่ที่ลืมเพิ่ม row จะทำ suite แดงทันที** (authorization ลืมไม่ได้)
  2. ไม่มี Authorization header → **401 เป๊ะ** ทุก endpoint
  3. แต่ละ role ทั้ง 6 (จาก `ROLE_PERMISSIONS` ใน `src/types/auth.ts`): ไม่มี permission ของ endpoint → **403 เป๊ะ**; มี permission → **ห้าม 401/403** (หลัง gate ขอให้พังก็ได้ — prisma ถูก mock ให้ throw เพื่อพิสูจน์ว่าผ่าน gate มาแล้ว)
- **หลักการสำคัญ:** expected result **derive** จาก `ROLE_PERMISSIONS` ไม่ใช่เขียนมือ — matrix จึงเลื่อนตาม RBAC ต้นทางเสมอ token เป็น JWT จริง (ผ่าน `verifyAdminJwt` รวม live role/status check) และ handler ถูกเรียก in-process ไม่มี HTTP server
- **วิธีแก้เมื่อแดง:**
  - `endpoints missing from the authz matrix` → เพิ่ม row `{ method, path, perm, body? }` (body ใส่ JSON ขั้นต่ำให้ handler ถึง guard ก่อน validation) เช่น route ที่กำลังจะเพิ่ม `POST /settings/discord-test` → `{ method: 'POST', path: '/settings/discord-test', perm: 'settings:write', body: {} }`
  - `→ 200/500, expected 403` → route นั้นเรียก `checkPermission` ด้วย permission ผิด หรือลืมเรียก
  - `→ 401, gate must pass` → token/role ถูกต้องแต่ guard ดีดกลับ — มักเป็นการเช็ค role ตรง ๆ แทนที่จะเช็ค permission

## PII masking — `tests/admin-pii-masking.test.ts`

- **กฎ:** endpoint เดียวกันคืนข้อมูลต่างกันตาม permission:
  - โดยปกติ role ที่ไม่มี `customers:read:full` / `orders:read:full` → ต้องได้ **masked**: `s***@gmail.com`, `08****78`, และใน topups **ต้องไม่มี key `customerName` อยู่เลย**
  - role ที่มี permission ดังกล่าว → ต้องได้ raw ครบ
- **คลุม (8 surface):** `GET /customers` (list + [id]), `GET /orders` (list + [id]), `GET /topups`, **`GET /dashboard` (recentOrders)**, **`GET /reports/customer-sales` (JSON)** และ **`GET /reports/customer-sales/export` (CSV — mask ในไฟล์ที่ดาวน์โหลดจริง)**
- **เคส CSV สำคัญ:** `finance_viewer` มี `reports:export` (ดาวน์โหลดได้) แต่ไม่มี `customers:read:full` → ไฟล์ CSV ที่ได้ต้องมีแค่ `s***@gmail.com` และ **ห้ามมี raw email/ชื่ออยู่เลย** — พิสูจน์ว่า mask เกิดก่อนเขียนไฟล์ ไม่ใช่แค่หน้าจอ ส่วน role ที่มี read:full ได้ CSV แบบ raw + มี BOM (ตรวจจาก bytes เพราะ `Response.text()` ตัด BOM ตาม spec)
- **CSV formula-injection guard:** ทุก cell ผ่าน `isFormulaInjection` (นำหน้าด้วย `= + - @ TAB CR` จะโดน prefix `'`) — customer-controlled strings (ชื่อ/อีเมล) จึงปลอดภัยเมื่อเปิดใน Excel/Sheets (unit-tested ผ่าน `lib/reports/customerSales`)
- **สถาปัตยกรรม:** JSON กับ CSV ผ่าน `aggregateCustomerSales` + `maskCustomerSalesRows` ฟังก์ชันเดียวกันใน `lib/reports/customerSales` — ห้ามแยก masking ออก ไม่อย่างนั้น CSV หลุด
- **ข้อควรระวังเรื่อง RBAC:** `support_agent` และ `order_manager` **ไม่มี** `reports:read` → 403 ที่ dashboard/customer-sales (สัญญานั้นเป็นของ authz matrix); masked-role ที่ถึงรายงานเหล่านี้ได้จริงคือ `finance_viewer` / `marketing_manager`
- **วิธีแก้เมื่อแดง:**
  - masked role เห็น raw → route หลุด branch ตรวจ permission `*:read:full` (หรือลืม mask ฟิลด์ใหม่) — กลับไปใช้ `maskEmail`/`maskPhone` จาก `lib/rbac` ตาม branch เดิม
  - full role โดน mask → permission หลุดจาก `ROLE_PERMISSIONS` หรือเงื่อนไขใน route ชี้ role ผิด (ดูเคสจริง: เรียก `maskEmail` แบบไม่มีเงื่อนไขหลัง import จาก rbac = raw role โดน mask ด้วย)
  - CSV แดง → mask ต้องเกิดใน `maskCustomerSalesRows` **ก่อน** `toCustomerSalesCsv` — ห้าม bypass lib

## Concurrency — `tests/admin-concurrency.test.ts`

- **เงื่อนไขรัน:** ต้องมี live dev server ผ่าน `NK_TEST_BASE_URL` (เช่น `http://127.0.0.1:4200`) — ไม่มีตัวแปร = **skip ทั้งไฟล์** เพื่อให้ `npm test` ในเครื่องสะอาด รันจริงเฉพาะ CI job `Concurrency (MariaDB)` ที่ปั้น MariaDB 10.11 + `prisma migrate deploy` + `next dev -p 4200` ให้เอง
- **กฎ (real HTTP, real DB, parallel จริง):**
  1. Refresh token เดียว × 20 concurrent refreshes → ได้ 200 **พอดี 1** (CAS rotation, first-writer-wins), อีก 19 ต้อง 401 `TOKEN_INVALID`, DB จบด้วย session ที่ยังไม่ revoke **พอดี 1**
  2. 20 tokens ต่างกัน × 20 refreshes → **ทุกตัว 200** และแต่ละตัว revoke เฉพาะแถวตัวเอง (พิสูจน์ว่าข้อ 1 เป็น locking ที่ถูกต้อง ไม่ใช่ over-revocation)
  3. รหัสผ่านผิด × 10 concurrent → ทั้งหมด 401, account **lock พอดีหนึ่งครั้ง** (atomic guarded increment): จบด้วย `status=locked` + `lockedUntil` ในอนาคต + counter ถูก reset เหลือ 0 โดยตัว lock คนเดียว และหลัง lock รหัสถูกต้องก็ยังต้อง 401 `ACCOUNT_LOCKED`
  4. **lock หมดอายุแล้วต้อง lock ใหม่ได้** (audit #3): จำลอง `lockedUntil` ในอดีต + counter ค้าง → ยิงรหัสผิด 5 ครั้ง ต้อง re-lock (predicate เดิม `lockedUntil: null` ทำให้นับไม่เพิ่มหลัง lock แรกหมดอายุ = brute force ฟรี) — predicate ฝั่ง customer/admin ถูก assert เป๊ะ ๆ ใน `tests/lockout-expiry.test.ts` (vitest ปกติ)
- **วิธีแก้เมื่อแดง:** อย่าเปลี่ยน guarded `updateMany` (CAS) หรือ atomic increment กลับเป็น read-modify-write; seeding/cleanup ใช้ email ต่อท้าย run id กันชน — แดงซ้ำให้เช็คว่าไม่มี state ค้างจาก run ก่อนใน DB ทดสอบ

---

## E2E gates (Playwright — ตรวจ rendered reality)

ทั้งหมดใน `e2e/` รันด้วย `npm run test:e2e` workers=1 (dev compile), timeout 120s

### E1 — Disabled-state — `e2e/disabled-state.spec.ts` (12 tests)

- **กฎ:** สแกนหน้า `/`, `/search`, `/account/login`, `/orders/lookup` ทั้ง light/dark:
  1. ปุ่ม disabled ห้ามใส่ brand fill (ตระกูล peach: ตรวจ computed `backgroundColor` ด้วย (r,g) 251,146 / 249,115 / 234,88 / 194,65 / 154,52) หรือ brand glow (`shadow-clay-brand|brand-glow`)
  2. label ของปุ่ม disabled ต้องยังมองเห็น: contrast กับพื้นตัวเอง ≥ **2.0:1** (muted ได้ มองไม่เห็นไม่ได้)
  3. บน lookup: กรอกฟอร์มถูก → submit เปลี่ยน disabled→enabled ต้องต่างกันชัด (enabled = peach fill, disabled = ไม่มี fill/glow) และพิมพ์ผิดอีกรอบต้องกลับ disabled
- **วิธีแก้เมื่อแดง:** ternary styling ที่ทำ disabled เหมือน CTA → ใช้ muted tokens (จะโดน R4 กันไว้ตั้งแต่ source ถ้าเป็น `disabled:` utility); สี label จางเกิน → ขยับเป็น `text-clay-600` ขึ้นไป; ระวัง flip state ผ่าน `transition-colors` 180ms — gate รอ computed bg settle ให้แล้ว อย่าแก้โดยลบ transition

### E2 — No hardcoded white (dark) — `e2e/no-hardcoded-white.spec.ts` (6 tests)

- **กฎ:** สแกน 6 หน้า (home, search, login, register, lookup, privacy) ใน **dark mode**: ห้ามมี surface ที่ computed `backgroundColor` ขาวนวล (r,g,b ≥ 250) ทึบ (alpha ≥ 0.95) และใหญ่พอจะเป็น "การ์ด" (area ≥ 48×48) นอก subtree ที่มี `data-allow-hardcoded-white`
- **Control ในตัว:** ทุก run ฉีด div ขาว 2 ใบ (มี marker / ไม่มี) แล้ว **บังคับให้ scanner เจอพอดี 1 finding (ตัวไม่มี marker)** — scanner พังหรือ marker รั่ว = แดงทันที หน้าไหนว่างเปล่าจน scan ไม่เห็นอะไรก็ไม่มีทางผ่าน
- **วิธีแก้เมื่อแดง:** ใช้ `bg-surface`; ถ้าขาวจำเป็นจริง (QR quiet zone) ครอบ subtree ด้วย `data-allow-hardcoded-white` **และ** ไฟล์นั้นต้องอยู่ใน allowlist ของ R5 ด้วย — gate สองชั้นต้องพร้อมกัน

### E3 — Duplicate DOM ids — `e2e/duplicate-ids.spec.ts` (8 tests)

- **กฎ:** ทุก id ในหน้าต้องไม่ซ้ำ (WCAG 4.1.1 — label/aria พังเมื่อซ้ำ) คลุม: core pages (`/`, `/search`, `/orders/lookup`, `/account/login`, `/checkout`, `/legal/privacy-policy`) **+ crawl ทั้ง sitemap.xml** (ตอนยืนยันบน prod คลุม 58 URLs — product pages รวมอยู่) sitemap ล่มจะ fallback ใช้ core list
- **Control ในตัว:** ก่อน scan ทุกหน้า ฉีด element มี id 2 ตัว (ตัวหนึ่ง aria-hidden) แล้วบังคับให้ scanner รายงานเจอพอดี — scan ว่างไม่มีสิทธิ์ผ่าน
- **วิธีแก้เมื่อแดง:** ดู `owners` ใน report บอก tag ของทั้งคู่แล้วตามไปแก้ — component ต้องใช้ `useId()` (R6 กันไว้ที่ source); ถ้าซ้ำระหว่าง layout กับ component ให้ตัด literal ฝั่ง component; อย่าแก้ด้วยการตั้ง id สุ่มแบบ hardcode ใน render เพราะยังเสี่ยง twin mount

### E4 — Text contrast — `e2e/contrast.spec.ts`

- **กฎ:** text-bearing leaves ทุกตัวต้อง ≥ **4.5:1** คลุม `/`, `/search`, `/account/login`, `/account/register` **ทั้งสองธีม** + `/checkout` ขั้น contact ทั้งสองธีมโดย **seed cart จริง** ลง localStorage (`nk_cart:v2` + `nk_cart_session` — ไม่มี cart หน้า checkout เปล่า จะ scan ไม่เห็นอะไร)
- **วิธีแก้เมื่อแดง:** แก้ที่ token/class ให้ผ่านทั้งสองธีม (อย่า fix เฉพาะ side เดียว) — เคสดัง: ขาวนวลบนการ์ดขาวใน dark 1.06–1.4:1; ถ้าจำเป็นต้องแตะ token พื้นฐาน ให้รัน gate ชุดนี้ + E1 + E2 พร้อมกัน และระวัง page-transition fade 550ms (gate รอ 900ms ให้แล้ว)

### E5 — Touch targets + stats — `e2e/touch-targets.spec.ts`

- **กฎ:** ที่ viewport 390×844 — element ที่แตะได้ต้องมี box ≥ **40px** ส่วน controls ที่ audit กำหนดชัด (taskbar, ตะกร้าใน header, password toggle, consent actions) ต้อง ≥ **44px** (padding ขยาย hit area นับเป็นเป้าหมายได้) + homepage stats ห้ามโชว์ 0 ทั้งที่ catalogue มีสินค้า
- **วิธีแก้เมื่อแดง:** เพิ่ม padding/min-h ของปุ่มหรือ hit area แทนย่อไอคอน; stats แดง = ตัวนับดึงข้อมูลผิด source ให้แก้ที่ data ไม่ใช่ปิด band ทิ้ง

### E6 — Admin refund + resend (modal จัดการออเดอร์) — `e2e/order-refund-resend.spec.ts` (5 เคส)

ต่างจาก E1–E5 ตรงที่ **รันใน CI จริง** (job Browser Smoke) ไม่ใช่แค่ local เพราะสองปุ่มนี้คือสิ่งที่พนักงานกดตอนเงินผิดแล้ว — ถ้าคืนเงินแล้วออเดอร์ไม่เปลี่ยนสถานะ หรือกดส่งเมลแล้วได้ข้อความว่าส่งสำเร็จทั้งที่ไม่มีอะไรออกไป ผู้ใช้จะเจอมันใน production ไม่ใช่ใน PR

- **fixture ใหม่ `NK-…-RFND01`:** ออเดอร์สถานะ `completed` พร้อมโค้ด `delivered` 1 ใบ (เพิ่มใน `seed-management-smoke.mjs`) — ออเดอร์ค้างของ `management.spec.ts` ใช้แทนไม่ได้ เพราะคืนเงินได้เฉพาะจาก `completed` และปุ่ม resend ก็ render เฉพาะ `completed`/`refunded` ก่อนเพิ่ม fixture นี้สองปุ่มนี้ **ไม่มีอะไรให้กดจริง** ในเทสต์
- **ยืนยันจากฐานข้อมูล ไม่ใช่จากข้อความบนจอ:** UI ขึ้น “บันทึกแล้ว” ทันทีที่ endpoint ตอบ 200 สิ่งที่ต้องจริงคือแถว `Refund` + สถานะที่พลิกเป็น `refunded` + โค้ดเป็น `voided` + audit row `refund_issued` ที่ชี้ refund id เดียวกัน (audit เขียนใน transaction เดียวกัน)
- **5 เคส:** กดบันทึกโดยไม่ใส่เลขอ้างอิงเกตเวย์ → error ชัดเจนและ **ไม่มีอะไรเขียนลง DB** · บันทึกจริง (เว้นว่างยอด = ยอดรวม ซึ่งเคยพังเป็นส่ง `0`) · ออเดอร์ที่คืนแล้วซ่อนฟอร์มคืนเงินแต่ยังเหลือปุ่ม resend · resend รายงานว่า**ส่งไม่สำเร็จ**และไม่มีข้อความอ้างว่าส่งแล้ว · ยิง refund ซ้ำที่ endpoint เดิม → 409 `ALREADY_REFUNDED` และยังมีแถวเดียว
- **leg ของ resend คือ “ความล้มเหลวอย่างซื่อสัตย์”:** job นี้ตั้งใจไม่มี `NK_RESEND_API_KEY` และ `lib/email/resend.ts` fail-closed (audit #2) — ถ้าตั้ง key จริงในอนาคต เคสนี้จะ skip อัตโนมัติแทนที่จะเดา การคืนเงินที่ไม่มีผู้ให้บริการเมลถือว่าผ่านได้เพราะ**ไม่มีการโกหกว่าส่งสำเร็จ** ซึ่งคือสิ่งที่ต้องกันไว้มากกว่า
- **หมายเหตุ:** `sendEmailWithRetry` เดิน backoff 2s/4s/8s ตอนไม่มี credential (config error retry ไม่มีทางหาย) — ขานี้จึงใช้ timeout 60s และเวลารันเพิ่มราว 11s ต่อครั้ง
- **สถานะการรัน:** **รันผ่านแล้วใน CI** — run #90 (`70fb2e9`, 2026-10-03) ผ่านทุก step ของ job Browser Smoke รวมถึง `Seed management smoke fixtures` (fixture `RFND01` ใหม่) และ `Run browser smoke tests` บน production build + Postgres จริง — ⚠️ Postgres ตัวนี้คือ **service container ของ CI** (`postgres:16` ใน `.github/workflows/ci.yml`, job `browser-smoke`; เช็คซ้ำ 15 พ.ย. 2569) **ไม่ใช่ provider ของ production** ซึ่งเป็น MariaDB บน Hostatom ตั้งแต่ 15 พ.ย. 2569: ประโยคนี้บรรยายรัน #90 เมื่อ 2026-10-03 เท่านั้น ก่อนหน้านั้นยืนยันได้แค่ `tsc` / eslint / `playwright --list` / `node --check` เพราะเครื่อง dev ไม่มี Docker (ดูหัวข้อ CC) — **ยังรันในเครื่องนี้ไม่ได้** ถ้าแก้ spec ต้องดูผลจาก CI รอบถัดไปด้วยเสมอ

### E7 — Admin order search / customer history / delivery reveal — `e2e/admin-search-history-reveal.spec.ts` (5 เคส)

ต่อเนื่องจาก E6: สามเส้นทาง A1–A3 (`GET /orders/search`, `GET /customers/:id/history`, `GET /orders/:id/delivery`) เคยมีแค่ authz-matrix (unit) กับ denied-path smoke — CI เขียวได้โดยที่หน้าแอดมินไม่เคยเรียกมันเลย สเปกนี้ปิดช่องนั้นใน browser จริงต่อ production build + Postgres จริง เหมือน E6 (Postgres = service container ของ CI ไม่ใช่ production — ดูหมายเหตุใน E6)

- **สิทธิ์นำมาจาก fixture สองตัวใน `seed-management-smoke.mjs`** (ไม่ใช่ super_admin คนเดียว): `support_agent` (orders:read **masked** + customers:read + orders:delivery:reveal) เป็นขา **allowed** ทั้งสาม flow และ `finance_viewer` (orders:read:full แต่ไม่มี customers:read / reveal) เป็นขา **denied** — พิสูจน์ว่า behavior ขึ้นกับ permission ไม่ใช่ role ที่ล็อกอินอยู่
- **Fixture รหัส plaintext คงที่:** `mgmt-smoke-history@test.local` + ออเดอร์ `NK-…-HIST1` (completed, มีโค้ด delivered หนึ่งใบ, plaintext `HISTSMOKE-E2E-CODE-0001`) — รู้ plaintext จึง assert ได้ทั้งสองฝั่ง: โค้ด **โผล่เฉพาะหลัง reveal ที่ confirm แล้ว** และ **ไม่มีวันอยู่ในหน้า history** (รหัสสุ่มพิสูจน์อะไรไม่ได้)
- **5 เคส:** ค้นหาด้วยอีเมล/เลขออเดอร์โดยอีเมลถูก mask สำหรับ masked role + กรองที่ไม่เจอต้องล้างตารางจริง (ไม่ fallback รายการเต็ม) · history แสดงออเดอร์ + delivery status โดยไม่มี raw code · reveal ต้องผ่าน `window.confirm` — **ยกเลิก = ไม่ fetch ไม่เขียน audit row**, ยืนยัน = โค้ดขึ้นจริง + `order.delivery_revealed` row เพิ่มจริง (อ่านจาก DB เหมือน E6) · finance_viewer เห็น raw email ตอนค้น (orders:read:full) แต่ reveal โดน 403 ขึ้นข้อความ ไม่มีสิทธิ์ ไม่มีโค้ดหลุด ไม่มี audit row · history ที่ API: 200 โดยไม่มี code plaintext สำหรับ support_agent, 403 `INSUFFICIENT_PERMISSIONS` สำหรับ finance_viewer
- **ทำไม denied leg ของ history อยู่ที่ API ไม่ใช่ UI:** list กับ history ใช้สิทธิ์ `customers:read` ตัวเดียวกัน — ไม่มีบทบาท nàoเปิด list ได้แต่ history โดน 403; ทำ UI leg จะได้แค่ "list พัง" ซึ่งไม่ได้วัด gate ที่สเปกนี้มีอยู่
- **สถานะการรัน:** เพิ่มใน `Run browser smoke tests` ของ job Browser Smoke (ci.yml) — ผลจริงดูจาก CI รอบถัดไป ส่วน `tsc` / eslint / `playwright --list` รันในเครื่องตอนเพิ่มสเปก

---

## Audit-log atomicity — `tests/audit-atomicity.test.ts` (audit fix 2026-09-27)

- **กฎ (external audit #5 — High):** `writeAuditLog` เป็น **async ต้อง await** ทุก call site (CI lint/coverage ไม่มีทางลืมได้เพราะไม่ await = ไม่ได้ entry) โดย:
  - **ส่ง `tx`** → row เข้า **transaction ของ caller** แบบ awaited — mutation กับ evidence commit/rollback เป็นหน่วยเดียว (**insert fail = mutation ทั้งก้อน rollback**) — บังคับกับ mutation ที่ sensitive ทุกจุด: role change / staff deactivate / staff password reset / wallet adjust / password reset
  - **ไม่ส่ง `tx`** → insert เข้า global prisma แบบ awaited + ผูกกับ Next `after()` กัน serverless freeze; fail = log แต่ไม่ทำ action ล้ม (non-critical path)
- **เคส regression สองทิศทาง:** (1) audit insert fail ระหว่าง tx → ทั้ง mutation ต้อง reject (2) mutation สำเร็จ → audit ต้องถูกเขียนผ่าน tx client ก่อน transaction callback จบ — เคสเก่าที่ fire-and-forget จะแดงทันที; เคสที่เกี่ยวใน `password-reset.test.ts` / `staff-audit-hardening.test.ts` ก็ถูกย้ายไป assert ฝั่ง tx
- **audit #6 (2026-09-27) — token claim ต้องอยู่ใน tx เดียวกับ mutation:** `resetPasswordWithToken` ย้าย single-use claim (guarded `updateMany usedAt:null`) จากนอก transaction เข้าไปเป็น **write แรกใน tx เดียวกับการเขียนรหัสใหม่** — เคสเก่า crash ระหว่าง claim กับ tx เผาลิงก์ทั้งที่รหัสไม่เปลี่ยน แล้วต้องมี catch-release repair เป็นชั้นสอง; ตอนนี้ claim commit/rollback **พร้อม**หน่วย — tx fail = ลิงก์ยังใช้ได้ **โดยวิศวกรรม** (ไม่มี repair ให้ลืม) — test assert: claim เดินผ่าน tx client (global client ต้องไม่ถูกยิง), claim เรียงก่อน customer write, tx fail = **ไม่มี** updateAny บน global client (regression กลับไป repair-patch = แดง), blocked account ยังเผา claim เหมือนเดิม

## Email outbox — `tests/email-outbox.test.ts` + `tests/email-auth-honesty.test.ts` (audit fix #2, 2026-09-27)

- **กฎ (external audit #2 — Critical):** ห้ามมี "success ปลอม" ในระบบเมลอีกต่อไป ทั้งฝั่ง provider และฝั่ง API ต่อผู้ใช้:
  - **`lib/email/resend.ts` fail-closed** — ไม่มี `NK_RESEND_API_KEY`/`NK_RESEND_FROM_EMAIL` (หรือ key = `re_mock_key`) ทุก send คืน `{ success:false, error:'EMAIL_NOT_CONFIGURED:…' }` ทันที (ไม่ยิง network, ไม่ retry — config ไม่หายด้วยการ retry); **ลบ mock-mode ที่คืน `success:true, messageId:'mock_…'`** — dev/test ที่ต้องการ fake provider ต้อง inject ผ่าน vi.mock เท่านั้น
  - **Outbox tx-bound** — `enqueueEmail({ tx })` ต้องถูกเรียก **ใน transaction ของ caller** เหมือน `writeAuditLog`: แถวเมล commit/rollback พร้อมหน่วย business (จ่ายเงิน+โค้ด+สต๊อก+เมล = หนึ่งเดียว); idempotent ด้วย `idempotencyKey` unique (เช่น `code_delivery:<orderId>`) — pre-check ด้วย findUnique + backstop ด้วย **native upsert (ON CONFLICT DO NOTHING)** เพราะการ catch P2002 กลาง tx ของ Postgres จะทำ tx พิษทั้งก้อน; **enqueue fail = fulfilment ทั้งหน่วย rollback** (รอยเท้า audit-atomicity เดียวกัน)
  - **Delivery worker decoupled** — `processDueEmails` claim แบบ CAS (`pending→sending` guarded availableAt + re-claim แถว `sending` ที่ค้างเกิน 5 นาที = worker ตาย) → concurrent worker ส่งซ้ำไม่ได้; fail ต่อแถว = `attempts+1` + backoff 1/2/4…นาที; ครบ `MAX_OUTBOX_ATTEMPTS` = park `failed` พร้อม `lastError` (ไม่เคยหลุดเงียบ ๆ ไม่เคยปลอมว่าส่งแล้ว); trigger ผ่าน `scheduleOutboxDrain()` (Next `after()`) หลังทุก confirmation + cron ภายนอกยิง `POST /api/v1/internal/email-outbox/drain` (auth ด้วย `NK_CRON_SECRET` หรือ admin JWT; ไม่ตั้ง secret = 503 fail-closed)
  - **จุด enqueue:** `fulfilOrder` (จากนั้น 4 path ทั้งหมด — omise webhook / wallet / slip-verify / admin verify รวม recovery `pending_manual_fulfilment` ที่ resume แล้วก็ส่งเช่นกัน) + `scheduleOutboxDrain` หลัง commit ทุก path; slip-verify เลิกตอบ "ส่งโค้ดให้ทางอีเมลแล้ว" (เท็จ) → "ระบบกำลังจัดส่งโค้ดให้ทางอีเมล"
  - **Auth routes ตอบจริง** — magic-link/forgot-password: ส่งไม่ออก = **503 `EMAIL_DELIVERY_UNAVAILABLE`** (ไม่ตอบ 200 ปลอม) แต่ address ที่ไม่มีบัญชียังได้ 200 uniform เท่าเดิม (no enumeration)
- **เคส regression:** provider fail-closed (`re_mock_key` ไม่นับเป็น configured), enqueue ซ้ำ = no-op, race = upsert ไม่ duplicate, enqueue fail กลาง tx → fulfilment reject, worker fail → pending+backoff → failed+lastError, stale `sending` ถูก re-claim, แถวที่ยังไม่ถึง `availableAt` ไม่ถูกส่ง, route 503 เมื่อ delivery fail, drain endpoint ต้องมี token
- **งานค้างฝั่งคน (ทบทวนทุกครั้ง):** prod ยังไม่มี `NK_RESEND_API_KEY`/`NK_RESEND_FROM_EMAIL` ใน Vercel — ก่อนหน้านี้ระบบจะปลอมว่าส่งสำเร็จ ตอนนี้จะ fail-closed ตามธรรมชาติ: อีเมลทุกฉบับจะ **ค้าง pending ใน outbox พร้อม retry อัตโนมัติ** จนกว่าจะใส่ key จริง (ไม่มีแถวไหนหาย) — ใส่ key แล้ว drain จะส่งทุกฉบับที่ค้างให้เอง

## 2FA backup codes — `tests/admin-backup-codes.test.ts` (audit fix #9, 2026-09-27)

- **กฎ (external audit #9):** รหัสสำรอง 2FA ของแอดมินต้องเป็น recovery path จริง ไม่ใช่ของประดับ — เคสเก่า `setup2fa` generate 10 codes ส่งเข้า UI แต่**ไม่เก็บอะไรเลย** และ `confirm2fa` รับเฉพาะ TOTP 6 หลัก ตอนนี้:
  - **Hash-only at rest** — `AdminBackupCode` เก็บเฉพาะ SHA-256 ของรหัสแบบ normalize (ตัดช่องว่าง/ขีด, uppercase) plaintext มีอยู่ครั้งเดียวใน setup response; ทุก setup/regeneration **ลบชุดเก่าทิ้ง** (replace-any — hash ตายห้ามสะสมไว้ verify ได้)
  - **ใช้ตอนล็อกอินได้จริง** — `confirm2fa` รับ TOTP 6 หลัก **หรือ** รหัสสำรอง XXXX-XXXX (รูปทรงไม่ซ้นกัน — TOTP เป็นเลขล้วน รหัสสำรองมีตัวอักษร); การ consume เป็น **CAS เดียว** ด้วย guarded `updateMany` บน `codeHash + usedAt:null` → ใช้ได้ครั้งเดียวต่อหนึ่งรหัส, แพ้ race = ล็อกอินไม่สำเร็จ, รหัสที่ใช้แล้ว/ไม่รู้จัก = **เข้า 5-strike TOTP lockout เดิม** (รหัสหมดอายุต้องไม่กลายเป็น replay oracle)
  - **UI** — ช่อง 2FA รับได้ทั้งสองรูปแบบ (maxLength 9) + คำอธิบายชัดว่าใช้แทนรหัส 6 หลักได้ครั้งเดียว; route shape-check ยอมรับทั้งแบบมี/ไม่มีขีด
- **เคส regression:** เก็บ hash ไม่ใช่ plaintext, ชุดใหม่ลบชุดเก่า, consume ครั้งเดียว (ครั้งที่สอง fail), รหัสคนอื่นใช้ไม่ได้, `setup2fa` ต้อง persist (เคสเก่าที่โยนทิ้ง = แดง), confirm ด้วยรหัสสำรองที่ยังไม่ใช้ = session + สถานะ used, ใช้แล้ว/ผิด = lockout เดิม, TOTP ล้วนไม่แตะตารางรหัสสำรอง, challenge ถูกใช้ไป/บัญชี locked ต้อง fail ก่อน verification เสมอ
- **งานค้างฝั่งคน (ทบทวนทุกครั้ง):** แอดมินที่ enroll 2FA **ก่อน** commit นี้ยังไม่มีรหัสสำรองใน DB (เคสเก่าไม่เคยเก็บ) — เข้าสู่ระบบครั้งถัดไปยังใช้ TOTP ได้ปกติ; ถ้าต้องการรหัสสำรอง ให้ reset 2FA ผ่าน super-admin เพื่อ enroll ใหม่

## Recovery หลัง fulfilment fail — `tests/payment-recovery.test.ts` (audit fix #4, 2026-09-27)

- **กฎ (external audit #4):** เมื่อเงินถูกพิสูจน์แล้วว่าได้รับ (SlipOK ตรวจสลิปผ่าน / webhook แจ้ง charge.complete) แต่ confirmation tx fail และ **recovery tx ก็ commit ไม่ได้ด้วย** ห้ามกลืนความล้มเหลวแล้วตอบ 200 เด็ดขาด — เคสเก่า `.catch(() => undefined)` กลืนแล้วตอบ `pending_manual_fulfilment` ทั้งที่ order ยัง pending_payment + attempt ยัง pending + **ไม่มีร่องรอยอะไรเลย** (เงินหายจากระบบโดยไม่มีหลักฐาน):
  - **Recovery ต้อง awaited + ตรวจผลก่อนตอบ** — success-shaped response (200) ได้เฉพาะหลัง recovery commit จริง (verified ผ่าน outcome); ตอบ 200 โดยไม่รู้ผล = โกหก
  - **Recovery fail → 5xx + reconciliation record** — `recordPaymentReconciliation` (lib/paymentReconciliation.ts) เขียนแถว `AuditLog` action `payment_reconciliation_required` (actor system) พร้อม trigger/orderId/ref/attemptId/recoveryError — เงินที่พิสูจน์แล้วต้องไม่หายไร้ร่องรอย; ถ้าแม้แต่ record เขียนไม่ได้ = console.error ดัง ๆ เป็น trail สุดท้าย; route ตอบ `RECONCILIATION_REQUIRED` (500) — ไม่มี success-shape
  - **อัปเดต 2026-11-01 (live NK-2026-000183):** `FULFILMENT_FAILED` ถูกยกเลิก — delivery fail หลังธนาคารอนุมัติจะ **park order** (`pending_manual_fulfilment`, reason `DELIVERY_PENDING`) แล้วตอบ 200 `pending_manual_fulfilment` + `paymentVerified: true` เพราะ 500 บอกลูกค้าว่า “จ่ายไม่สำเร็จ” ทั้งที่เงินเข้าแล้ว (ชวนโอนซ้ำ) และ order ที่ค้าง `pending_payment` จะหมดอายุ 5xx เหลือเฉพาะกรณี **เขียนสถานะไม่ได้เลย** (มี evidence row เสมอ) — และ confirmation tx ตั้ง `timeout: 30s` + retry P2028/P2034 หนึ่งครั้ง (default 5s เคยทำให้ P2028 หลังธนาคารตอบ OK)
  - **ALREADY_CLAIMED ≠ failure** — แยก race ที่แพ้ออกจาก failure จริงด้วยการอ่านสถานะ order ปัจจุบัน: completed/pending_manual_fulfilment = มีคนจัดการแล้ว (ตอบตามสถานะ ไม่มี record), ยัง pending_payment = failure จริง → record + 5xx
  - **ครอบ 3 path:** slip-verify (recovery + unexpected-fulfilment-failure fallback), admin verify-payment (fresh + resume + unexpected fallback), omise webhook (retries 3 ครั้งหมด → record ก่อน return 200 ต่อ LD-10 — gateway ต้องได้ 200 แต่เราต้องมีหลักฐานฝั่งเรา)
- **เคส regression:** recovery commit → 200 + ไม่มี record, recovery fail → 500 `RECONCILIATION_REQUIRED` + แถว evidence พร้อม trigger/ref/error, ALREADY_CLAIMED race → 409 + ไม่มี record, unexpected delivery failure → 200 `pending_manual_fulfilment` + order park (ไม่มี record เพราะอนุมัติ commit แล้ว), park ไม่ได้ด้วย → 500 + record, `recordPaymentReconciliation` เองต้อง never-throw
- **การตรวจฝั่งคน:** query แถวได้ด้วย `listReconciliationRecords()` (lib เดียวกัน) — ควรผูกเข้าหน้า admin audit viewer ถัดไป

## Real Omise/Opn adapter — `tests/omise-real-adapter.test.ts` (audit fix #1, 2026-09-27)

- **กฎ (external audit #1):** ต้องมี e-payment จริง ไม่ใช่ mock ตลอดชีวิต — adapter เดิม throw `Real Omise API not implemented` นอก mock mode ทำให้ prod PromptPay เป็น 503 ถาวร (ลูกค้าเหลือทางเดียวคือโอนเงิน+ส่งสลิป) ตอนนี้ implement จริงแล้ว:
  - **PromptPay charge** — `POST {base}/charges` แบบ form-encoded (Omise ไม่รับ JSON สำหรับ nested source): `amount` เป็น **สตางค์** (LD-11 server-authoritative), `source[type]=promptpay` inline, `metadata[order_number]`; QR PNG อยู่หลัง secret-key auth → adapter **ดาวน์โหลดเอง server-side** แล้วส่งเป็น data URI ให้ browser; pending charge ที่ไม่มี scannable_code = typed error ไม่ใช่ checkout พัง
  - **Card charge + refund** — `card=token` + `return_uri` (3DS ผ่าน `authorize_uri`), refund `POST /charges/{id}/refunds`
  - **Auth + errors** — HTTP Basic `skey_xxx:` server-only; typed errors `OMISE_NOT_CONFIGURED/OMISE_TIMEOUT/OMISE_NETWORK_ERROR/OMISE_API_ERROR` (แปะ failure_code จาก gateway) — ไม่มี naked fetch exception หลุดออกไป
  - **Webhook signature สองแบบ** — รับทั้ง modern `t=<unix>,v1=<hex>` (HMAC บน `t+rawBody` — แบบที่ Opn ส่งจริงปัจจุบัน) และ legacy plain-hex; malformed header = false เสมอ (review L8 คงเดิม); ห้ามลืม: mock mode ยังผ่อน signature — **ห้าม**เปิด `NK_PAYMENT_MOCK=true` ใน prod (constructor ก็ fail-closed อยู่แล้ว)
  - **initiate route** — มี key จริง → charge จริง; ไม่มี key ใน prod → constructor throw → 503 fail-closed เหมือนเดิม; `PAYMENT_UNAVAILABLE` (not-implemented gate) เก็บไว้แค่เผื่อ deploy เก่า
- **เคส regression:** charge body ถูกต้อง (satang/source/metadata/auth header), QR มาเป็น data URI, pending ไร้ scannable_code → typed error, 4xx → `OMISE_API_ERROR` พร้อม code, network fail → `OMISE_NETWORK_ERROR`, 3DS `authorize_uri`, refund path, signature ทั้งสองแบบรับ/ปฏิเสธถูกต้อง (รวม uppercase hex, tampered body, garbage), webhook payload normalization (charge.complete/failed/unknown/junk), **prod + NK_PAYMENT_MOCK=true ต้องเดิน real path** (offline-safe ผ่าน dead port → `OMISE_NETWORK_ERROR`)
- **Sandbox check (คนรัน):** `node tmp/omise-sandbox-test.js` ด้วย `NK_OMISE_SECRET_KEY`/`NK_OMISE_WEBHOOK_SECRET` sandbox keys + dev server — สร้าง charge จริง, ดาวน์โหลด QR (`DUMP_QR=1` เซฟไฟล์ไว้สแกนจ่ายจริงได้), ยิง webhook ทั้ง signature ถูก/ผิด; **คีย์จริงใส่ใน Vercel เท่านั้น: `NK_OMISE_SECRET_KEY`/`NK_OMISE_PUBLIC_KEY`/`NK_OMISE_WEBHOOK_SECRET`** (ต้องตั้ง webhook URL ใน dashboard ของ Opn ด้วย)

## Production-review patch (2026-09-27, หลัง audit #1–#9)

- **[High] JSON-LD XSS (`tests/jsonld-xss.test.ts`)** — `JSON.stringify` ธรรมดาไม่ปลอดภัยใน `<script>`: product name/description (ซึ่ง catalogue_manager เขียนได้) ที่มี `</script>` ปิด tag แล้ว execute บน public origin — ตอนนี้ทุก inline JSON-LD ผ่าน `serializeJsonLd()` (escape `<` `>` `&` U+2028/2029 เป็น `\uXXXX` หลัง stringify — ทำใน replacer จะ double-escape) JSON decode กลับได้ค่าเดิม แต่ไม่มีทางปิด tag; **ต่อยอดที่ควรทำ:** ย้าย admin refresh token ไป HttpOnly cookie + CSP enforce ไม่มี unsafe-inline
- **[Medium] slip-verify recovery ต้องผ่าน claim helper (`tests/jsonld-xss.test.ts` + `payment-recovery.test.ts`)** — recovery เดิม updateMany ตรง ข้าม `claimOrderForConfirmation` → ออเดอร์ที่มีส่วนลดแล้วเจอ stock ไม่พอ ถูก park โดยไม่จด usage (global/per-customer) → resume แล้วส่วนลดถูกใช้ซ้ำได้; ตอนนี้ recovery claim ผ่าน helper เดียวกันกับ normal path (จดคูปองครั้งเดียว) — static guard กัน re-inline bare updateMany
- **[High] RLS deny-by-default (`prisma/migrations/20260927200000_rls_baseline`)** — ตาราง app ทุกตัว (รวม GiftCode/AdminUser/tokens) `ENABLE ROW LEVEL SECURITY` + REVOKE จาก `anon`/`authenticated`/`supabase_realtime_admin` (guard การมี role เพราะ CI ใช้ Postgres ธรรมดา); **ไม่มี permissive policy ใด ๆ** — ทุก access ต้องไหลผ่าน Next API; **ไม่ใช้ FORCE** (จะผูก owner = role ที่ Prisma connect แล้วแอปพัง); CI concurrency job เพิ่ม step verify ว่าทุกตาราง rowsecurity=true และ client role ไม่มี privilege เหลือ — **ยกเลิกแล้ว 2026-11-15**: ย้ายฐานข้อมูลไป MariaDB (ไม่มี RLS); ประวัติ migration เดิมอยู่ใน `prisma/migrations-archive-postgres/` และ `scripts/verify-rls.cjs` ถูกลบแล้ว — ⚠️ แต่ `.github/workflows/ci.yml` (job `Concurrency (DB races)`, step “Verify RLS baseline”) **ยังเรียกสคริปต์ที่ถูกลบนั้นอยู่** (ตรวจซ้ำ 15 พ.ย. 2569: `ls scripts/verify-rls.cjs` → No such file) ดังนั้น job นั้นจะแดงจนกว่าจะลบ step นี้ออก — **แก้แล้ว 2026-11-15**: ลบ step นี้ออกจาก `.github/workflows/ci.yml` แล้ว (job ไม่มี step อื่นที่เรียกสคริปต์นั้น) และ workflow ทั้งสามไฟล์ใน `.github/workflows/` ผ่านการ parse เป็น YAML
- **[Medium] Admin logout await revocation (`AdminTopBar.tsx`)** — เดิม fire-and-forget + navigate ทันที → refresh token ถูกขโมยยัง valid; ตอนนี้ await revocation (bounded 4s + keepalive) ก่อนเคลียร์ + navigate; ปุ่ม disabled ระหว่างทำ; ยังคงทำต่อ: ย้าย refresh token ไป HttpOnly cookie เพื่อปิดปัญหานี้ถาวร (รวมกับข้อ XSS ด้วย)
- **[Medium] Rate-limit degrade** — ตาม report: high-risk routes ควร fail-closed/degraded เมื่อ shared limiter ตาย + แยก low-risk read ที่ fail-open ได้ — **ทำแล้ว 2026-11-16:** `src/lib/rateLimit.ts:147-148` ทำให้ strict mode **เปิดเป็นค่าเริ่มต้น** (เดิมต้องตั้ง `NK_RATE_LIMIT_STRICT=true` เอง ถ้าลืม = degrade เงียบ ๆ ซึ่งคือช่องเดียวกับ MEDIUM-1) — เมื่อ Upstash ถูกตั้งแต่ยิงไม่ถึง (fetch throw หรือ HTTP 5xx) เส้น high-risk (`/api/v1/auth/`, `/api/v1/orders`, `/api/v1/payments`, `/api/v1/admin`, `/api/v1/legal/data-requests`, `/api/v1/cart`, ตาม `HIGH_RISK_ROUTE_PREFIXES`) ตอบ **503 `RATE_LIMITER_UNAVAILABLE`** (`:359-366`) ไม่ใช่ 429 จึงไม่ใช่ lockout ปลอม ⇒ low-risk read ยัง fail-open พร้อมหัว `X-RateLimit-Degraded: memory-fallback`; `NK_RATE_LIMIT_STRICT=off` เหลือไว้เป็นทางออกฉุกเฉินเท่านั้น — พิสูจน์ที่ `tests/admin-cookie-session.test.ts:327` (`fails closed by DEFAULT …`), `:366` (`escape hatch`), `:392` (`store answers 500`) — **ยังค้างฝั่ง infra:** production ยังไม่ได้ตั้ง Upstash เลย (`SHARED_ENABLED=false`) ดังนั้นตัวนับยังเป็น per-process ต่อ instance; นั่นคือเรื่อง credential/การตัดสินใจ ไม่ใช่โค้ด

## Production-review round 2 (2026-09-27, report ที่ faa515a) — `tests/review-fixes.test.ts`

- **[CRITICAL] Breadcrumb JSON-LD XSS** — รอบก่อน escape เฉพาะ `StructuredData` แต่ `Breadcrumb` ยังใช้ `JSON.stringify` ดิบ (`category` จาก attacker-controlled เข้า breadcrumb) — ปิดจบด้วย static guard ใน `tests/review-fixes.test.ts` ที่สแกนว่า **ห้ามมี `dangerouslySetInnerHTML={{ __html: JSON.stringify(` หลงเหลือ** ใน component ใด ๆ อีก; ตัวสแกนชุดนี้ต้องขยายเมื่อเพิ่ม JSON-LD ใหม่; **ค้างฝั่งโครงสร้าง:** admin refresh token ยังอยู่ localStorage (ต้องย้าย HttpOnly) และ CSP ยัง permit unsafe-inline
- **[High] เมลส่งโค้ดจริง** — `enqueueCodeDeliveryEmail(tx, order, delivered)` รับ plaintext codes จาก fulfilment แล้ว render ทุกโค้ด (template รับ `codes: string[]` ต่อบรรทัด); ลิงก์ใช้ `/orders/<confirmationUuid>` (id ภายใน = 404); `siteUrl()` fail-closed ใน production เมื่อไม่ตั้ง `NEXT_PUBLIC_SITE_URL` (เดิมตก localhost) — test assert ทั้ง codes/URL/id ใน outbox row
- **[High] coupon ห้ามกลืนเงินที่โอนแล้ว** — `claimOrderForConfirmation(..., { paidExternally: true })` สำหรับ path ที่เงินออกไปแล้วจริง (webhook จาก Opn / slip-verify / admin ที่ถือสลิป): coupon หมดอายุ/ถูกปิด/แพ้ usage race = **จด usage ตามจริง + log ดัง** แต่ไม่ throw (wallet/admin strict paths คงเดิม) — ทดสอบทั้ง strict/non-strict ครบ
- **[High] ประตูสร้าง order เป็น union** — Opn ตั้งค่าครบ **หรือ** manual transfer เปิด = สร้างได้ (เดิมต้องมี manual เสมอ → Opn-only ถูกล็อก); `isOpnConfigured()` probe แบบไม่ construct adapter; ไม่มีช่องทางเลย = 503 เหมือนเดิม
- **[High] webhook ตรวจ charge อิสระ** — signature ไม่ผ่าน ≠ ทิ้ง event อีกต่อไป: `retrieveCharge()` ดึง charge จาก Opn API แล้ว verify **livemode/amount/status** ก่อนใช้ (ตาม model ที่ Opn แนะนำ); payload จาก webhook ถูกแทนด้วยข้อมูลจาก source of truth; ปลอมไม่ได้ (id ไม่รู้จัก/ยอดไม่ตรง/livemode คลาด = discard)
- **[High] migration ติด deploy gate** — vercel `buildCommand` รัน `prisma migrate deploy` ก่อน build (ต้องมี `DATABASE_URL` แบบ direct ใน build env); migration ล้ม = deploy ล้ม
- **[Med] Build job depend ครบ** — `needs: [lint, test, audit, concurrency-tests]` — check ใดตก build (และ deploy ที่ตามมา) ไม่เกิด
- **ค้างต้องทำฝั่งคน/infra:** ย้าย admin refresh token → HttpOnly cookie; CSP enforce ตัด unsafe-inline; DNS `nong-kati.com`/`.co.th` (ยัง NXDOMAIN ทั้งคู่) + ตั้ง `NEXT_PUBLIC_SITE_URL` เป็น domain จริง; ยืนยันว่า Vercel Production ชี้ branch master; Upstash Redis ใน prod (rate limit ยัง degrade ต่อ instance); pin actions เป็น commit SHA; branch protection

## Cookie-backed admin sessions + hardening (2026-09-27, review round 3) — `tests/admin-cookie-session.test.ts`

**CRITICAL-1 ปิดสมบูรณ์ (HttpOnly cookies):** access/refresh token ของแอดมินไม่อยู่ใน `localStorage` อีกต่อไป —
อยู่ใน cookie `HttpOnly; SameSite=Lax; Secure(prod)` (`nk_admin_at` 15 นาที, `nk_admin_rt` 30 วันเมื่อจดจำ /
browser-session เมื่อไม่จดจำ) ที่ JS อ่านไม่ได้ XSS จึงขโมย session ไม่ได้ ส่วนที่เหลือ:

- **ทุก admin API ยังรับ `Authorization: Bearer`** (43 route ผ่าน `getAdminToken()` — Bearer มาก่อน, cookie fallback) ดังนั้น scripts/tests/แอดมิน API ภายนอกไม่พัง
- **Markers ไร้ความลับ** `nk_admin_flag`/`nk_admin_exp` (ไม่ httpOnly) ให้ client รู้ว่ามี session/ก่อนหมดอายุ — ไม่มี token หลุดเข้า JS
- Refresh/logout/2fa จัดการ cookie ครบ: rotate พร้อมกัน, dead refresh = เคลียร์ cookie, ตอบกลับ browser แบบไม่ echo token
- **⑤ MEDIUM-1 strict limiter:** `NK_RATE_LIMIT_STRICT=true` → high-risk routes (auth/orders/payments/admin/pdpa/cart) **fail-closed 503 `RATE_LIMITER_UNAVAILABLE`** เมื่อ Upstash ล่ม (แทนที่จะยอมให้แต่ละ instance มี counter เอง); low-risk (products) ยัง fail-open + header `X-RateLimit-Degraded`
- **③ HIGH-4 diagnostics:** `GET /api/v1/internal/build-info` (internal token หรือ admin JWT) รายงาน `gitSha` (vercel inject `GIT_SHA`), migration ล่าสุดที่ finished จริง, RLS per-table — ไม่มี secret/PII; ใช้เทียบ SHA↔deploy↔DB ตอน release
- **② CSP staged:** `NK_CSP_STRICT=true` → ตัด `unsafe-inline` ออกจาก script-src (JSON-LD เป็น data-only script ไม่กระทบ) — เปิดใน preview ก่อน แล้วค่อย enforce ใน prod
- **④ Actions pinned:** `actions/checkout|setup-node|upload-artifact` ล็อกเป็น commit SHA (major v4 เดิม) + comment กำกับ

Test: 14 เคส — Bearer/cookie resolution, HttpOnly+markers, browser-session cookie, clear ครบทุกชื่อ, rotation ไม่ echo token, dead refresh เคลียร์ cookie, logout เคลียร์แม้ไม่มี body, strict 503/fail-open, build-info 401/token/RLS drift

## Roadmap hardening (2026-09-27, §1–§6) — `tests/roadmap-hardening.test.ts`

**§1 ปิดช่องโหว่ครบวงจร:**

- **CSP enforced + nonce (default ON ใน prod):** middleware ออก `script-src 'self' 'nonce-<per-request>'` **ไม่มี `unsafe-inline`** — Next.js รับ nonce จาก request CSP header (official pattern) ส่วน theme pre-paint init ย้ายเป็น static file `/theme-init.js` (`<Script strategy="beforeInteractive">`) JSON-LD เป็น data-only script ไม่กระทบ Escape hatch: `NK_CSP_UNSAFE_INLINE=true` คืนพฤติกรรมเดิมโดยไม่ต้องแก้โค้ด, staging ยังใช้ `NK_CSP_REPORT_ONLY=true` ได้
- **Migration `20260927300000_revoke_stale_admin_sessions`:** revoke AdminSession ที่ยังมีชีวิตทั้งหมด (kill session ที่อาจรั่วจาก XSS ก่อน deploy cookies) — แอดมินต้อง login ใหม่หนึ่งครั้ง

**§2 เมล reliable:** Resend รับ `Idempotency-Key` (outbox ส่ง key ของแถวให้ provider — ยิงซ้ำไม่มีวันได้เมลซ้ำ) + outbox ที่หมดทางหายใจ (8 attempts) เขียน audit row `email_outbox_dead_letter` = alert ที่มองเห็นนอก log (never-throw)

**§4 gate = union:** `src/lib/paymentChannels.ts` — `resolvePaymentChannels()` รวม **Opn / manual transfer / wallet** (wallet = มี customer session ที่ valid) ไม่มีช่องทางใดเลย → 503 NO_PAYMENT_CHANNEL (matrix ครบใน test: Opn-only / manual-only / wallet-only / ว่าง)

**§5 release identity:** `GET /api/v1/version` — public, ตอบ `{gitSha, gitRef}` เท่านั้น (GIT_SHA inject จาก vercel.json); ตัวเต็ม (migration/RLS) ยังอยู่หลัง auth ที่ `/api/v1/internal/build-info`

**§6 operations:**

- `GET /api/v1/admin/reconciliation` (perm `orders:read`) — queue ของ operator: payment reconciliation rows (**resolved ดูจากสถานะ order ปัจจุบัน**), email dead letters, และ **webhook-gaps** (order `pending_payment` ที่มี attempt `succeeded` = เงินเข้าแต่ order ค้าง)
- `GET /api/v1/internal/ops-health` (internal token/admin JWT) — สัญญาณ uptime: paid-unfulfilled, dead letters, open reconciliations, stuck-sending emails, migration state, limiter mode (shared/memory/strict)
- §3 state machine: คงสถานะ `pending_payment → completed | pending_manual_fulfilment | refunded` เดิม (reconciliation row คือ exceptional state อยู่แล้ว) — การเพิ่ม enum กลางคันจะทำให้ทุก consumer ต้องรู้สถานะใหม่โดยไม่มีผลประโยชน์เชิงความปลอดภัย

Test: 14 เคส + static guards (ไม่มี inline script ใน layout, migration SQL รูปแบบถูก, gate ใหม่)

## Reconciliation UI + operator re-run (2026-09-27, ต่อยอด roadmap §6) — `tests/reconciliation-rerun.test.ts`

- **หน้า `/management/reconciliation`** (nav `orders:read`) — คิวงานของ operator 3 ตาราง: การชำระที่ต้องดำเนินการ (resolved ดูจากสถานะ order ปัจจุบัน), อีเมล dead-letter, และเงินเข้าแต่ออเดอร์ค้าง (webhook gaps) — ปุ่ม **ส่งมอบอีกครั้ง** ต่อรายการ + ปุ่ม **ส่งใหม่ทั้งหมด** ของ outbox drain
- **`POST /api/v1/admin/reconciliation/[id]/rerun-fulfilment`** (perm `orders:write` — เข้า authz matrix แล้ว):
  - claim = **CAS บนสถานะ order** (`pending_payment`|`pending_manual_fulfilment` → `payment_confirmed`) — แพ้ race = 0 แถว → อ่านสถานะจริงแล้วตอบตามผล (completed = 200 ตามสถานะ, อื่น ๆ = 409) — double-allocation เป็นไปไม่ได้ตามเงื่อนไขเดียวกับ fulfilment
  - fulfilment strict + settle attempt `pending → succeeded` + **ทั้งหมดใน tx เดียว** (Serializable) — เมล code_delivery เป็น outbox row unique ต่อ order ลูกค้าไม่มีทางได้เมลซ้ำ
  - ตอบตรงไปตรงมา: `ALREADY_SETTLED` (completed/refunded) 409, `UNEXPECTED_STATUS` 409, `ORDER_NOT_FOUND` 404
  - INSUFFICIENT_STOCK → recovery park ที่ awaited+verified (ตาม audit #4); recovery พัง → evidence ใหม่ผ่าน `recordPaymentReconciliation` + 500 `RECONCILIATION_REQUIRED`; ความล้มเหลวอื่น → evidence + 500 `RERUN_FAILED` — ไม่มี success ปลอมแม้แต่บรรทัดเดียว
- **เคส regression (11):** gate 401/403/404, ALREADY_SETTLED/UNEXPECTED_STATUS ไม่แตะ fulfilment, happy path (ส่งมอบ 2 โค้ด + settle + drain), resume ไม่ re-settle, race แพ้รายงานสถานะจริง, stock ไม่พอ → park กลับ, park พัง → evidence+500, unexpected → evidence+500

## Coupon per-customer cap — wallet pay path (2026-10-03) — `tests/wallet-coupon-race.test.ts`

`perCustomerLimit` เป็นค่าที่แอดมินตั้งได้ต่อคูปอง (`null` = ไม่จำกัด) และเดิมถูกenforce แบบ read-then-act ใน `claimOrderForConfirmation` (นับแถว `CouponRedemption` แล้วเทียบกับ limit) — ที่ Read Committed ลูกค้าคนเดียวกันกดจ่ายเงินกระเป๋า 2 ออเดอร์พร้อมกันจะอ่าน count เห็นค่าเดียวกันแล้วทั้งคู่ commit ได้ → เกิน `perCustomerLimit` (ต่างจาก `usageLimit` ที่ปลอดภัยเพราะใช้ conditional update เป็น atomic guard)

- **ทางแก้:** `pay-wallet` รัน transaction ที่ `isolationLevel: 'Serializable'` และ retry เมื่อเจอ P2034 (`runWalletPayment`, mirror `runStaffMutation` ใน `api/adminStaff.ts`) — เป็นจุด claim แบบ strict จุดเดียวที่ยังเป็น Read Committed; call site อีก 6 จุดเป็น `paidExternally` (soft — cap แค่ log ไม่ throw) หรือ Serializable อยู่แล้ว
- **gate 5 เคส:** transaction ขอ Serializable · P2034 ถูก retry แล้วคืนผลของรอบที่ retry · error ที่ไม่ใช่ P2034 ไม่ถูก retry · P2034 ครบ 3 รอบแล้วหยุด (ไม่วนไม่จบ) · balance guard ยังมาก่อน coupon check เสมอ · retry แล้วห้ามหักเงินซ้ำ (`customer.updateMany` + `topUpLog.create` รันครั้งเดียว)
- **ไม่ได้ใช้ `@@unique([couponId, customerId])`:** constraint อ่านค่า `perCustomerLimit` ไม่ได้ จึงกด cap ทุกคูปองให้เหลือ 1 และ error จะถูก catch ที่ `orders.ts:540` กลืนเป็น idempotent retry — cap จะผ่านโดยไม่มีใครรู้ตัว
- **ข้อจำกัดที่ต้องรู้:** เทสต์นี้ mock prisma จึงพิสูจน์แค่ "route ขอ Serializable + retry ถูก" **ไม่ได้** พิสูจน์ว่า DB serialize จริง — ต้องมี real-Postgres test ถึงจะปิด gap นี้
## Coupon cap guard — real `claimOrderForConfirmation` (audit fix 3) — `tests/coupon-cap-race.test.ts`

gate W พิสูจน์ wiring (route ขอ Serializable + retry P2034) ด้วย claim ที่ mock — ถ้าใครลบ guard `mine > per` ใน `claimOrderForConfirmation` เทสต์ W ยังเขียวอยู่ดี ชุดนี้จึงรัน helper จริงกับ tx mock ที่คุมค่าได้

- **3 เคส:** อ่าน count เกิน cap แบบ strict → throw `COUPON_PER_CUSTOMER_LIMIT` · อ่านตรง cap พอดี → สำเร็จ + สร้าง redemption แถวเดียว · claim พร้อมกัน 2 ครั้งบน order เดียวกัน → confirm ครั้งเดียว (conditional `updateMany` first-wins อีกรายได้ `null`)
- **negative control แล้ว:** ลบ guard ชั่วคราว → เคสแรกแดงทันที แล้ว restore กลับ (เขียว 3/3)

## Coupon per-customer cap — REAL Postgres (2026-10-03) — `tests/coupon-cap-concurrency.test.ts`

> **สถานะ: ยังไม่เคยรัน และยังไม่ได้ต่อเข้า CI.** เขียนขึ้นเพื่อปิด gap ที่ W ทิ้งไว้ (เทสต์ W mock prisma จึงพิสูจน์ได้แค่ว่า route "ขอ" Serializable — ไม่ได้พิสูจน์ว่า DB serialize จริง) แต่ยังไม่เคย execute แม้แต่ครั้งเดียว เพราะเครื่อง dev นี้ไม่มี Postgres (Docker daemon ไม่ทำงาน) — **อย่าคิดว่าผ่านจนกว่าจะเห็นผลรันจริง** รายการ gate จึงเขียนกำกับว่ายังไม่ต่อ CI โดยเจตนา การใส่เข้า job `Concurrency (MariaDB)` ต้องรันเขียวก่อน เพราะ job นั้นอยู่ใน `needs` ของ Build

- **ทำอะไร:** ยิง `POST /api/v1/orders/[id]/pay-wallet` พร้อมกัน **8 request** โดยลูกค้า **คนเดียว** กดจ่ายคูปองเดียวที่ `perCustomerLimit = 1` แล้วยืนยันว่า cap ถูกบังคับจริงบน DB จริง
- **assert:** สำเร็จพอดี 1 · อีก 7 ต้องได้ 409 `COUPON_PER_CUSTOMER_LIMIT` (code เดียวกับที่ checkout UI ใช้ fallback ไป PromptPay โดยไม่ใช้คูปอง) · `CouponRedemption` มี 1 แถว · `usageCount` = 1 · `TopUpLog` แบบ `wallet_spend` มี 1 แถว · wallet ถูกหักครั้งเดียวเท่ายอด 1 ออเดอร์ · ออเดอร์ที่ไม่ผ่านต้องกลับเป็น `pending_payment` ครบ (เงินหักแล้วทิ้งจะแย่กว่าบั๊กเดิม)
- **ทำไมต้อง 8 ไม่ใช่ 2:** request 2 อันอาจ serialize กันเองโดยธรรมชาติ — อันหลังจะเห็นแถว redemption ของอันแรกแล้วถูกปฏิเสธถูกต้อง **แม้โค้ดยังไม่ได้แก้** เทสต์แบบนั้นผ่านได้เปล่าๆ 8 อันที่ค้างพร้อมกันทำให้เกิด overlap แทบจำเป็น ซึ่งคือสิ่งที่ให้ assert นี้อำนาจจับ regression ได้จริง
- **stock ตั้งสูงกว่าจำนวน contender ตั้งใจ:** `pay-wallet` fulfil แบบ strict ถ้าของขาดจะได้ `INSUFFICIENT_STOCK` มาบังโค้ด coupon ที่เรากำลังจะ assert
- **ต้องมีอะไร:** dev server + Postgres จริง (`NK_TEST_BASE_URL`) — ไม่มีก็ skip เงียบๆ เหมือน `admin-concurrency.test.ts` ไม่ทำให้ `npm test` แดง
## Customer resend-email — 3 per order per hour (2026-10-03) — `tests/customer-resend-rate-limit.test.ts`

`resendOrderEmail` มี doc comment สัญญาว่า “3 resends per order per hour” มานานแล้ว แต่ body ไม่ได้ enforce อะไรเลย — เดินจาก order lookup ไปหยุดที่ provider ทันที ถ้า mount เป็น route จริงคือ endpoint ส่งอีเมลไม่จำกัด และแย่กว่านั้นคือเป็น **amplification**: ใครก็ตามที่รู้ orderId ก็สั่งให้อีเมลลูกค้าถูกยิงซ้ำได้เรื่อย ๆ

- **สิ่งที่สำคัญที่สุดคือ “ลำดับ” ไม่ใช่ตัวเลข:** quota ที่ check **ก่อน** ยืนยันอีเมล เป็นอาวุธ — ผู้โจมตีที่เดา orderId จะกินโควตาของเจ้าของจนหมด แล้วลูกค้าของจริงก็ติดล็อกตาม เคสนี้จึง assert เป็น “ยิงผิดอีเมล 10 ครั้ง โควตาของเจ้าของยังครบ 3” ไม่ใช่แค่ assert ว่า block ครบ 3
- **ใช้ limiter ตัวจริงจาก `lib/rateLimit`** (ไม่ใช้ counter เขียนเอง) เทสต์จึงพิสูจน์ code path เดียวกับที่ route จะใช้
- **`retryAfterSec` คือ “จำนวนวินาที” ไม่ใช่ epoch-ms** — `checkRateLimit` คืน `resetAt` มาเป็น timestamp ถ้าส่งตรง ๆ client จะถูกบอกให้รอ ~1.8 ล้านล้านวินาที (เทสต์จับได้: `toBeLessThanOrEqual(3600)` แดงทันทีถ้าแก้กลับไปส่ง `resetAt` ดิบ)
- **admin path ไม่โดนจำกัด** — route หลังบ้านเรียก `sendOrderConfirmationEmail` ตรง ๆ (ไม่ผ่าน `resendOrderEmail`) เพราะผู้ดูแลที่กำลังแก้ปัญหาส่งไม่ถูกคุม และจุดนี้ทำให้ admin กับ customer ไม่แชร์โควตากัน
- **ที่ยังต้องเติมที่ route:** cap ต่อ order กันการยิงซ้ำไป order เดิมไม่ได้ ยังต้องมี per-IP limit (key ด้วย `getClientIp(req)`) ตาม pattern ของ magic-link / forgot-password ไม่งั้นยิงกระจายหลาย order จาก IP เดียวได้

## Admin resend-email — error contract (2026-10-03) — `tests/admin-resend-email.test.ts`

Route เดิมตอบ provider outage ด้วย `result.error` ดิบในช่อง `error` แต่ค่านั้นเป็น **ข้อความระดับ transport** จาก `lib/email/resend.ts` (`EMAIL_NOT_CONFIGURED: …`, `EMAIL_PROVIDER_ERROR: Resend 422 …`) ไม่ใช่ code ของ API นี้ ส่วน modal ในหลังบ้านแตก error ด้วย `msg.includes('EMAIL_SEND_FAILED')` → **ไม่มีวัน match** ข้อความที่เขียนไว้เจาะจงว่า "ผู้ให้บริการอีเมลอาจมีปัญหา" จึงเป็น dead code และทุก outage ไปตกที่ข้อความกลาง ๆ "ลองใหม่"

- **ทำไมถึงรอดมานาน:** ไม่มีอะไรแดง ก็จริง — route ยังตอบ 502 และยังไม่กล่าวอ้างว่าส่งสำเร็จ แค่**ความเจาะจงของข้อความที่ผู้ใช้เห็นหายไป** และหายเฉพาะในเคสที่เขียนข้อความนั้นไว้เพื่อ
- **ทางแก้:** `error` ต้องเป็น code ของ route (`EMAIL_SEND_FAILED`) ส่วนข้อความจริงของ provider ย้ายไป `detail` + log ฝั่งเซิร์ฟเวอร์ (ตัด 300 ตัวอักษร) แยก code ของ route ออกจากข้อความจริงของ provider ไว้ใน `detail` เสมอ
- **gate 8 เคส:** ไม่มี token → 401 · role ที่ไม่มี `orders:write` → 403 และไม่ส่งเมล · order ไม่มี → 404 · ส่งสำเร็จ → 200 และ `sentTo` เป็น **อีเมลของออเดอร์เอง** เสมอ (ไม่ใช่ที่ผู้เรียกกรอก) · provider outage → `EMAIL_SEND_FAILED` + `detail` · provider ไม่ได้ตั้งค่า → ยังเป็น `EMAIL_SEND_FAILED` ไม่ใช่ชื่อ env var · **ข้อความ provider ที่มีคำว่า `FORBIDDEN` ปนอยู่ก็ยังต้องตอบ `EMAIL_SEND_FAILED`** · ข้อความยาวเกินถูกตัด
- **เคส `FORBIDDEN` ปนคือหัวใจของบั๊ก:** client แตก error ด้วย `includes(...)` ถ้าเอาข้อความ provider ไปใส่ `error` ตรง ๆ คำว่าใด ๆ ในนั้นจะพา UI ไปเข้าข้อความของ error อื่น — เคสนี้คือไปโทษว่าแอดมินไม่มีสิทธิ์ ทั้งที่จริงเป็นแค่ outage
- **ไม่ mock ตัวตรวจสิทธิ์:** ใช้ JWT จริงผ่าน `checkPermission` จริง — `verifyAdminJwt` อ่านแถว `admin_users` สดทุกครั้ง (ถ้าโดนลดสิทธิ์ token เดิมตายทันที) การ mock ทิ้งไปก็คือการถอดส่วนที่ควรตรวจออก ปลอดแค่ prisma, การหาออเดอร์ และการส่งเมล

## CI env secrets ต้องผ่านเกณฑ์เดียวกับที่โค้ดบังคับ (2026-10-03) — `tests/ci-env-secrets.test.ts`

job `Build` ตั้ง `NK_JWT_SECRET: ci-test-secret` (14 ตัวอักษร) ขณะที่ `src/lib/jwt.ts` ปฏิเสธการเซ็น/ตรวจ token ที่สั้นกว่า 32 ตัวด้วย `JWT_SECRET_TOO_WEAK` — **ไม่มีอะไรแดงเลย** เพราะ job นี้ยังไม่เคยรัน: มันอยู่หลัง gate ของ Security Audit ที่แดงอยู่ จึงเป็น `skipped` ทุก push และ build ผ่านเพราะ `next build` ไม่เคยเซ็น token จึงไม่เคยไปถึงบรรทัดที่จะ throw

- **รูปแบบบั๊กคือไม่ใช่ “ค่าผิด” แต่คือ “ค่าที่ผิดเฉพาะใน path ที่ยังไม่มีใครรัน”** วันที่ audit ถูกแก้และ job นี้ได้รันครั้งแรก มันจะผ่านด้วยโชค หรือเริ่ม throw โดยสาเหตุอยู่ไกลจากบรรทัดที่ต้องแก้
- **อ่านเกณฑ์จากซอร์ส ไม่เขียนซ้ำในเทสต์:** ดึง `MIN_SECRET_LENGTH` จาก `src/lib/jwt.ts` มาใช้จริง ๆ ถ้า gate เขียนตัวเลข 32 ซ้ำแล้วโค้ดเปลี่ยนเป็น 40 ทั้งสองฝั่งจะ “ถูก” พร้อมกันแต่ไม่ตรงกัน — ซึ่งคือทางที่บั๊กตัวต่อไปจะเข้ามา
- **gate ตัว guard เอง:** ถ้าหา `MIN_SECRET_LENGTH` ไม่เจอ เทสต์จะ **error พร้อมบอกว่าให้ไปแก้เทสต์ตาม** ไม่ใช่ผ่านเงียบ ๆ ทำให้การ refactor ที่ทำให้ gate ตาบอดต้องเป็นเรื่องที่เห็นผล
- **สแกนข้อความ ไม่ parse YAML — และนี่คือจุดที่สำคัญ:** `js-yaml` มีใน `node_modules` แต่เป็น transitive dep ของ eslint เท่านั้น (ยังมี `.pnpm-store` อยู่ข้าง ๆ) การพึ่งมันคือผูก gate ไว้กับ npm hoisting แต่ที่สำคัญกว่า regex ตรวจได้**คุณสมบัติที่แข็งกว่า** คือ “ไม่มีค่าผิดที่ไหนเลย” ไม่ใช่ “ไม่มีค่าผิดใน env block ที่ผมนึกไปเช็ก” — บั๊กนี้เกิดเพราะ **secret ของ job `Build` อยู่ระดับ step ไม่ใช่ระดับ job** การไล่ดูแค่ระดับ job จึงมองข้าม ส่วนการนับบรรทัดไม่สนระดับการเยื้อง
- **gate 5 เคส:** ทุกค่า literal ผ่านเกณฑ์ (พร้อมอ้างอิง `ไฟล์:บรรทัด` ในข้อความแดง) · ไม่มีค่าที่เป็น block scalar หรือว่าง (พวกนั้น parse ผ่านแต่เป็นกับดักตอนรัน) · ค่าที่เป็น `${{ secrets.X }}` ระบุชื่อไว้ว่าเช็คไม่ได้ แทนที่จะผ่านเงียบ · job `Build` ยังต้องมี JWT secret อยู่จริง (กันการแก้ปัญหาด้วยการ “ลบทิ้งไปเลย” ซึ่งจะทำให้ build เซ็น token ไม่ได้โดยไม่มีใครเห็น) · พบเกณฑ์ entropy ในซอร์สจริง
- **mutation ยืนยันแล้ว:** คืนค่าเดิม 14 ตัวอักษร → แดง 2 เคสพร้อมชี้ `ci.yml:120 / 188 / 309` · ตั้ง gift-code key เป็น `deadbeef` → แดง · เปลี่ยนชื่อ `MIN_SECRET_LENGTH` → แดงพร้อมข้อความบอกวิธีแก้

## Combobox keyboard (2026-10-04, WCAG 2.1.1) — `tests/combobox-keyboard.test.ts` + `e2e/smoke.spec.ts`

กล่องค้นหาทั้งสอง (navbar และ `/search`) ประกาศสัญญา ARIA ครบทั้งชุด — `role=combobox`, `aria-expanded`, `aria-controls`, listbox ที่มี `role=option` — แต่**ไม่ได้ทำอะไรตามสัญญานั้นเลย** มีแต่ Escape กับเมาส์ ผู้ใช้คีย์บอร์ดหรือ screen reader **ไม่มีทางไปถึง suggestion ใดๆ ได้เลย** ทั้งที่ ARIA ประกาศว่ามี ผิด WCAG 2.1.1 (Keyboard) และแย่กว่าที่ฟังเป็นเพราะ ARIA บอกผิดว่ามีการนำทางอยู่

- **ตัดสินใจแยกเป็น pure function (`resolveComboboxKey`) เพราะ repo นี้ไม่มี DOM test environment** — vitest รัน `environment: 'node'` ไม่มี jsdom/testing-library ถ้าเทสต์ hook ผ่านการ render ล้วนๆ มันจะเทสต์ไม่ได้เลย: pure function โดน unit เทสต์ครบทุกเคสใน `tests/combobox-keyboard.test.ts` ส่วนผลข้าง DOM (`aria-activedescendant` ถูกเรนเดอร์จริง, `scrollIntoView`, keypress จริงวิ่งเข้าถึง input) โดน e2e จับใน `e2e/smoke.spec.ts` ที่ยิง key จริงในเบราว์เซอร์จริง **เทสต์เขียวฝั่ง unit พิสูจน์แค่ว่าคณิตถูก มีแต่ e2e เท่านั้นที่พิสูจน์ว่าต่อสายถูก**
- **Enter ต้อง fallthrough ไม่ใช่กลืนทิ้ง:** ตอนไม่มีอะไรถูกไฮไลต์ Enter ต้องปล่อยให้ form submit ตามปกติ ไม่งั้นพฤติกรรมเดิม “Enter เพื่อค้น” จะหายไป นี่คือเคสที่ naive implementation จะพังเงียบๆ และมีเทสต์กันไว้
- **index เก่าต้องปลอดภัย:** ถ้ารายการย่อลงตอนที่ผู้ใช้กดลูกศรอยู่ Enter ต้อง commit ไม่ใช่ select index ที่ไม่มีอยู่จริง
- **ไม่แย่ง Home/End และ Tab:** ในช่องพิมพ์สองปุ่มนี้เป็นของ caret ข้อความ การไปยึดจะทำให้แก้ข้อความกลายเป็นการเลื่อนลิสต์
- **คำค้นใน e2e ดึงจากแค็ตตาลจริง ไม่ hardcode** — CI seed คนละชุดกับ production และ endpoint ไม่ match สระ/substring ทั่วไป ลิเตอรัลที่ดูสมเหตุสมผลอย่าง `"a"` จะคืน 0 suggestion แล้วเทสต์ผ่านมั่วหรือพังวูบวาบ การถาม API ก่อนแล้ว `test.skip` พร้อม annotation คือเวอร์ชันเดียวที่โกหกไม่ได้
- **mutation ยืนยันแล้ว:** ถอด wrap-around → แดง · Enter ไม่เคย select → แดง 3 เคส · ลูกศรไม่ ignore เมื่อลิสต์ว่าง → แดง · ดัก Tab → แดง · ถอด `aria-activedescendant` ออกจาก DOM จริง → e2e แดง 3 จาก 4

## โครงสร้างเมนูแอดมิน 17 รายการ → 7 หมวด (2026-10-05) — `tests/admin-nav-sections.test.ts`

sidebar เดิมเป็นรายการแบน 17 รายการ พนักงานต้องเลื่อนหาหน้าที่ใช้ทุกวัน และงานที่เกี่ยวกันกัน (คำสั่งซื้อ / ประวัติเติมเงิน / Reconciliation) ถูกกระจายอยู่คนละที่ รวมเป็น 7 หมวดตามการออกแบบใหม่

- **URL เดิมทุกตัวไม่เปลี่ยนเลย** — เป็นการจัดกลุ่มที่ชั้นการแสดงผลอย่างเดียว ไม่มีการลบ route ไม่มี redirect บุ๊กมาร์กและลิงก์ที่ staff เคยกดไว้ยังใช้ได้ เทสต์อ่าน `src/app/management/**/page.tsx` จริงแล้วยืนยันว่าเหลือเฉพาะ `login` กับ `dev-seed` ที่ไม่อยู่ในเมนู (ไม่ใช่หน้าที่หายไปเงียบๆ)
- **`dashboard:read` แยกออกมาจาก `reports:read`** — เดิม dashboard ต้องใช้ `reports:read` ทำให้ catalogue / order / support manager (คนที่ใช้หลังบ้านจริงทุกวัน) ไม่เห็นเมนูและถ้ากดก็ได้ 403 แต่ถ้าให้ `reports:read` เพื่อแก้อาการนั้น พวกเขาจะได้เห็น Analytics & Reports ด้วยซึ่งไม่ใช่ที่ต้องการ การแยก permission แก้อาการเข้าไม่ได้โดยไม่เปิดรายงานหลุด
- **role model ถูกถอดเป็นเทสต์ตารางตรงๆ จากที่ผู้ใช้เขียนไว้** — 3 กฎ (Order Manager เห็น Dashboard/Orders/Customers/Support · Catalogue Manager เห็น Dashboard/Catalog/Reports · Super Admin เห็นทั้งหมด) เป็นตาราง `ROLE_RULES` ที่ถอดคำพูดตรงๆ เทสต์นี้เขียนก่อนแก้ permission matrix แล้ว**แดงก่อน** พอดี เพราะก่อนหน้านี้มีเทสต์ชื่อว่า "matches the agreed role model" ที่ไม่ได้แตะกฎใดเลยแม้แต่ข้อเดียว
- **เทสต์ยืนยันสองอย่างแยกกัน ไม่ใช่ "ตรงทั้งหมด"** — (1) **ทุกหัวข้อที่ผู้ใช้ระบุ ต้องมองเห็น** และ (2) **ต้องไม่มีหัวข้อนอกเหนือ (ที่ระบุ + ที่มีอยู่เดิม)** เวอร์ชันแรกใช้ equality อย่างเดียว ซึ่งบังคับให้ต้อง**ลบสิทธิ์ที่มีอยู่เดิมออก**เพื่อให้เมนูตรงกับรายการ — นั่นคือการให้เทสต์มีอำนาจเหนือกว่าคำขอของผู้ใช้ ซึ่งผิด
- **สิทธิ์เดิมของ catalogue_manager ยังอยู่ครบ** — `coupons:read`/`coupons:write` ไม่ถูกแตะ เพราะกฎที่ผู้ใช้เขียนบอกว่า "เห็นหัวข้อเหล่านี้" ไม่ได้หมายความว่า "ต้องไม่มีสิทธิ์อื่นเลย" ผลที่ได้จริงคือ **catalogue_manager เห็น 4 หัวข้อ**: Dashboard · Catalog · ลูกค้าและโปรโมชั่น (มีแค่คูปอง เพราะไม่มี `customers:read`) · วิเคราะห์และรายงาน หัวข้อที่เพิ่มมานอกรายการคือหัวข้อที่**มีมาก่อนหน้างานนี้อยู่แล้ว** เทสต์บันทึกไว้ใน `PRE_EXISTING` และการลบสิทธิ์นั้นจะทำให้เทสต์แดง
- **หน้า dashboard กับ PII ถูกพิสูจน์จากตาราง permission ไม่ใช่รายชื่อที่เขียนไว้** — ทุก role ที่มี `dashboard:read` ถูกทดสอบอัตโนมัติ: ตัวที่ไม่มี `customers:read:full` ต้องได้อีเมล์หมุก **ทั้ง payload** ตัวที่มีก็ได้อีเมล์จริง `catalogue_manager` เพิ่งเข้ากลุ่มนี้เพราะได้ `dashboard:read` และถูกจับโดยอัตโนมัติโดยไม่ต้องแก้เทสต์
- **หัวข้อ (section) โผล่เมื่อ "ลูกที่มองเห็นอย่างน้อย 1 อัน" ไม่ใช่ตาม permission ของหัวข้อเอง** — เวอร์ชันแรก gate หัวข้อ "ลูกค้าและโปรโมชั่น" ด้วย `customers:read` ผลคือ **catalogue_manager หายคูปองทั้งที่เขาบริหารคูปองอยู่**
- **active route ต้อง match ยาวสุด** — โค้ดเดิมใช้ `startsWith()` เดียว ทำให้ `/management/reports/customer-sales` ไฮไลต์ทั้ง "รายงาน" และ "ยอดซื้อรายคน" พร้อมกัน ตอนนี้เลือก href ที่ยาวที่สุด และ `/management/report` ไม่เผลอไฮไลต์ `/management/reports` ด้วย
- **`aria-current` ต้องไม่โกหก (เจอจากการเล่นจริง)** — sidebar แบบย่อเคยประกาศ `aria-current="page"` ให้ไอคอนหัวข้อเสมอ เช่นยืนอยู่ที่ `/management/reports/slow-stock` แต่กลับประกาศว่า `/management/analytics` คือ "หน้าปัจจุบัน" ทั้งที่ผู้ใช้ไม่ได้อยู่ที่นั้น screen reader จึงบอกผิดตำแหน่ง `ariaCurrentFor(pathname, node)` แยกให้ชัดว่า **`page`** คืออยู่หน้านั้นจริง · **`location`** คืออยู่ภายในกิ่งนั้น · ไม่มีค่าเมื่อไม่เกี่ยว จุดสำคัญคือไอคอนหัวข้อชี้ไปที่ **หน้าแรกของหัวข้อ** ซึ่งเป็น *พี่น้อง* ของหน้าที่ผู้ใช้ยืนอยู่ ไม่ใช่บรรพบุรุษ การเทียบแค่ prefix ของ href จึงมองไม่เห็น ต้องถามว่าหน้าปัจจุบันอยู่ใน subtree ของ node นั้นหรือไม่
- **โครงสร้างที่เหลืออยู่ (อ่านก่อนแก้ sidebar)** —
  - `src/lib/adminNav.ts` เป็นเจ้าของ **ตรรกะทั้งหมด** ของเมนู: ต้นไม้ 7 หัวข้อ, การกรองตาม role, การหา active route, `aria-current` — ไม่มี React เลย ทดสอบได้ตรงๆ
  - `src/components/layout/AdminSidebar.tsx` รับผิดชอบ **แค่การเรนเดอร์** ทั้งแบบเต็มและแบบราง (rail) ใช้ `NavLinkRow` ตัวเดียวกันผ่าน prop `iconOnly`
  - `src/components/layout/AdminShell.tsx` เป็นเจ้าของ **state ที่เป็นค่ากำหนดของผู้ใช้** (`sidebarCollapsed`) ซึ่งเก็บใน localStorage เพราะ shell นี้ถูก mount ใหม่ทุกหน้า
  - `mobileNavOpen` **ตั้งใจไม่ persist** — ลิ้นชักเป็น state ชั่วคราว ถ้าค้างเปิดข้าม navigation หรือ reload จะผิดพฤติกรรม (และ `AdminSidebar` ปิดมันให้อยู่แล้วเมื่อ pathname เปลี่ยน)
- **rail ยุบแล้วต้องอยู่ยุบต่อ (เจอจากการเล่นจริง)** — `sidebarCollapsed` เคยเป็น `useState` ธรรมดาใน shell ที่ถูก mount ใหม่ทุกหน้า พอคลิกไอคอนใดก็ตาม sidebar กระโดดกลับมาเปิดทันที ตอนนี้เก็บใน `localStorage` (`nk_admin_sidebar_collapsed`) แล้วอ่านคืนหลัง mount จึงอยู่ข้ามทั้งการนำทางและการรีโหลด ทดสอบในเบราว์เซอร์จริงแล้วว่ายุบ 64px → คลิกไอคอนยัง 64px → รีโหลดยัง 64px และกดขยายแล้วรีโหลดก็กลับมา 256px (ไม่ค้างที่ยุบ)
- **rail แบบย่อต้องอ่านออกเป็นชื่อ ไม่ใช่แค่คำว่า "link"** — ตอนยุบเหลือ 64px แถวเมนูไม่มีข้อความเหลือเลย ถ้าชื่อมาจาก `title` อย่างเดียว screen reader จะพูดแค่ "link" ซึ่งคือการพังข้อ 4.1.2 (WCAG 2.2) ตอนนี้ `NavLinkRow` ตั้ง `aria-label={node.label}` **เฉพาะตอน `iconOnly`** ซึ่งไม่ใช่คำใหม่ที่แต่งขึ้น แต่เป็นชื่อหัวข้อที่มีอยู่แล้วใน `adminNav.ts` ส่วน **แบบเต็มไม่มี `aria-label`** เพราะมีข้อความให้อ่านอยู่แล้ว การใส่ทั้งสองอย่างคือชื่อกับข้อความที่มองเห็นอาจไม่ตรงกัน และ screen reader อ่านชื่อซ้ำ
- **ลิงก์ "กลับหน้าร้าน" ใน rail ก็เคยพึ่ง `title` อย่างเดียวเหมือนกัน** — `title` เป็นขั้นสุดท้ายของการคำนวณชื่อ (บาง screen reader ไม่อ่าน) เพิ่ม `aria-label` ให้ตรงกับแถวเมนู และไอคอน lucide ที่ Chrome ส่งออกเป็น `image` node ที่ไม่มีชื่อ ก็ใส่ `aria-hidden` (เป็นของตกแต่ง)
- **บทเรียนจากการวัดผิดวิธี (สำคัญกว่าตัวแก้)** — สคริปต์ตรวจรอบแรกรายงานว่าผ่าน 100% แต่จริงๆ ตรวจได้ **0 ลิงก์** เพราะกรองด้วย `node.url?.value` ซึ่ง CDP รุ่นที่ใช้อยู่ไม่คืนค่าให้ลิงก์เลย ผลคือเทสต์ที่ผ่านโดยไม่ได้ทดสอบอะไรเลย ตอนนี้เปลี่ยนไปเรียก `Accessibility.getPartialAXTree` ต่อ DOM node ตรงๆ ซึ่งได้ชื่อที่เบราว์เซอร์คำนวณจริง **และยืนยันจำนวนลิงก์มากกว่า 0 ก่อนตัดสินทุกครั้ง** รวมถึงพิสูจน์ด้วยการกด `Tab` จริงว่าลิงก์ใน rail เข้า focus ได้ครบและอ่านชื่อถูกต้อง (วัดจริง: rail 7/7 มีชื่อ · กด Tab ได้ครบทั้ง 8 ลิงก์ · แบบเต็ม 19 ลิงก์ มี `aria-label` 0 อัน และชื่อที่อ่านได้ตรงกับข้อความที่เห็นทุกอัน)
- **ที่ยังไม่ทำ (เจตนา ไม่ใช่ลืม)** — ไอคอน lucide ที่อยู่ในหัวข้อแบบเต็ม, ปุ่มปิดลิ้นชักมือถือ และลิงก์ส่งต่อเก็บเป็น `image` node ที่ไม่มีชื่ออยู่ รอบนี้แตะเฉพาะ rail ตามขอบเขต การไล่ `aria-hidden` ให้ครบทั้งไฟล์ควรแยกเป็นอีกงานที่มีขอบเขตชัดเจน
- **ผลข้างเคียงที่วัดได้แต่ยังไม่แก้:** `AdminShell` ยิง `GET /api/v1/auth/admin/me` ทุกครั้งที่ mount จึงเพิ่มขึ้น **1 ครั้งต่อการนำทางในหลังบ้าน** (วัดจริง: 3 ครั้งที่นำทาง = 3 ครั้งเพิ่ม) การย้าย shell ไปไว้ใน `src/app/management/layout.tsx` จะแก้ทั้งสองปัญหาพร้อมกัน แต่ต้องแก้ ~17 หน้าให้ถอด wrapper ออก จึงยังไม่ทำในรอบนี้
- **Dev Seed ถูกปิดทั้งหน้าใน production** — เดิมปิดแค่ API (404) แต่หน้าเว็บยังขึ้นและมีปุ่มตายอยู่ตรงนั้น ตอนนี้เพิ่ม server layout ที่ `notFound()` เมื่อ `NODE_ENV === 'production'`
- **สินค้าค้างสต๊อกเข้าจากหน้าคลังได้แล้ว** — ตามที่ขอให้ "staff จะลงมือที่นั่น" ใส่ลิงก์ในหัวหน้าหน้าคลัง และมีเทสต์กันไว้ว่า **ทุก role ที่เข้าคลังได้ต้องถือ `reports:read` ด้วย** ไม่งั้นลิงก์นี้คือ 403 ที่แน่นอน
- **ตัดโค้ดซ้ำ 2 จุด** — `subtreeHasMatch` มีอยู่สองฝั่ง (ใน `adminNav.ts` กับซ้ำอีกชุดใน sidebar) รวมเป็นตัวเดียวที่ export · rail แบบย่อและแบบเต็มใช้ `NavLinkRow` ตัวเดียวกันผ่าน prop `iconOnly` แทนที่จะเขียน `<Link>` + `aria-current` + class ซ้ำอีกชุด
- **พิสูจน์ด้วยเบราว์เซอร์จริงทุก role ไม่ใช่แค่ unit test** — ตัว admin shell ใช้ cookie `nk_admin_flag` + `nk_admin_exp` ในการ admit session แล้วดึง role จาก `GET /api/v1/auth/admin/me` การ stub แค่ endpoint นั้นจึง render เมนูของแต่ละ role ได้จริง **โดยไม่เขียนฐานข้อมูลเลย** ได้ผลตรงตามที่กฎระบุ: order_manager เห็น 4 หัวข้อ · catalogue_manager เห็น 3 หัวข้อ · super_admin เห็น 7 หัวข้อ
- **หมายเหตุเรื่อง PDPA:** หน้า PDPA **อยู่ใต้หัวข้อ "การดูแลระบบ" ตามที่ตัดสิน ไม่ย้ายไปฝ่ายสนับสนุน** เหตุผลคือ `pdpa:action` คือการอนุมัติ/ปฏิเสธคำขอเข้าถึง–ลบข้อมูลส่วนบุคคล ซึ่งเป็นการกำกับดูแล ไม่ใช่งาน triage ของฝ่ายสนับสนุน ตอนนี้ `pdpa:read` มีแต่ super_admin ที่ถือ ถ้าธุรกิจต้องการให้ support agent เห็นคำขอ PDPA ต้องตัดสินใจแยกเรื่องสิทธิ์นี้ชัดเจนก่อน ไม่ใช่แถมมากับการจัดกลุ่มเมนู

## ชุดอบรมหลังบ้าน (เผยแพร่ 5 ต.ค. 2569) — `tests/admin-training-artifacts.test.ts`

คู่มือ + วิดีโออธิบายเมนูหลังบ้านรูปแบบใหม่อยู่ที่ `webapp/nong-kati/admin-training/` — **อยู่นอก repo นี้โดยตั้งใจ** เพื่อไม่ให้ไฟล์ binary หลายสิเมกะไบต์ไหลเข้า remote สาธารณะ ผลข้างเคียงคือ **ไม่มีอะไรมาคุม** และของจริง 2 อย่างหลุดเข้าไปโดยไม่มีใครเห็น:

- **คำบรรยายทับกัน 8 ช่วง** — ทุก cue ใน `th.srt` เริ่มก่อน cue ก่อนหน้าจะจบราว 0.6 วินาที libass จึงวางซ้อนกัน **สองประโยคพร้อมกัน** วัดแล้วแถบคำบรรยายสูง 47px แทนที่จะเป็น 21px คนดูเห็นเป็นคำบรรยายซ้อนทุกช่วงเปลี่ยนบท แก้โดยตัด**ปลาย**ของ cue ให้เท่ากับต้นของ cue ถัดไป (ไม่ใช่เลื่อนต้น) เพื่อให้จังหวะที่หน้าเว็บกระโดดไปยังตรงกับคำบรรยายของตัวเองเสมอ
- **หน้าเว็บคัดลอกข้อเท็จจริงจากคู่มือมาอีกชุด** — `index.html` เคยเขียนหัวข้อ 7 หัวข้อ เมนูของแต่ละบทบาท และความกว้าง rail เอง แม้วันที่เขียนจะตรงกับคู่มือ แต่ไม่มีอะไรหยุดคนต่อไปแก้ไฟล์หนึ่งแล้วหน้าเว็บขัดกับอีกไฟล์แบบเงียบ ๆ ตอนนี้**คู่มือหมวด 0 เป็นเจ้าของข้อเท็จจริงชุดเดียว** และเกตนี้ยืนยันว่าหน้าเว็บจะไม่มีสำเนากลับมาโดยไม่ตั้งใจ

**ประตูที่รันทุก `npm test` (ไม่ต้องใช้เบราว์เซอร์ ไม่ต้องใช้เน็ต)**

| ตัว | บังคับว่า |
|---|---|
| D1 | หมวด 0 มีหัวข้อครบ 7 แถว และแถว role ครบ 3 บรรทัด (7 / 4 / 4) |
| D2 | รายการในสารบัญของหมวด 0 ชี้ไปที่หัวข้อจริง |
| D3 | หมวด 0 ยังเขียนไว้ครบสิ่งที่วิดีโออ้างว่าได้สาธิต (rail 64px · ลิ้นชักมือถือ · หมายเหตุ 403) |
| A1 | `index.html` ไม่คัดลอกข้อเท็จจริงใด ๆ จากหมวด 0 กลับมา |
| A2 | ทุก `href`/`src` ที่เป็นไฟล์บนดิสก์ใน `index.html` ต้องมีอยู่จริง |
| A3 | จำนวนบท = จำนวน cue และเวลาที่แต่ละบทกระโดดไปต้องอยู่ในช่วงของ cue ตัวเอง |
| S1 | `th.srt` ต้องไม่มีช่วง cue ที่ทับกัน และ cue สั้นที่สุดต้องยาวเกิน 1.5 วินาที |

**เกตนี้พังได้จริง — ทดสอบด้วยการใส่บั๊กกลับ ไม่ใช่แค่เขียนแล้วเขียว**

- ยืดปลาย cue 1 ให้ทับ cue 2 → S1 แดง: `cue 1 overruns cue 2 by 0.60s`
- ใส่คำว่า "การดูแลระบบ" กลับเข้า `index.html` → A1 แดง: `page restates "การดูแลระบบ"`
- ลบ beat หนึ่งแถว → A3 แดง: `expected 12 to be 13`
- เปลี่ยนลิงก์ `th.srt` เป็นชื่อที่ไม่มี → A2 แดง: `broken local references: th-subtitles.srt`

**ที่ยังตรวจอัตโนมัติไม่ได้ (ต้องรันเองก่อน burn ใหม่)** — การพิสูจน์ระดับพิกเซลว่าไม่มีคำบรรยายทับแถบเมนู และที่ตัวอักษรไทยเป็นตัวอักษรจริง (ไม่ใช่กล่อง `.notdef`) ต้องใช้ ffmpeg และใช้เวลาราว 90 วินาที จึงไม่รวมไว้ใน `npm test` แต่ทำซ้ำได้เองด้วยสองคำสั่งนี้ (ไม่ต้องพึ่งสคริปต์ภายนอก repo) — รันจากโฟลเดอร์ `webapp/nong-kati/admin-training/`:

```bash
# 1) เมนูด้านซ้ายกว้าง 272px — คำบรรยายต้องไม่มีพิกเซลของคำบรรยายตกในช่วง x < 272
ffmpeg -hide_banner -loglevel error -y -ss 5.0 -i admin-walkthrough-th.mp4 -frames:v 1 /tmp/frame.png

# 2) ดูด้วยตาจริงว่าเป็นตัวอักษรไทย ไม่ใช่กล่องสี่เหลี่ยม และไม่มีสองบรรทัดซ้อนกัน
ffmpeg -hide_banner -loglevel error -y -ss 5.0 -i admin-walkthrough-th.mp4 -frames:v 1 /tmp/frame.png
```

ถ้าจะ burn ใหม่ ต้องสร้าง `base.mp4` (คลิปตัดดิบไม่ทับซ้อน) ก่อน แล้วค่อย burn `th.ass` ทับ โดย `th.ass` ต้องตั้ง `PlayResX/Y` เท่าขนาดวิดีโอจริง (1280×800) — ถ้าไม่ตั้ง libass จะ scale จาก 384×288 ทำให้ `FontSize` และ `MarginV` ไม่เป็นค่าที่เขียนไว้จริง ๆ

## คู่มือฟีเจอร์ "เติมสต๊อกบัญชี" (5 ต.ค. 2569) — `tests/admin-restock-howto.test.ts`

`docs/admin-restock-howto-th.md` เป็นคู่มือไทยที่เขียน **เจาะหนึ่งฟีเจอร์** ไม่ใช่ทั้งหลังบ้าน (หมวด 3 ของคู่มือหลักย่อยหมดนี้แล้วและลิงก์ไปหาไฟล์นี้) ปัญหาที่เป็นแบบของมันคือ **อ่านเหมือนเอกสาร แต่ไม่มีใครเช็คว่าตรงกับโค้ดจริงหรือเปล่า** — ตอนเขียนพบว่าคู่มือหลักหมวด 3 ผิดไปแล้ว 3 จุด:

- **ปุ่มถูกเรียกผิด** — คู่มือเดิมบอกว่า "จัดการสต๊อก (ไอคอนรูปกุญแจ)" แต่ tooltip ที่พนักงานเห็นคือ **เติมสต๊อกบัญชี** และไอคอนเป็นกล่องพัสดุที่มีเครื่องหมาย `+`
- **ตัวคั่นถูกอธิบายผิดที่สุด** — คู่มือเดิมบอกว่าเลือก Comma / Semicolon / Tab ได้เมื่อข้อมูลเป็น `user,pass` จริง ๆ แล้ว **ปุ่มตัวคั่นถูก disable ในแบบสั้น และ route ไม่เคยอ่านค่า `separator` เลย** บล็อกแบบยาวถูกส่งให้ลูกค้าตามต้นฉบับเต็มก้อน (doc-comment ของ route เองยังเขียนคอมมิตแบบเก่าไว้ — เกตนี้ยืนยันเจตนานั้นไว้เป็น assertion)
- **ไม่บอกสิทธิ์เลย** — พนักงานจึงไม่รู้ว่าทำไม Order Manager กดแล้วได้ 403

| ตัว | บังคับว่า |
|---|---|
| RH1 | tooltip `เติมสต๊อกบัญชี` และชื่อหน้าต่าง `จัดการข้อมูลบัญชี` ตรงกับที่โค้ดเขียนไว้ |
| RH2 | หน้า **สินค้า** และ **คลังสินค้า** เปิด dialog ตัวเดียวกันจริง (คู่มือบอก 2 ทาง) |
| RH3 | สิทธิ์ที่ route ตรวจคือ `inventory:upload` และ **ตาราง role ในคู่มือตรงกับ `ROLE_PERMISSIONS` ทุก role ไม่ตกหล่น** (วนจากโค้ดจริง ไม่ต้องเขียนชื่อเอง) |
| RH4 | กฎแบบยาว = บรรทัดว่าง 2 บรรทัด (`blankRun >= 2`) และรายการตัวคั่นในคู่มือตรงกับ `SEPARATORS` |
| RH5 | **route ยังไม่อ่าน `separator` หลังแยก body เสร็จ** — ถ้ามีคนไปทำให้ตัวคั่นมีผลจริง เกตนี้จะแดงเพื่อให้แก้คู่มือพร้อมกัน |
| RH6 | การข้ามโค้ดซ้ำ · StockMove `restock` · เฉพาะแพ็กเกจที่เปิดใช้งาน (`NO_VARIANTS`) · เข้ารหัสก่อนเก็บ |
| RH7 | การแจกโค้ดวนรอบ (`order[cursor % order.length]`) และการล็อกแพ็กเกจด้วยชื่อที่ตรงเป๊ะ |
| RH8 | กับดักบรรทัดขึ้นต้นด้วย `ID:` / `Ref:` / `Order:` / `Inv:` ที่ถูกตัดทิ้งทั้งบรรทัด |
| RH9 | คู่มือหลักหมวด 3 ยังลิงก์มาที่นี่ และไม่มีข้อความเก่าที่อ้างว่าตัวคั่นใช้ได้ในแบบสั้น |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- แทรก `void separator;` ลงใน parser ของ route → RH5 แดง: `expected 'const apply = …' not to match /\bseparator\b/`
- เปลี่ยนแถว `| Catalogue Manager | ได้ |` เป็น `ไม่ได้` → RH3 แดง: `Catalogue Manager should read "ได้"`
- เปลี่ยนคำว่า `เติมสต๊อกบัญชี` ในคู่มือทั้งไฟล์เป็น `เติมสต๊อกโค้ด` → 2 เคสแดง
- คืนไฟล์แล้วรันซ้ำ → 25 เคสผ่าน

## บัญชีวางยาว + NO_VARIANTS หลุดถึงจอ (14 ต.ค. 2569) — `tests/bulk-stock-records.test.ts`

รีพอร์ตจริงจากลูกค้า (`freebuff-note-add-stock-error.md`): วางข้อมูลบัญชีแบบยาว (ONED/HBO MAX ตัวอย่าง supplier จริง) แล้ว dialog ขึ้น `ตอนนี้: 1 รายการ` + `0 ไอดี` + กล่องแดง `NO_VARIANTS` + ปุ่มบันทึกถูก disable — ตรวจแล้ว 2 คนละสาเหตุ:

1. **`NO_VARIANTS` ถูกต้องแล้วแต่บอกเป็นภาษาอังกฤษดิบ** — สินค้า fixture มี variant 60 ตัว แต่ `isActive:false` ทั้งหมด → route กรอง active ได้ 0 → 400 ก่อน parse (chain นี้ตรวจกับ DB จริงแล้ว) — ตอนนี้ `bulkErrorMessage` map เป็นข้อความไทย — รหัสที่ไม่รู้จักต้องไม่หลุด (fallback เสมอ)
2. **ตัวนับ client เคยนับผิด** — regex เดิมใช้ `[ \t]*` แต่ server ใช้ `l.trim()===''` (NBSP/zero-width จาก copy-paste ถือว่างฝั่ง server แต่ไม่ฝั่ง client) — ตอนนี้นับผ่าน `countBulkRecords` ที่ mirror loop ของ route เป๊ะ

| ตัว | บังคับว่า |
|---|---|
| BK1 | fixture จากโน้ตจริง: ONED บล็อกเดียวมี blank ข้างใน = 1 · HBO 2 บล็อกคั่น 2 บรรทัดว่าง = 2 · CRLF เท่ากันทั้งคู่ |
| BK2 | บรรทัดว่างที่เป็น NBSP ยัง split ถูก · blank เดียว = 1 ก้อน (by design) · ว่างเปล่า = 0 (placeholder ไม่นับ) |
| BK3 | `NO_VARIANTS` → ข้อความไทยไม่มีคำว่า `NO_VARIANTS` · รหัสแปลก → fallback · ข้อความ non-code (network) คงเดิม |
| BK4 | dialog ใช้ `countBulkRecords` + `bulkErrorMessage` จริงทั้ง 2 handler (regex เดิมถูกลบจริง) |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- คืน regex เดิมใน dialog → BK4 แดง (เจอ `[ \t]` split เดิม)
- ให้ catch block คืน `e.message` ตรง ๆ → BK4 แดง (นับ `bulkErrorMessage` ไม่ครบ 2)

## กวาดออเดอร์ที่ยังไม่จ่าย (5 ต.ค. 2569) — `tests/order-expiry-sweep.test.ts`

รีวิวหน้าร้านข้อ 2: checkout สร้างออเดอร์ `pending_payment` **จริง** ตั้งแต่กด "Continue" ก่อนลูกค้าจะยืนยันการจ่ายเงิน (`src/app/checkout/page.tsx` `handleContactSubmit` → `createOrder`) แต่ **ไม่มีโค้ดสักบรรทัดใน repo ที่หมดอายุมันได้** — `updateOrderStatus` (ปัจจุบันถูกลบแล้ว) เคยอนุญาต `pending_payment → expired` แต่ไม่มีผู้เรียกเลย และคิว inventory ที่ `mockQueue.ts` (ลบไปแล้ว) เคยเขียนไว้ว่า *"Reservation sweep (5min), expiry sweep (15min)"* มี `registerJobHandler` ที่ **ไม่เคยถูกเรียกที่ไหนเลย**

หมายเหตุสำคัญ: ตั้งแต่ 1.1.11 ออเดอร์ `pending_payment` **ถือของจริง** (นับยอดที่ยังไม่จ่ายใน transaction เดียวกับการสร้างออเดอร์) และ 1.1.13 เพิ่มเพดานอายุในคำขอนั้น การคืนของจึงเกิดสองทาง — อายุเกิน payment window แล้วหลุดจากผลรวมทันที และ sweep เปลี่ยนสถานะเป็น `expired` — ไม่มีการเขียน stock หรือตาราง reservation ใด ๆ ทั้งสิ้น (`createOrder` ตรวจเทียบ sellable, `src/lib/fulfilment.ts` หักตอนยืนยันการจ่าย) ไฟล์ mock reservation/delivery เดิมถูกลบแล้ว และเกตนี้ยืนยันว่า**ไม่** มีการแตะ stock จากฝั่ง sweep

| ตัว | บังคับว่า |
|---|---|
| EX1 | กวาดเฉพาะ `pending_payment` ที่เก่ากว่าหน้าต่างชำระเงิน (ค่าเริ่มต้น 30 นาที = `order_payment_timeout_minutes` ใน 06-database) และตั้ง `expiredAt` ที่ไม่เคยมีใครเขียนมาก่อน |
| EX2 | **`updateMany` ต้องย้ำ `status: 'pending_payment'` ใน `where` อีกครั้ง** — นี่คือ CAS ที่ทำให้ cron tick ปลอดภัยเมื่อชน webhook การจ่ายเงินพอดี ถ้ามีคนไปลบ predicate นี้ทิ้ง "ล้างโค้ด" ออเดอร์ที่จ่ายเงินแล้วจะถูกพลิกเป็น `expired` ได้ |
| EX3 | แข่งกันแล้วไม่ซ้ำซ้อน — `scanned > expired` คือสัญญาณว่า webhook ชนก่อน |
| EX4 | ทำงานเป็น batch ไม่ใช่ประโยคเดียวจบ (หนี้สต๊อกค้างครั้งแรกต้องไม่ล้ม) · รันซ้ำแล้วเป็น no-op |
| EX5 | **ไม่แตะสต๊อกและไม่แตะ gift code เลย** — ยืนยันด้วยการเรียกจริง ไม่ใช่อ่านซอร์สอย่างเดียว พร้อมดริฟต์การ์์ว่า `reservation.ts` ยังเป็น mock อยู่จริง |
| EX6 | route `/api/v1/internal/orders/expire` เหมือน drain ของอีเมลทุกประการ: 503 เมื่อไม่ตั้ง `NK_CRON_SECRET` (fail-closed) · 401 เมื่อ token ผิด · รับ admin JWT เพื่อกดจากแผง · clamp `?batch` |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ลบ `, status: 'pending_payment'` ออกจาก `where` ของ `updateMany` → EX2 แดง: `re-asserts status=pending_payment in the updateMany where-clause`

## แคตตาล็อกอันดับตามสต๊อก (5 ต.ค. 2569) — `tests/catalog-stock-ordering.test.ts`

- **กฎ:**
  - สินค้าที่มีสต๊อก > 0 ต้องมาก่อนสินค้าหมดสต๊อกเสมอ ไม่ว่าจะเรียงแบบไหน
  - การเรียงลำดับคำนวณจากชุดทั้งหมดก่อนตัดหน้า ไม่ใช่ตัดหน้าก่อนเรียง
  - สต๊อกรวมจาก variants ที่ active เท่านั้น
- **ที่มา:** review พบว่าการเรียงไม่เคยคำนึงสต๊อกเลย เพราะ query ไม่ fetch ฟิลด์ stock
- **วิธีแก้เมื่อแดง:** ตรวจสอบว่า catalogOrderSelect มี stock ใน variants หรือไม่

## Stored accounts — `tests/admin-stored-accounts.test.ts`

รีวิวหน้าร้านข้อ 3: หน้าหมวดหมู่เรียงด้วย `createdAt desc` ล้วน ๆ ไม่มีตัวเลือกเรียง ไม่มีฟิลเตอร์ และ**ไม่มี pagination เลย** (หน้า 1 เสมอ 24 รายการ) ส่วน `getCatalogProducts` มี 5 วิธีเรียงแต่ **ไม่วิธีไหนดูสต๊อกเลย** เพราะ ordering select เดิมดึงแค่ `variants: { select: { price: true } }` — ไม่มี `stock` ให้เรียงด้วยซ้ำ

สิ่งที่แก้: ย้ายการเรียงไปทับ **ทุก** sort (ไม่ใช่แค่เพิ่มตัวเลือกใหม่ เพราะการฝังสินค้าที่ซื้อได้ไว้ใต้ของที่หมด ต้องเข้าถึงไม่ได้แม้ "ลืมเลือก sort"), เพิ่ม sort `available` (มีของเยอะก่อน), เพิ่ม `?available=1` ที่หน้าหมวดหมู่และหน้าค้นหา, และเปลี่ยนหน้าหมวดหมู่ให้เรียงทั้งชุดแล้วค่อยตัดหน้า (เดิมใช้ `skip/take` ต่อหน้า ทำให้ลำดับข้ามหน้าไม่ตรงกัน)

| ตัว | บังคับว่า |
|---|---|
| CSO1 | **มีของมาก่อนของหมด ทุก sort ทั้ง 6** (แคสต์โหด: ของหมดชนะทุก key อื่น — ราคาถูก ราคาถูกสุด ฟีเจอร์ ใหม่สุด — แต่ยังต้องไปอยู่หลังของที่ซื้อได้) |
| CSO2 | variant ที่ `isActive: false` ถึงมีสต๊อกก็**นับเป็นไม่มีของ** เพราะ `createOrder` กรอง `isActive: true` — แคตตาล็อกห้ามโฆษณาของที่ checkout จะตอบ `OUT_OF_STOCK` |
| CSO3 | sort `available` เรียงตามสต๊อกมาก→น้อย |
| CSO4 | `?available=1` ใส่ predicate `{ some: { stock: { gt: 0 }, isActive: true } }` และไม่ใส่เมื่อปิด |
| CSO5 | **หน้า 2 ต่อจากหน้า 1 พอดี** — เรียงทั้งชุดครั้งเดียวแล้ว slice ไม่มีของซ้ำและไม่มีของหาย |
| CSO6 | deterministic — key ที่เท่ากันตกไปที่ชื่อแล้ว id กันสลับหน้า |
| CSO7 | **ordering select ต้องดึง `stock` กับ `isActive` จริง ๆ** — เคสนี้จับได้เฉพาะการดู shape ของ select เพราะ prisma mock คืนค่าที่เทสต์ให้เสมอ ไม่ว่า select จะเขียนอะไร |
| CSO8 | `getProductsByCategory` (ที่หน้าหมวดหมู่ใช้) stock-aware เหมือนกัน และไม่มี `skip/take` + `orderBy` ในดับของการเรียงแล้ว |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เปลี่ยน `byAvailability(a, b) || cmp(a, b)` เป็น `cmp(a, b)` → 4 เคสแดง
- ตัด `stock: true, isActive: true` ออกจาก ordering select → CSO7 แดง 2 เคส (เคสนี้แรกที่พังหลังเขียนเทสต์เสร็จแล้ว คือเคสที่เทสต์พฤติกรรมจับไม่ได้ — ต้องเพิ่ม CSO7 ถึงจะเห็น)

## บัญชีที่ต้องเปลี่ยนรหัสผ่าน (5 ต.ค. 2569) — `tests/admin-forced-password-change.test.ts`

ลูกค้าแจ้ง: **Super Admin** เปิดหน้าสินค้าแล้วเจอแถบแดง `INSUFFICIENT_PERMISSIONS` ทับ "0 รายการ" — แต่**เมนูด้านซ้ายยังครบทั้ง 7 หมวด** รีวิวแล้วไม่ใช่บั๊กตารางสิทธิ์ (super_admin ได้ `products:read` อยู่แล้ว) สาเหตุคือบัญชีนั้นมี `mustChangePassword = true` ค้างไว้

ห่วงโซ่ที่ทำให้เกิดอาการนี้ — และทำไมถึงไม่มีใครจับได้ทั้งที่ผ่าน 466 เทสต์:

1. `mustChangePassword` ตั้งไว้ (ครั้งแรกที่ล็อกอิน หรือถูกบังคับเปลี่ยนจากหน้าพนักงาน)
2. [`verifyAdminJwt`](../../webapp/nong-kati/nong-kati/src/lib/jwt.ts) **ตัดสิทธิ์ใน token ทิ้งทั้งหมด** — ตั้งใจให้รหัสชั่วคราวไม่ได้อะไรเลย
3. **เมนูข้างซ้ายเช็คด้วย role ไม่ใช่ token** (`visibleNav` → `roleHasPermission` → `ROLE_PERMISSIONS[role]`) เลยยังโชว์ครบทุกหมวด
4. **API เช็คด้วยสิทธิ์ใน token** ทุกตัวก็ 403 หมด → เมนูกับ API ขัดกันเอง และข้อความบอกว่า "สิทธิ์ไม่พอ" ทั้งที่ที่จริงคือ "ยังไม่ได้เปลี่ยนรหัสผ่าน"
5. **ไม่มีอะไรฝั่ง server บังคับเปลี่ยน** — มีแค่ `router.push` ฝั่ง client ในหน้า login ถ้าพลาด (หรือเข้าผ่าน bookmark) ก็ติดอยู่อย่างเดียว

ทำไมเทสต์เดิมไม่จับ: [`admin-authz-matrix.test.ts`](../../webapp/nong-kati/nong-kati/tests/admin-authz-matrix.test.ts) ฮาร์ดโค้ด `mustChangePassword: false` ไว้ทั้ง 53 endpoint × 6 role — **สถานะนี้ไม่เคยถูกทดสอบเลย** เลยไปถึง production แบบเขียว

| ตัว | บังคับว่า |
|---|---|
| FP1 | บัญชีที่ต้องเปลี่ยนรหัส **ยังถูกตัดสิทธิ์เหมือนเดิม** — งานนี้ไม่ได้ทำให้ประตูหลวมลง |
| FP2 | `verifyAdminJwt` ตั้งธง `passwordChangeRequired` เพื่อบอกเหตุผลจริง (ธงนี้อยู่ฝั่ง server ไม่ได้อยู่ใน token ที่เซ็น) |
| FP3 | `checkPermission` ตอบ `PASSWORD_CHANGE_REQUIRED` — **ไม่ใช่** `INSUFFICIENT_PERMISSIONS` |
| FP4 | การปฏิเสธสิทธิ์จริง (เช่น finance_viewer ขอ `products:read`) ยังตอบ `INSUFFICIENT_PERMISSIONS` เหมือนเดิม — สาขาใหม่ต้องไม่กวาดความผิดพลาดนี้ |
| FP5 | หน้าสินค้าตอบ 403 ด้วยโค้ดที่สุจริต **และไม่ leak รายการสินค้า** |
| FP6 | layout ยิง `/api/v1/auth/admin/me` (route นี้ auth-only ไม่ต้องมีสิทธิ์ — เพราะฉะนั้นถึงบัญชีที่ไม่มีสิทธิ์เลยก็ถามได้) แล้ว `router.replace` ไปที่ `/management/settings?tab=security` |
| FP7 | ยกเว้นเฉพาะหน้า settings ตรง ๆ ไม่งั้นจะวนลูป — และไม่รันตอนหน้า login |
| FP8 | การเช็คล้มเหลว **ห้าม** กลายเป็นการล็อกคนออก — 403 ของแต่ละ route ยังเป็นด่านสุดท้าย |
| FP9 | ทางออกยังเปิดอยู่: change-password ไม่ต้องมีสิทธิ์ · `changeAdminPassword` **ต้อง** เคลียร์ธงและ revoke session (ถ้าลืมเคลียร์ = เปลี่ยนรหัสแล้วยังล็อกอยู่ตลอด) · หน้า settings ไม่มี permission gate |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ถอด `passwordChangeRequired: true` ออกจาก `verifyAdminJwt` → FP1/FP3/FP5 แดง 3 เคส
- ลบบรรทัด `if (pathname === FORCED_CHANGE_EXEMPT_PATH) return;` ออกจาก layout → FP7 แดง (นี่คือบรรทัดที่กัน redirect วนไม่ให้)

## ดู / ปิดใช้งานบัญชีที่เก็บไว้ (5 ต.ค. 2569) — `tests/admin-stored-accounts.test.ts`

ลูกค้าถามว่า “เพิ่มบัญชีเข้าสินค้าแล้วดูยังไง ลบยังไง” — ปรากฏว่า **ฟีเจอร์นี้ถูกออกแบบและประกาศสิทธิ์ไว้แล้ว แต่ไม่เคยเขียนโค้ดจริง** มีทั้ง permission (`inventory:reveal`, `inventory:void`) และชื่อ route ในตารางมาตั้งแต่สมัยทำ inventory แต่โฟลเดอร์ route ไม่เคยถูกสร้าง

| ตัว | บังคับว่า |
|---|---|
| GC1 | `reveal` ถอดรหัสได้จริง (ทดสอบด้วย ciphertext จริง ไม่ใช่ตัวแทน) และ**เขียน audit ทุกครั้ง** — เพราะสิทธิ์ที่ไม่มีบันทึกถือว่าตรวจสอบย้อนหลังไม่ได้ |
| GC2 | **audit ห้ามมี plaintext** — ถ้าเขียนลง `diff` ก็เท่ากับถอดการเข้ารหัสทิ้งสำหรับข้อมูลที่อ่อนไหวที่สุดในระบบ |
| GC3 | บัญชีสถานะ voided/expired ตอบ **409 ไม่ใช่ 403** — คนที่เรียกมีสิทธิ์อยู่แล้ว แค่แถวนี้เปิดดูไม่ได้ 403 จะโกหก |
| GC4 | decrypt ไม่สำเร็จต้องตอบ 500 แบบไม่มีรายละเอียด ไม่รั่ว ciphertext หรือ key version |
| GC5 | `void` ทำ 4 อย่างใน**transaction เดียว**: พลิกสถานะ · ลดสต๊อก · เขียน StockMove · audit (audit ต้องอยู่ใน tx เดียวกัน) |
| GC6 | **CAS** — void ซ้ำต้องไม่ลดสต๊อกซ้ำ และขายไปแล้วห้ามถูกปิดเงียบ ๆ (409) |
| GC7 | รายการ masked ต้อง**ไม่หลุด plaintext** ออกไปทาง response แม้แต่ตัวอักษรเดียว |
| GC9 | การส่งบัญชีให้ลูกค้ารายตัว: ผูกกับ variant ที่ออเดอร์ซื้อจริงเท่านั้น · **ห้ามออเดอร์ที่ยังไม่จ่าย** · CAS · ไม่คืน plaintext · audit ใน tx เดียวกัน |
| GC8 | **ratchet: route ที่ประกาศใน `ROUTE_PERMISSIONS` ต้องมีไฟล์จริง** — ทิศทางที่เกตน์เดิมไม่เคยตรวจ |
| GC10 | แก้ไขบัญชีที่พิมพ์ผิด: เข้ารหัสใหม่ + **nonce ใหม่เสมอ** · hash ใหม่ · ชนบัญชีอื่นต้องตอบ 409 · **สต๊อกไม่ขยับ** · ขาย/จองแล้วแก้ไม่ได้ · ขวัญเหตุคือ `inventory:reveal` ไม่ใช่ `inventory:write` |

**GC10 — เรื่องนี้ค้างมาตั้งแต่รอบ GC:** มี "ดู" กับ "ลบ" แล้ว แต่**ไม่มี "แก้"** พิมพ์ผิดตัวเดียว = ต้องกินสต๊อกทิ้ง 1 ชุ้นผ่าน void ทั้งที่เป็นแค่ typo · `codeHash` เป็น UNIQUE ระดับทั้งระบบ ถ้าแก้ไปชนบัญชีที่มีอยู่แล้วต้องตอบ **409 DUPLICATE_CODE** ไม่ใช่ปล่อยให้ query พังเป็น 500 · nonce ห้ามใช้ซ้ำเด็ดขาด (GCM) และ audit ต้องเป็น `diff: null` เพราะค่า "ก่อนแก้" คือ plaintext เดิม

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ถอน `status: 'available'` ออกจาก CAS ของ void → GC5 แดง
- เปลี่ยน audit ของ reveal เป็น `diff: { before: { plaintext } }` → GC2 แดง
- แก้ `codeHash: nextHash` ใน edit เป็น `codeHash: code.codeHash` (เก็บ hash เก่า) → GC10 แดง (พิสูจน์แล้ว 5 ต.ค. 2569)

**GC8 เจอเจอะทันทีตอนรันครั้งแรก — เจอ route ประกาศไว้แต่ไม่มีอีก 8 ตัว** นอกจาก reveal/void ที่เพิ่งสร้าง: `PATCH products/:id/status` · `POST inventory/:id/upload` · `POST inventory/:id/codes` · `POST orders/:id/assign-code` · `PATCH customers/:id/tier` · `PATCH staff/:id/role` · `PATCH staff/:id/deactivate` · `GET dashboard/stats` — เก็บไว้ใน `KNOWN_UNBUILT` ในเทสต์ (ต้องลบทีละตัวเมื่อสร้างเสร็จ **รายการใหม่ที่โผล่เพิ่มจะทำให้เกตน์แดง**)

## Security Audit — แยก production (blocking) กับ dev (report) (2026-10-03)

job นี้แดงมาตั้งแต่รอบที่ 88 และเป็นเหตุผลที่ job `Build` ถูก `skipped` ทุก push — สาเหตุไม่ใช่ dependency ของตัวแอปแต่อยู่ใน **toolchain ฝั่ง dev** ทั้งหมด: `tailwindcss → micromatch/chokidar → braces` และ `eslint-config-next → fast-glob → micromatch → braces` ซึ่งรันแค่ตอน lint/build ไม่เคยรันใน production

- **`npm audit --omit=dev` = 0 ช่องโหว่** — ต้นไม้ production สะอาดจริง ไม่ใช่แค่คิดว่าสะอาด
- **แก้อันที่แก้ได้:** `brace-expansion@<=1.1.20` มี 1.1.21 ออกมาแล้ว → `overrides` แบบ **จำกัดขอบเขต** `"brace-expansion@<=1.1.20": "^1.1.21"` ต้องมี `@<=1.1.20` เพราะในต้นไม้มีทั้ง 1.1.18 (ผ่าน eslint ต้องแก้) และ 5.0.12 (ผ่าน @typescript-eslint ไม่ต้องแก้) ถ้าใส่ key เดี่ยว ๆ npm จะดัน 5.0.12 ลงมาเป็น 1.1.21 ซึ่งพัง minimatch@10
- **ที่แก้ไม่ได้เลย:** `braces` **ไม่มีเวอร์ชันที่แก้ได้เลยแม้แต่เวอร์ชันเดียว** — 3.0.3 คือเวอร์ชันล่าสุดที่เคยมีออกมา advisory ครอบคลุม `*` และสิ่งเดียวที่ npm เสนอคือ `tailwindcss@4` ซึ่งเป็น breaking major: ต้องเขียน Tailwind config ใหม่ + เปลี่ยน PostCSS + ตรวจ design-token gate ทั้ง 6 gate ที่สแกน class usage ใหม่ทั้งชุด — **ไม่ใช่การตัดสินใจที่ควรถูกบังคับให้เกิดจาก CI ที่แดง**
- **ดังนั้น gate แยกสองชั้น:** production ตรวจแบบ blocking (`--omit=dev`) คือของจริงที่รันบนเซิร์ฟเวอร์ ส่วน dev ไม่ block แต่**ไม่ซ่อน** — ออกเป็น `::warning::` พร้อมบอกว่าต้องแก้ด้วยอะไร และเก็บ `audit-report.json` เป็น artifact เหมือนเดิม
- **พิสูจน์ว่า gate ยังแดงได้ (ไม่ใช่ตรายประทับ):** ใส่ `lodash@4.17.15` ที่มี CVE ลง `dependencies` ชั่วคราว → gate exit 1 พร้อมชี้ `node_modules/lodash` แล้วคืนค่าเดิม
- **ผล:** `brace-expansion` 1.1.18 → 1.1.21 (eslint ได้) ส่วน 5.0.12 ของ @typescript-eslint **ไม่ถูกแตะ** · high ทั้งหมด 8 → 7 · lockfile เปลี่ยน 7 บรรทัด · eslint/tsc/345 tests/`next build` เขียว (สำคัญ: `brace-expansion` อยู่ในเส้นทาง `minimatch` ของ eslint เอง)
- **ค้างไว้ให้ตัดสินใจทีหลัง:** การย้าย Tailwind 3 → 4 จะเคลียร์ `braces` ได้ แต่เป็นงานระดับ migration ไม่ใช่งานแก้บั๊กความปลอดภัย อย่าให้ CI ตัดสินใจแทน

## FAQ rich-text answers (2026-10-14) — `tests/faq-richtext.test.ts`

คำตอบ FAQ ในหน้าแอดมินแก้ผ่าน contentEditable WYSIWYG (ตัวหนา + ลิงก์) เก็บเป็น HTML จำกัด — gate นี้ล็อก `src/lib/faqRichText.ts` ซึ่งเป็นจุดเดียวทั้งฝั่ง server (`PUT/GET /api/v1/admin/settings/faq` เรียก `faqAnswerValue` ตอน parse/normalize) และ client (หน้า `/management/faq` sanitize ก่อนส่ง, `FAQAccordion` sanitize ก่อน `dangerouslySetInnerHTML`):

- **Allowlist เท่านั้น:** `strong/b/em/i/u/a/br` เท่านั้น นอกนั้นถูกลบ — script/style/iframe/template ถูกทิ้งทั้งเนื้อหา ไม่ใช่แค่แท็ก
- **ลิงก์ต้องปลอดภัย:** `href` ต้องขึ้นต้น `https://` `http://` หรือ `mailto:` เท่านั้น (กัน `javascript:`) และทุกลิงก์ถูกบังคับ `target="_blank" rel="noopener noreferrer"`
- **Markup ที่เบราว์เซอร์สร้างตอนพิมพ์ Enter (`div/p/li`) ถูก normalize เป็น `<br />`** และเบรกต่อเนื่องถูกยุบ — ทำให้ข้อมูลที่วน editor แล้วไม่เพี้ยน และ plain text เดิมยังคงอ่านได้เหมือนเดิม
- **คำตอบที่ไม่มีข้อความจริง (มีแต่แท็ก) ถูกตีตก** ไม่ให้บันทึก (`faqAnswerValue` → `''`)

## FAQ section visibility toggle (2026-10-16) — `tests/faq-settings.test.ts`

ส่วนคำถามที่พบบ่อยในหน้าแรกมีสวิต์เปิด/ปิดจาก `/management/faq` — ค่าเก็บใน flag `enabled` ของ `SiteSetting['faq']` (row เดิมเขียนก่อนมี flag จึงต้อง default = visible) gate นี้ล็อก `src/lib/faqSettings.ts` ซึ่งเป็นจุดแปลงค่าเดียวของทั้ง server (`GET/PUT /api/v1/admin/settings/faq`) และ client (หน้า `/management/faq`):

- **row เก่าที่ไม่มี `enabled` → ยังแสดง** — flag หายไปไม่ใช่เหตุผลที่จะซ่อนร้านเงียบ ๆ (`parseFaqSettings` default `true`)
- **toggle ปิด/เปิดต้องไม่ลบคำถาม** — payload ที่ `items: []` (หรือไม่มี item ที่ใช้ได้) คืนคำถามเดิมพร้อม apply `enabled` ตัวเก่า `return current` ทิ้ง flag ซะเอง อันนี้คือบั๊กที่ gate จับ
- **save เฉพาะสวิต์ต้องผ่าน** — หน้า editor บันทึกได้แม้ไม่มีคำถาม (list ว่าง) เพราะ normalize กันไม่ให้ list ว่างล้างของเดิมอยู่แล้ว
- **วิธีแก้เมื่อแดง:** แก้ `src/lib/faqSettings.ts` ให้ flag กับ item ถูก apply แยกกัน อย่าแก้เทสต์ให้ตามโค้ดที่ผิด

## Trust-badge section settings (2026-10-16) — `tests/trust-badges.test.ts`

ส่วน "ทำไมต้อง Nong-Kati?" ในหน้าแรกแก้ไขได้จาก `/management/trust-badges` (หัวข้อ, สวิต์แสดง/ซ่อน, ไอคอน/หัวข้อ/คำอธิบายต่อป้าย, ลากจัดลำดับ) — ค่าเก็บใน `SiteSetting['trustBadges']` gate นี้ล็อก `src/lib/trustBadges.ts` ซึ่งเป็นจุดแปลงค่าเดียวของทั้ง server (`GET/PUT /api/v1/admin/settings/trust-badges`, `getTrustBadgesSettings` ใน `lib/data.ts`) และ client (หน้า `/management/trust-badges`):

- **row หาย/JSON พัง → ใช้ชุดเริ่มต้นเดิม** — ต่างจาก FAQ (ที่ row ว่าง = ปกติ) เพราะข้อมูลเสียห้ามลบป้ายความน่าเชื่อถือออกจากหน้าแรกเงียบ ๆ
- **icon เก็บเป็น key เท่านั้น** (ไม่ใช่ markup) — key ที่ไม่อยู่ใน allowlist fallback เป็น `shield` ไม่ใช่ทิ้งทั้งป้าย
- **toggle/หัวข้อ ต้องรอดแม้ payload ไม่มี item ที่ใช้ได้** — ปิดส่วน/เปลี่ยนหัวข้อพร้อม `items: []` ต้องไม่ลบป้ายที่บันทึกไว้ (บั๊กเดียวกับที่ gate ของ FAQ จับ)
- **cap 8 ป้าย + trim/ตัดความยาว** — ป้ายไร้หัวข้อถูกตีตกตอน normalize
- **วิธีแก้เมื่อแดง:** แก้ `src/lib/trustBadges.ts` อย่าแก้เทสต์ให้ตามโค้ดที่ผิด

## Order-number allocation (2026-10-16) — `tests/order-numbering.test.ts`

เลขออเดอร์ `NK-YYYY-NNNNNN` เดิมคำนวณจาก `COUNT(*) + 1` — พอลบออเดอร์ไปแม้แต่แถวเดียว count จะน้อยกว่าเลขสูงสุดจริง ทำให้ `count + 1` ชี้ไปที่เลขที่มีอยู่แล้ว: insert ชน unique index → Postgres **abort ทั้ง transaction** → โค้ดเดิม catch P2002 แล้ว retry insert **ใน transaction เดิมที่ถูก abort ไปแล้ว** → ได้ `25P02` ทุกครั้ง → ลูกค้าเจอ 500 ทุกคน (เคสจริง 16 ต.ค.: 77 rows / max `NK-2026-000079`) gate นี้ล็อกตัว alloc ใน `src/lib/pricing.ts` (`nextOrderSequence`):

- **numbering จากเลขสูงสุดของปีปัจจุบัน** (`max + 1`) — ช่องว่างจาการลบ row ไม่ทำให้เลขซ้ำอีก
- **แถวรูปแบบผิดถูกเมิน** — เช่น `NK-2026-1790058401895` ที่มีจริงในฐานข้อมูล) หรือคนละปี ห้ามดัน sequence ไป 13 หลัก
- **sample ว่าง/legacy → fallback `count + 1`** เท่านั้น — ข้ามปีไม่ชนเพราะ year อยู่ในเลข
- **ห้าม retry ใน transaction ที่ abort แล้ว:** P2002 ต้อง propagate ออกให้ outer retry สร้าง transaction ใหม่แล้วอ่าน max ใหม่ (โครงสร้างนี้ถูกล็อกโดย Blocker 6 ใน `tests/pricing-persistence.test.ts`)
- **วิธีแก้เมื่อแดง:** แก้ `nextOrderSequence` ใน `src/lib/pricing.ts` หรือการเรียกใช้ใน `src/api/orders.ts` อย่าแก้เทสต์ให้ตามโค้ดที่ผิด

## Payment red-team (2026-11-24) — `tests/payment-redteam.test.ts`

ยิงเองจากฝั่งผู้โจมตี (ไม่ใช่จากรูปโค้ด) แล้วหาตัวอย่างที่ได้เปรียบจริง — ผลที่ได้:

- **เจอช่องจริง #1 — `Number()` แปลงยอดเกินหน้าที่:** `Number('0x19') === 25` และ `Number('1e1') === 10` ⇒ payload ที่ประกาศยอดเป็น `"0x19"` **ยืนยันออเดอร์ ฿25 ได้** ตอนนี้ทั้งสอง adapter อ่านยอดด้วย `parseSlipAmount` (`src/lib/payment/slipAmount.ts`) ที่รับเฉพาะรูปทศนิยมธรรมดา (`^\d+(\.\d+)?$` หลัง trim) — hex/octal/exponent/คั่นหลักพัน/เลขไทย/เครื่องหมาย/`NaN`/`Infinity` ⇒ `INVALID_SLIP` (fail closed) ไม่ใช่การเดา
- **เจอช่องจริง #2 — CAS ที่ token ไม่ขยับ:** claim เขียน `updatedAt = new Date()` ซึ่งอาจเท่ากับ token ที่มันแทนที่ (สองธุรกรรมในมิลลิวินาทีเดียวกัน หรือนาฬิกาเครื่องหนึ่งเดินช้ากว่าแถว) ⇒ ผู้รันคนที่สองยัง match token เดิมได้ทั้งที่แถวถูกจองแล้ว = สอง attempt หรือสอง paid recheck ตอนนี้ใช้ `nextCasStamp` (`src/lib/casStamp.ts`) ที่รับประกัน **มากกว่า token เสมอ** ทั้งที่ `pendingAttemptFor` และ claim ของ sweep — พิสูจน์บน MariaDB จริงด้วย token ที่อยู่ในอนาคต (clock skew)
- **เจอช่องจริง #3 — 403 ที่บอกเหตุผลไม่เกี่ยวกับ auth ยังซื้อ request ที่สอง:** โค้ดเดิมรีไทร์ทุก 401/403; payload ที่ระบุ `401005/401006/401007` (เครดิต/IP) จึงยิงซ้ำฟรี ตอนนี้ "โค้ดที่ระบุชัดว่าไม่เกี่ยวกับ scheme" ไม่รีไทร์ (ดู `SCHEME_UNRELATED_401`) เหลือรีไทร์เฉพาะ 401/403 ที่ไม่มีโค้ด (proxy/HTML) หรือ `401001/401002` — ทดสอบนับ request จริง
- **ด่านที่ยืนหยัด (ไม่พบช่อง):** 8.99/9.01 ของออเดอร์ ฿9.00 ถูกปฏิเสธ, tolerance 0.005 มีขอบเขตสองด้าน (8.996 ผ่าน / 8.994 ไม่ผ่าน), ผู้รับผิดบัญชี/หน้ากากสั้น/หน้ากากผิดความยาวถูกปฏิเสธ, `RECEIVER_MISSING` กัน `null` และหน้ากากไร้ตัวเลข, fallback ฟอกคำปฏิเสธไม่ได้ (mismatch ไม่ส่งต่อ SlipOK), delay ไม่ซื้อเครดิตที่สอง, payload `200500` ที่พ่วง `data` มาไม่ถือว่าสำเร็จ, MIME มาจาก magic bytes (polyglot PNG+JPEG อ่านเป็น PNG) และ garbage อ่านเป็น `image/jpeg` แต่ **เดาแล้วยืนยันไม่ได้** เพราะ provider เป็นคนตัดสิน
- **ช่องที่เป็น product policy (ไม่แก้ ไม่เดา):** หน้ากากจากธนาคารอื่นที่โชว์เลขชุดเดียวกัน (tail `3578`) แยกจากสลิปจริงไม่ได้เพราะ provider ไม่เคยคืนเลขเต็ม และ `checkReceiver` ฝั่งธนาคารไม่ทำงาน (ยืนยันสด 2 ครั้ง) — ต้องเลือกว่าจะ (ก) บังคับให้แอดมินตรวจสลิปที่ผู้รับไม่ใช่ tail เดียวกับบัญชีร้าน หรือ (ข) ยอมรับความเสี่ยงนี้ต่อ ดูรายละเอียดในรายงาน; เทสต์ `KNOWN POLICY HOLE` บันทึกพฤติกรรมที่ยอมรับไว้ ไม่ใช่ด่านที่ผ่าน
- **พิสูจน์บน artifact จริง (24 พ.ย. 2569):** บิลด์จาก working tree (`BUILD_ID=MkJXWzyz_vR-FLml-tZbz`) มีด่านทั้งสามในไฟล์ที่คอมไพล์แล้ว ไม่ใช่แค่ใน source — `parseSlipAmount` → `/^\d+(?:\.\d+)?$/`, amount guard → `Number.isFinite(o)&&n.transRef?.005>=Math.abs(...)` (รูป positive, `0.005 >= |diff|`), CAS → `Math.max(Date.now(),b+1)`, auth → `new Set(["401003",…])` + `!j.has(n)&&(401===k||403===k||…)` · สลิปจริง (ref `016301135420CTF09818`) วิ่งผ่าน `next start` ของบิลด์นั้นถึง provider จริงทั้งสองเจ้า แต่ **ยังไม่ได้ verdict ของสลิป** เพราะ credential บนเครื่องนี้ใช้ไม่ได้: Slip2Go ตอบ `Authentication Token Mismatch`, SlipOK ตอบ `กรุณาใส่ข้อมูลให้ถูกต้อง` (branch `e2e-branch` เป็น stub) ⇒ 422 `INVALID_SLIP` + เก็บหลักฐาน — ค่าใช้จ่าย 0 เครดิต (ทั้งคู่ปฏิเสธก่อนตรวจ)
- **บั๊กที่เจอจากบิลด์ (แก้แล้ว):** `SLIP_VERIFY_BASE_OVERRIDE` ที่ค้างใน `.env.local` จาก e2e ทำให้ `next start` ยิง SlipOK ไป `127.0.0.1:45171` — สลิปจริงทุกใบกลายเป็น «ระบบขัดข้อง» และ `catch` เปล่า ๆ รายงานเป็น `network` เหมือน provider ล่ม ตอนนี้ override ถูกเมินเมื่อ `NODE_ENV=production` (`slipOkBase()`), และ catch ทั้งสอง adapter log `describeFetchError()` (name/errno/message) ส่วน flow log เหตุผลที่ fallback (`from`, `code`) และ failure ที่เกิดหลัง fallback พก `fallback: {provider, code, detail}` ลง `gatewayResponse` ของ attempt row ⇒ อ่าน «ทำไมถึง fallback» ได้จากแถวเอง ไม่ต้องเปิด log (ยืนยันจากแถวจริงในการรัน 24 พ.ย.: `provider: slipok`, `fallback: {provider: slip2go, code: NOT_CONFIGURED, detail: Authentication Token Mismatch}`)
- **mutation check:** ทำครบ 12 ด่าน (tolerance, strict parse, store-account ≥4, `RECEIVER_MISSING`, CAS predicate, `nextCasStamp`, auth-named-code, MIME sniff, recheck claim predicate, fallback set, `SUCCESS_CODES` gate, mask length) — ทำพังทีละด่านแล้วแดงทุกครั้ง คืนค่ากลับแล้วเขียว (ไม่มีการกลายพันธุ์ค้างใน tree)

## Slip auto-verify + admin fallback (2026-10-17) — `tests/slip-flow.test.ts`

ลูกค้าขอ: ให้ slip verify อัตโนมัติ**ทำงานได้จริง** พร้อม fallback ตรวจอslipด้วยแอดมิน — โค้ดอยู่ `src/app/api/v1/payments/slip-verify/route.ts`, `src/app/api/v1/payments/slip-upload/route.ts`, `src/components/checkout/SlipUploadPanel.tsx`, `src/app/checkout/page.tsx`:

- **Provider dispatch + fallback:** เรียก Slip2Go ก่อน (merchant account ของร้าน) ถ้า fail แบบชั่วคราว (`UPSTREAM_ERROR` / `QUOTA_EXCEEDED` / `NOT_CONFIGURED`) และมี SlipOK configured → retry ทันที ลูกค้าไม่ถูกโยนเข้าคิวมือถ้า provider ใด provider หนึ่งยังใช้ได้; verdict ชัดเจน (ยอดไม่ตรง/สลิปซ้ำ) **ไม่ retry** (ไม่เปลืองโควต้า)
- **หลักฐานมาก่อน check:** route เก็บรูปสลิปลง namespace `slip:` + link ที่ order **ก่อน**เรียก provider — ไม่ว่าผลจะผ่าน/ยอดไม่ผ่าน/เน็ตตาย แอดมินเห็นรูปเดียวกับที่ลูกค้าส่งใน จัดการคำสั่งซื้อ เสมอ และ failure response คืน `slipStored: true` เพื่อกัน client อัปโหลดซ้ำ
- **บัญชีผู้รับต้อง «เทียบได้» ไม่ใช่แค่ «มีค่า» (24 พ.ย. 2569):** provider ตอบสำเร็จแต่ `receiverAccount` เป็น `null` หรือหน้ากากที่ไม่มีตัวเลขเลย (`xxx-x-xxxx-x`) → `RECEIVER_MISSING` (502) ปฏิเสธการยืนยัน เก็บหลักฐาน + ping แอดมิน — เพราะ `checkReceiverMatch` ตีความ <4 หลักว่า «ไม่มีอะไรให้เทียบ» จึงปล่อยผ่าน และ `checkReceiver` ฝั่งธนาคารพิสูจน์แล้วว่าไม่ทำงาน (บัญชีผิดก็ได้ `200200`) ⇒ ถ้ารับไปคือยืนยันสลิปที่จ่ายเข้าบัญชีใครก็ได้ · บัญชีร้านที่ได้ต่ำกว่า 4 หลักนับเป็น «ยังไม่ได้ตั้งค่า» (fail-closed) แทนการข้ามกฎเงียบ ๆ `tests/receiver-policy.test.ts` + `tests/slip-flow.test.ts` ล็อกทั้งสองด้าน
- **ยอดเงินต้อง «เทียบได้» เช่นกัน:** เกณฑ์ local ใน `slip2go.ts`/`slipok.ts` เขียนเป็นรูป positive `!(Math.abs(amount - expected) <= 0.005)` — รูปเดิม `> 0.005` ให้ผล false เมื่อฝั่งใดเป็น `NaN` ⇒ ออเดอร์ที่ยอดไม่ใช่ตัวเลขจะยอมรับสลิปยอดอะไรก็ได้ (audit 2026-11-24, `tests/slip2go-receiver.test.ts`) · **ยอดต้องเป็นตัวเลขจริง ไม่ใช่ผลของ `Number()` (red-team 24 พ.ย. 2569):** `Number('0x19')` = 25 และ `Number('1e1')` = 10 ⇒ payload ที่พูดว่า `0x19` ยืนยันออเดอร์ ฿25 ได้ ตอนนี้ทั้งสอง adapter ใช้ `parseSlipAmount` (`src/lib/payment/slipAmount.ts`) — hex/exponent/คั่นหลักพัน/เลขไทย/เครื่องหมาย/`NaN`/`Infinity` = `INVALID_SLIP` (`tests/payment-redteam.test.ts`)
- **pending attempt เดียวต่อออเดอร์ แม้ยิงพร้อมกัน (24 พ.ย. 2569):** เดิม `findFirst({ orderId, status: 'pending' })` กับการ `create` อยู่คนละจังหวะ สองอัปโหลดที่มาพร้อมกันจึงเห็น «ยังไม่มี» ทั้งคู่แล้ว insert กันคนละแถว — ไม่มีอะไร double-confirm แต่แต่ละ attempt ถือ budget recheck ของตัวเอง ⇒ delayed upload ที่ยิงซ้ำทำให้ร้านจ่ายค่า provider หลายรอบต่อออเดอร์เดียว ตอนนี้ find, claim และ insert อยู่ใน `prisma.$transaction` เดียว (`src/lib/payment/pendingAttempt.ts`) และตัวตัดสินคือ **conditional write บน order row**: `UPDATE Order SET updatedAt = now WHERE id = ? AND updatedAt = <token>` — ผู้ชนะได้ 1 row, ผู้แพ้ได้ 0 row แล้ว retry (สูงสุด 3 ครั้ง) ไปอ่านแถวที่ผู้ชนะ commit ไว้ ⇒ ใช้ attempt เดิม · **stamp ต้องเดินหน้าเสมอ:** เขียนด้วย `nextCasStamp` (`src/lib/casStamp.ts`) ไม่ใช่ `new Date()` — ค่าที่เท่ากับ token เดิม (สองธุรกรรมในมิลลิวินาทีเดียวกัน หรือนาฬิกาเครื่องหนึ่งเดินช้ากว่าแถว) ทำให้ผู้รันคนที่สอง match token นั้นได้อีก = claim หลอก; พิสูจน์บน MariaDB จริงด้วย token ที่อยู่ในอนาคต · **ไม่พึ่ง `isolationLevel: 'Serializable'` อีกแล้ว** เพราะเป็นพฤติกรรมเฉพาะ engine: วัดบน MariaDB 10.11.19/InnoDB แล้ว โค้ดเดิม (findFirst+create ใน Serializable, ไม่มี CAS) ให้ 4 จาก 5 ธุรกรรมล้มด้วย P2034 เหลือ 1 row — ทำงานได้บน engine นี้ แต่แลกด้วย deadlock และจะเงียบหายทันทีถ้า datasource ใดไม่รับ option (sqlite/proxied MySQL) โดยไม่มี error ให้จับ ส่วนโค้ดใหม่ (CAS, isolation default) ให้ทั้ง 5 ธุรกรรมสำเร็จ (4 ตัวผ่าน retry) เหลือ 1 row โดยไม่มี deadlock · **marker ค้างไม่ได้:** marker คือ `Order.updatedAt` ที่เขียนในธุรกรรมเดียวกัน rollback/โปรเซสตายก็หายไปกับธุรกรรม (ไม่ต้องมี sweep) · อัปโหลดเดี่ยวพฤติกรรมเดิมทุกอย่าง · **ไม่มี migration / ไม่มี partial unique index** — ล็อกด้วย `tests/slip-flow.test.ts` (ผู้แพ้ CAS ไม่เรียก `paymentAttempt.create` เลย, `update` ทั้งสองครั้งชี้แถวเดียว, predicate ของ claim ตรงเป๊ะ, `$transaction` ไม่มี options) และสเปกบน DB จริงใน `tests/db/` ที่รันด้วย `npm run test:db` (5 ธุรกรรมพร้อมกัน → 1 attempt, budget recheck เดิมถูกพกต่อ, rollback ไม่ทิ้งร่องรอย, token ที่อยู่ในอนาคตถูกขยับให้มากกว่าเดิม, ผู้เขียนอื่นที่กระหน่ำ `updatedAt` ไม่ทำให้เกิดสอง attempt และ claim ที่แพ้กู้คืนได้, `slipVerifiedRef` เดียวกันบนสองออเดอร์พร้อมกันเหลือผู้ชนะคนเดียว, claim ยืนยันออเดอร์แบบ CAS มีผู้ชนะคนเดียวแม้ยิงสามครั้ง, attempt ที่ปิดแล้วหรือถูกช่วงชิงไปแล้ว claim ซ้ำไม่ได้) ซึ่ง CI รันในงาน `Concurrency (MariaDB)` — สเปกนี้อยู่นอก `npm test` เพราะต้องมีเซิร์ฟเวอร์จริง (ทุก suite อื่น mock Prisma)
- **MIME ตามไบต์จริง ไม่ใช่ `image/png` ตายตัว (24 พ.ย. 2569):** route ทิ้ง `file.type` และ data-URI prefix แล้วส่ง `imageBase64` เปล่า ⇒ สลิป (มักเป็น JPEG screenshot) ถูกประกาศเป็น PNG ทั้งที่ provider ได้ไบต์ JPEG ตอนนี้ route sniff ด้วย `sniffSlipMime(bytes)` ตัวเดียวกับที่ใช้ตั้งชื่อไฟล์หลักฐาน แล้วส่ง `imageMime` ผ่าน `verifySlipImage` → `verifySlip2Go` (`data:<mime>;base64,`) และ `verifySlip` (Blob type + นามสกุลไฟล์) — เทสต์ยืนยัน JPEG → `image/jpeg` (ทั้ง route และ data URI ที่ส่งออก) และ PNG → `image/png` ทั้ง provider หลักและ fallback (`tests/slip-flow.test.ts`, `tests/slip2go-receiver.test.ts`)
- **Admin fallback ping:** ทุกเคสที่ระบบยืนยันเองไม่ได้ (`slip-verify` fail) และทุกการอัปโหลด slip-upload (manual path เต็ม) → `notifyPaymentPending` ยิง Discord ให้แอดมินมาตรวจทันที (เดิมไม่มีใครถูกแจ้งเลย — คิวเปลี่ยนเฉพาะตอนมีคนเปิดหน้าเว็บ)
- **UX ฝั่งลูกค้า:** panel เก็บเหตุผลจากระบบตรวจไว้ในข้อความตอนส่งให้แอดมิน (เดิมถูกแทนด้วยข้อความ generic), verify สำเร็จ → `onConfirmed` ให้ checkout flip เป็นสถานะชำระเงินแล้ว และ network fail ระหว่าง verify → ยัง upload ให้แอดมินต่อได้
- **assert (node env):** dispatch 2 provider + fallback + ไม่ retry เมื่อ verdict ชัด · evidence row เขียนก่อน provider call ทั้งตอนผ่าน/ไม่ผ่าน · `notifyPaymentPending` ถูกเรียกตอน fail ทั้ง 2 route · token ผิด = 403 ไม่เก็บรูป · panel component (jsdom): เหตุผล+ข้อความแอดมินอยู่ครบ, เรียก slip-verify ครั้งเดียวเมื่อ `slipStored`, `onConfirmed('confirmed')` เมื่อผ่าน

## Slip receiver enforcement (28 ต.ค.) — `tests/slip2go-receiver.test.ts`

ช่องโหว่: สลิปยอดตรงแต่โอนเข้าบัญชีคนอื่น เคย auto-confirm แล้วปล่อยโค้ดได้ (เงินไม่เคยเข้าร้าน) — โค้ดอยู่ `src/lib/payment/slip2go.ts` (`checkReceiver` + local trailing-4 guard), `src/app/api/v1/payments/slip-verify/route.ts` (`verifiedBy` + fail-closed mapping):

- **Bank-side check:** ส่ง `checkReceiver: [{ accountNumber }]` (digits only ผ่าน `normalizeAccountDigits` ตัวเดียว) เฉพาะเมื่อตั้งค่าบัญชีร้านไว้ — provider ตอบ `200401` → map เป็น `RECEIVER_MISMATCH` (ไม่ retry, ไม่ fulfil)
- **Local guard:** provider รายงานบัญชีแบบ masked (`xxx-x-x5366-x`) จึงเทียบ trailing-4 หลัก และเทียบเฉพาะเมื่อทั้งสองฝั่งมี ≥4 หลัก — mismatch ที่ชัวร์ fail-closed (ออเดอร์ยังจ่ายได้ สลิปค้างคิวมือ), masked จนเทียบไม่ได้ = ปล่อยผ่านให้ bank-side verdict ตัดสิน
- **Provider label จริง:** `slipVerifiedBy` = `slip2go:auto`/`slipok:auto` ตาม provider ที่ใช้จริง (เดิม hardcode `slipok:auto` ทุกเคส) — เขียนที่เดียวผ่าน `verifiedBy` const ทั้ง confirm และ insufficient-stock recovery path
- **วิธีแก้เมื่อแดง:** แก้ mapping/guard ใน `slip2go.ts` หรือ `verifiedBy` ใน route อย่าแก้เทสต์ให้ตามโค้ดที่ผิด; บัญชีร้านไม่ตั้ง = ปฏิเสธ auto-verify แล้ว park สลิปให้แอดมิน (fail-closed ตั้งแต่ 21 พ.ย. — ไม่มีอะไรให้เทียบ ≠ ปล่อยผ่าน)

## CI pipeline (`.github/workflows/ci.yml`)

| Job                         | ทำอะไร                                                                  | ผูกกับ gate                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Lint & Typecheck            | `eslint .` + `tsc --noEmit`                                             | —                                                                                                              |
| Security Audit              | **blocking:** `npm audit --audit-level=high --omit=dev` (ต้นไม้ production เท่านั้น) · **report:** audit เต็มแสดงเป็น `::warning::` + `audit-report.json` | —                                                                      |
| Unit Tests                  | `npm test` (vitest ~345 เคส)                                          | R1–R6, authz matrix, PII, outbox, backup codes, recovery, Omise real, JSON-LD XSS (concurrency skip อัตโนมัติ) |
| Browser Smoke (CSP + checkout) | MariaDB 10.11 + migrate + seed สินค้า/ช่องทางโอน + seed management fixture (admin+TOTP / stranded order / completed order + delivered code / codes) + **prod build** `next start` + Playwright (`e2e/smoke.spec.ts` + `e2e/management.spec.ts` + `e2e/order-refund-resend.spec.ts`) — **build step เก็บ log ไว้เป็น artifact + emit `::error::` annotation ตอนพัง เพราะ step log ของ GitHub เปิดได้เฉพาะคนมีสิทธิ์ admin เท่านั้น** (run #89 build ตายใน 10s เหลือแต่คำว่า "exit code 1" ไม่มีอะไรให้ดู) — ฝั่งร้าน: หน้าแรกโหลดใต้ CSP nonce จริง + hydrate, prerendered routes ต้องมี inline script ที่รันได้ครบ nonce (data block เช่น ld+json ไม่ต้อง มีตัวแยกใน e2e/inline-script-csp.ts), guest checkout ถึง order `pending_payment` ที่ลิงก์ confirmation เปิดได้, `/api/v1/version` ต้องรายงาน SHA ของ commit ที่ทดสอบ — ฝั่งหลังบ้าน: admin login ด้วย TOTP จริง → หน้า reconciliation → rerun-fulfilment ซ่อมออเดอร์ที่เงินเข้าแต่ค้างส่งมอบจน `completed` + ปิดรับ rerun ซ้ำ (ALREADY_SETTLED) + modal จัดการออเดอร์ (E6): คืนเงิน — ไม่ใส่เลขอ้างอิงเกตเวย์แล้วไม่เขียน DB · บันทึกจริงแล้วได้ `Refund` row + โค้ดเป็น `voided` + audit `refund_issued` + ออเดอร์เป็น `refunded` + คืนซ้ำได้ 409; resend — ต้องรายงานว่าส่งไม่สำเร็จ (job นี้ไม่มี email provider อยู่ดี ๆ จึงพิสูจน์ว่าไม่มีการโกหกว่าส่งสำเร็จ) | §6/§7/§8 smoke สุดท้าย |
| Build                       | `next build` ด้วย env ปลอม                                              | —                                                                                                              |
| report-build-status, deploy | ของ Vercel (Git integration)                                            | —                                                                                                              |

ทุก push บน `master` = CI 9 checks + deploy prod อัตโนมัติ (Build job ถูก gate ด้วยทุก job รวม browser-smoke)

---

## Checklist ก่อน merge

- [ ] `npm test` เขียว (R1–R6 + matrix + PII)
- [ ] **เพิ่ม admin endpoint?** → เพิ่ม row ใน `ROUTE_COVERAGE` (ทันทีที่ลืม suite แดง — นี่คือ by design)
- [ ] **แตะ UI/component ใหม่?** → `npm run test:e2e` เขียว (อย่างน้อย E1–E5 ชุดที่เกี่ยว)
- [ ] **แตะสี/token?** → R1–R6 + E1 + E2 + E4 ต้องพร้อมกัน
- [ ] Component ใหม่มี input/label → ids จาก `useId()` ไม่ใช่ literal
- [ ] endpoint ใหม่คืนข้อมูลลูกค้า → ตรวจว่าอยู่ใต้ branch mask ของ PII ด้วย (เพิ่มเคสใน `admin-pii-masking.test.ts`) — รวมถึง **CSV/excel export ทุกรูปแบบ**: mask ต้องเกิดก่อนเขียนไฟล์ (อ้างแบบ `reports/customer-sales/export` + `lib/reports/customerSales`)
- [ ] export ใหม่ที่โหลดไฟล์ออกจากระบบ → ผ่าน formula-injection guard (`isFormulaInjection`)

**ถอดออกแล้ว (2026-10-31, ported onto this branch 2026-11-17):** route `POST /api/v1/admin/settings/email-test`, `src/lib/email/smtpProbe.ts` และชุดเทสต์ที่คุมมัน ถูกลบทั้งชุด — แอปไม่เคยส่งเมลผ่าน SMTP เลย (ส่งผ่าน Resend HTTP) การ probe จึงพิสูจน์ได้แค่ "เซิร์ฟเวอร์ที่ไม่ได้ใช้ ติดต่อได้" และบอกไม่ได้ว่าเมลส่งออกได้จริงไหม; ผู้ส่งจริงอ่านจาก `NK_RESEND_FROM_EMAIL` ผ่าน `src/lib/email/config.ts` ตัวเดียว และหน้าตั้งค่าแสดงค่านั้นแบบอ่านอย่างเดียว

## Weblink (OG) card + share-preview copy admin-editable (2026-10-18) — `tests/og-share-settings.test.ts`

การ์ดตอนแปะลิงก์ (1200×630) และ `og:title`/`og:description` ของหน้าแรกแก้ไขได้จาก `/management/og-share` — ข้อความทั้งหมด (หัวข้อ 2 บรรทัด, รายชื่อแอป, ป้าย 2 ใบ, og title/description) เก็บใน `SiteSetting['ogShare']` จุดเดียว ค่าเริ่มต้น = ข้อความที่เคย hardcode ใน `opengraph-image.tsx` / `page.tsx` เดิมทุกตัวอักษร:

- **อ่านที่ render ไม่ใช่ตอน build:** `opengraph-image.tsx` เป็น `export const dynamic = 'force-dynamic'` และ homepage เป็น `generateMetadata()` — ถ้า prerender ที่ build จะ bake ค่า defaults ทิ้งและต้องมี DB ตอน build, `getOgShareSettings` ใน `lib/data.ts` มี try/catch fallback เสมอ การ์ดต้องวาดได้แม้ DB ล่ม
- **parse ทีละ field:** row เดิม/JSON พัง/field ว่างหรือไม่ใช่ string = fallback ต่อ field (ไม่ใช่ทั้ง object) — ห้ามมีวันที่หัวข้อการ์ดว่างเปล่าเพราะ admin เผลอลบช่องเดียว; sanitize strip control chars + collapse whitespace + cap ตาม `LIMITS`
- **PUT แบบไม่เปลี่ยนไม่เขียน:** body ที่ normalize แล้วเหมือนค่าปัจจุบัน → ตอบจากค่าเดิมไม่ upsert (กัน row churn + audit noise), unknown keys ถูกเมินไม่หลุดเข้า settings
- **`Product.shortDescription`:** ข้อความสั้นที่ admin กรอกในตัวแก้สินค้า = `og:description` ตอนแชร์ลิงก์สินค้า (เดิม fallback "ซื้อ {name} ออนไลน์") — API create/update/list ส่งกลับ+รับเข้า, sanitize + cap 160 ที่ `normalizeProductShortDescription` ตัวเดียวทั้งสอง route
- **wiring tests:** สแกน source ยืนยันทุก consumer (opengraph-image, generateMetadata, admin route, nav, products API + editor) ยังเรียก lib ตัวเดียว — ใครเอาโค้ดกลับไป hardcode หรือถอด nav ออก = เทสต์แดง

## Inventory shelf panel — bulk paste pin + full variants list (2026-10-21) — `tests/inventory-variants-shelf.test.ts`

แผงจัดการบัญชีที่เก็บไว้ (Phase 1) รวม 3 การเปลี่ยนแปลง server ที่ตัว UI ของ `VariantCodesDialog` พึ่งพา:

| ตัว | บังคับว่า |
|---|---|
| VS1 | `POST /stock/bulk` รับ `variantId` (optional) — pin ทุก record ไป variant เดียว ไม่ spread แบบ round-robin; **unknown/inactive variant ต้องตอบ 400 `UNKNOWN_VARIANT`** ห้าม fallback เงียบ ๆ เพราะจะทำให้บัญชีไปอยู่ผิด shelf โดย admin ไม่รู้ตัว |
| VS2 | **ไม่มี `variantId` = round-robin เดิมไม่เปลี่ยน** — pasted records กระจายครบทุก variant ตามลำดับ `sortOrder` |
| VS3 | `GET /admin/inventory` คืน `variants[]` เต็ม (id/label/stock/codesAvailable) — ทุก field เดิม (`variantId`, `variantStock` ฯลฯ) ยังอยู่ครบ (additive) เพราะ Hyrum's Law: จออื่นที่ใช้ field เก่าต้องไม่พัง |
| VS4 | preview (`apply=false`) pin เหมือน apply — ไม่งั้น admin เห็นแผน round-robin แล้วกดบันทึกได้คนละ variant กับที่ preview บอก |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เปลี่ยน `target = pinned ?? (variantId || order[...])` กลับเป็น `pinned ?? variantId ?? order[...]` → VS2 แดง (empty string `''` ไม่ใช่ nullish, `??` จะส่งมันผ่านต่อไปที่ `Map.get('')` = `undefined` → crash) — **บั๊กจริงที่เจอตอนรันครั้งแรก แก้แล้ว**
- ลบ `if (variantId && !product.variants.some(...)) return 400` → VS1 แดง
- ลบ `variants` จาก include ของ GET /admin/inventory → VS3 แดง

## Bulk-void + batchId correlation (2026-10-22) — `tests/inventory-bulk-void.test.ts`

Phase 2 ของแผงจัดการบัญชี: ยกเลิกการวางรหัสทั้งชุดได้ในคลิกเดียว และรอยัลตี้ของ batch เชื่อมทุกบันทึกเข้าด้วยกัน:

| ตัว | บังคับว่า |
|---|---|
| BV1 | `POST /stock/bulk` (apply=true) ทุก plan สร้าง `CodeUploadBatch` 1 แถว + stamp `uploadBatchId` ลงทุก GiftCode + `StockMove.refId` + `audit.metadata.batchId` + คืน `results[].batchId` — preview ห้ามเขียนอะไรทั้งสิ้น |
| BV2 | `POST /stock/bulk-void` CAS เฉพาะ `uploadBatchId + status:'available'` — sold ที่หลุดไปต้องไม่โดนแตะ, stock ห้ามติดลบ (floor ที่ 0) |
| BV3 | tx เดียว: flip + StockMove + audit (ทุกส่วนถือ batchId เดียวกับตอน paste) — ขาดอย่างใดอย่างหนึ่ง = ledger ขัดกัน |
| BV4 | idempotent: re-void flip 0 แถว → ไม่เขียน StockMove/audit, ตอบ 200 `alreadyProcessed:true` (double-click ห้าม decrement ซ้ำ) |
| BV5 | `GET /admin/inventory` คืน `refId` ใน moves (additive) — chip "ยกเลิกชุดนี้" ในตารางประวัติใช้มัน + เฉพาะ `reason:'restock'` ที่มี refId เท่านั้นถึงแสดง |
| BV6 | matrix: `POST /stock/bulk-void` → `inventory:void` (permission เดียวกับ void ต่อรหัส) + declared ใน `ROUTE_PERMISSIONS` |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เอา `status: 'available'` ออกจาก where ของ flip → BV2 แดง (sold จะถูก void ด้วย = รหัสที่ลูกค้าได้ไปถูกดึงกลับ)
- เขียน StockMove/audit ก่อนเช็ค `flipped.count === 0` → BV4 แดง (re-void เผา ledger ทุกครั้งที่กด)
- ตัด `refId: batch.id` ออกจาก stockMove.create ตอน paste → BV1 แดง
- ลบ `refId` จากคำตอบของ GET /admin/inventory → BV5 แดง

---

## Dashboard money scope (2026-10-24) — `tests/dashboard-month-scope.test.ts`

บั๊กตัวเลขฝั่งแดชบอร์ดแอดมินที่เคยแสดงตัวเลขผิดโดยดูน่าเชื่อถือ:

| ตัว | บังคับว่า |
|---|---|
| DM1 | `revenue.revenueThisMonth` (gross/net/vat/discount/refund) กรองจาก `createdAt >= ต้นเดือน` เท่านั้น — ห้ามชี้ all-time aggregate (`grossRevenue`) ใต้หัวข้อ "รายได้เดือนนี้" (เคสจริง: ฿972 ทั้งร้านถูกนำเสนอเป็นยอดเดือน ต.ค. ฿312) |
| DM2 | `revenue.promptpaySharePct` หาจาก `revenueByPaymentMethod.find(p => p.method === 'promptpay')` — groupBy คืนกลุ่มตามลำดับที่ DB เลือก (wallet มาก่อน) เคส `[0]` จึงโชว์ส่วนแบ่งของ wallet เป็น "PromptPay" (28% ทั้งที่จริง 66%) |
| DM3 | `grossRevenue > 0` เท่านั้นถึงหาร — store ว่างต้องคืน `0` ไม่ใช่ `NaN` |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- คืน `revenueThisMonth` จาก allAgg → DM1 แดง
- เรียง payment groups โดย wallet อยู่ `[0]` แล้วอ่าน `[0]` เป็น promptpay → DM2 แดง
- ตัด guard `grossRevenue > 0` → DM3 แดง (NaN% ขึ้นหน้าจอ)

---

## Order-status labels (2026-10-24) — `tests/order-status-labels.test.ts`

หน้า admin แต่ละหน้าเคยเก็บสำเนา label สถานะออเดอร์ภาษาไทยของตัวเอง แล้วสำเนาเหล่านั้นเริ่มขัดกัน: reconciliation พิมพ์ "ยืนยันการชำระ" / "รอส่งมอบมือ" / "คืนเงินแล้ว" ขณะที่ orders/customers/dashboard พิมพ์ "ชำระแล้ว" / "รอส่งโค้ด" / "คืนเงิน" สำหรับสถานะเดียวกัน — ออเดอร์หนึ่งอ่านไม่เหมือนกันเลยข้ามหน้าจอ คำทั้งหมดอยู่ที่ `src/lib/orderStatus.ts` ที่เดียว, หน้า badge เก็บเฉพาะสี/คลาสผ่าน `withStatusColors()`

| ตัว | บังคับว่า |
|---|---|
| OS1 | หน้าใน `src/app/management/**` ห้ามประกาศ label ไทยของ status key ที่ lib รู้จัก — sentinel คือบรรทัดนิยาม key ที่มีตัวอักษรไทย (ทั้งแบบ `key: '…ไทย…'` บรรทัดเดียว และแบบ `key: {` แล้ว `label: '…ไทย…'` ใน 6 บรรทัดถัดไป) · คลาสสีล้วน ASCII ผ่านเฉย ๆ · ไฟล์ที่ map เป็นคนละ domain (audit actions / gift-code statuses / PDPA requests / top-up statuses) อยู่ allowlist พร้อมเหตุผล — ชื่อ key ซ้อนกันได้ แต่ entity ไม่ใช่อันเดียวกัน |
| OS2 | ใน lib ต้องไม่มีคำที่ reconciliation เคยใช้ (`ยืนยันการชำระ`/`รอส่งมอบมือ`/`คืนเงินแล้ว`) — `payment_confirmed` = "ชำระแล้ว", `pending_manual_fulfilment` = "รอส่งโค้ด", `refunded` = "คืนเงิน" ทุกหน้า |
| OS3 | หน้า badge ทั้ง 4 (orders/customers/reconciliation/dashboard) ต้อง import `@/lib/orderStatus` — reconciliation ต้อง spread `...ORDER_STATUS_LABELS` ไม่ใช่ประกาศใหม่เอง |

ขอบเขตที่**ตั้งใจไม่แตะ**: badge ฝั่งลูกค้า `src/components/order/OrderStatusBadge.tsx` (คนละ audience/น้ำเสียง) และ label ของ audit action ในหน้า audit (คนละ domain กับ order status)

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เพิ่ม `pending_payment: { label: 'รอจ่ายเงิน' }` ในหน้า management ใดก็ได้ → OS1 แดง
- เปลี่ยน lib ให้ `payment_confirmed: 'ยืนยันการชำระ'` → OS2 แดง
- ลบ import `@/lib/orderStatus` จากหน้า customers แล้วประกาศ label เอง → OS1 + OS3 แดง

---

## Variant reconcile by id + category search subtree (2026-10-26) — `tests/product-variant-reconcile.test.ts`

feedback 19 ต.ค.: (1) สินค้าที่มีรหัสเติมไว้แก้ไข/ย้ายหมวดไม่ได้เลย (บันทึกแล้ว HTTP 500), (2) "อยู่ ๆ ตัวเลือกก็เพิ่มขึ้น" — PUT แบบ replace-all สำหรับสินค้าที่มีประวัติออเดอร์จะ deactivate ทุก row แล้ว createMany ใหม่ทุกครั้งที่เซฟ (ของจริง: HBO Max มี 6 variants, 5 ชื่อ "default"), (3) `/search?category=workspace` ว่างทั้งที่ chip บอก (2) เพราะ listing ค้นเฉพาะ categoryId ตรง ๆ แต่ chip นับทั้ง subtree, (4) chip ยังนับสินค้าที่ซ่อนอยู่ด้วย

| ตัว | บังคับว่า |
|---|---|
| VR1 | PUT variants ต้อง reconcile ตาม id — row ที่มากับ id อัปเดตที่เดิม, row ใหม่ไม่มี id ค่อย create, row ที่หายจาก payload ลบเฉพาะเมื่อไม่มีอะไรอ้าง (orderItem/giftCode/codeUploadBatch/inventorySnapshot) ไม่งั้น deactivate — ห้าม `deleteMany({ productId })` และห้าม deactivate-all+createMany |
| VR2 | id ที่ไม่ได้เป็นของสินค้านั้น → 409 `VARIANT_NOT_FOUND` โดยไม่แตะ tx; ภายใน tx พัง → 500 `VARIANT_UPDATE_FAILED` (ไม่ใช่ raw error) |
| VR3 | StockMove นับ delta ตาม variant id (row ที่ stock ไม่เปลี่ยนไม่สร้าง move, row ใหม่นับ restock จาก 0) |
| VR4 | `getCatalogProducts` กับ categorySlug ต้อง filter `categoryId in [cat, ...descendants]` — ตรงกับที่ chip นับ และ chip counts ต้อง `products where isActive: true` |

ขอบเขตที่**ตั้งใจไม่แตะ**: การ merge stock/รหัสของ duplicate ที่มีอยู่ใน production แล้ว — ใช้ `scripts/dedupe-variants.mjs` (dry-run ก่อน) แยกต่างหาก

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ให้ `productVariant.deleteMany` ถูกเรียกตอน PUT → VR1 แดง
- คืน id ปลอมใน payload → VR2 แดง (ต้องได้ 409 ไม่ใช่ 200)
- คืน category filter เป็น `cat.id` ตรง ๆ (ไม่เอา descendants) → VR4 แดง
- เอา `where: { isActive: true }` ออกจาก `_count` ของ chip → VR4 แดง

---

## Release badge — เวอร์ชันที่แอดมินเห็นได้ทุกหน้า (29 ต.ค. 2569) — `tests/release-badge.test.ts`

เดิม build/commit เป็นตัวหนังสือ 12px ใต้ title ของหน้า dashboard หน้าเดียว ที่อ่านจาก `useEffect` เฉพาะของ page นั้น — แอดมินอยู่หน้าอื่น (orders, inventory, settings) บอกไม่ได้เลยว่าโค้ดตัวไหนกำลังเสิร์ฟ และทุก navigation ที่กลับเข้า dashboard ก็ยิง request ใหม่ ตอนนี้มีที่อ่าน 3 ที่ คือ chip ใน top bar (ทุกหน้าแอดมิน รวมมือถือ), บรรทัดที่ footer ของ sidebar (ทั้ง rail และ drawer), และการ์ด `เวอร์ชันระบบ` ใน dashboard — ทั้งหมดแช่ request เดียว

| ตัว | บังคับว่า |
|---|---|
| RB1 | `fetch('/api/v1/version', { cache: 'no-store' })` มีที่เดียวใน `src/` — อยู่ใน `ReleaseBadge.tsx` หลัง module-level cache (`pending`/`settled`) และ `catch` ต้อง `pending = null` เพื่อให้ mount ถัดไป retry ได้ (ค้าง fail ตลอด session = badge หายเงียบจนรีเฟรช) |
| RB2 | top bar ต้อง mount `<ReleaseBadge variant="chip" commit="responsive" />` — ครึ่ง `commit` หายไปต่ำกว่า `sm` ไม่ให้เบียด bell/logout บนจอ 390px |
| RB3 | sidebar ต้องผ่าน `SidebarRelease` สองจุด (rail + drawer) และตอน collapsed ต้อง `commit='none'` + `minimal` — คอลัมน์ 4rem ใส่ prefix/commit ไม่ได้ ปล่อยให้ truncate ตัด ไม่ใช่ overflow |
| RB4 | dashboard ต้อง render `<ReleaseCard />` ที่อ่าน `useRelease()` (ไม่มี fetch ของตัวเอง) และยังมี `ดึงข้อมูลเวอร์ชันไม่สำเร็จ`, `ไม่มีข้อมูลเวอร์ชัน`, `DIRTY_WARNING_TEXT` และปุ่ม `คัดลอกแล้ว` |
| RB5 | สิ่งที่ chip แสดงคือ `v<MAJOR.MINOR.PATCH>` จาก `.next/VERSION` (คัดลอกมาจาก `package.json` ตอน build) ถอยไปเป็น `#<commit count>` แล้วจึงเป็น build id — `package.json` เป็นแหล่งเดียวของ version และค่าที่ไม่ตรง `\d+.\d+.\d+` ต้องไม่ถูกแสดงทั้งฝั่ง server (`/api/v1/version`) และฝั่ง client (`loadRelease`) |

**การขึ้นเลขเวอร์ชัน (2 พ.ย. 2569)** — แก้บรรทัดเดียวใน `package.json` ก่อน build แล้ว `npm run build` จะคัดลอกลง `.next/VERSION` เอง ไม่มีสคริปต์ bump อัตโนมัติ เพราะเลขที่ไม่มีคนเลือกแย่กว่าเลขที่คนเลือก

| ช่อง | ใช้เมื่อ |
|---|---|
| **major** | รื้อหรือเปลี่ยนจนลูกค้าต้องเรียนรู้ใหม่ (โครงหน้า, วิธีจ่ายเงิน) |
| **minor** | เพิ่มความสามารถใหม่ โดยของเดิมยังทำงานเหมือนเดิม |
| **patch** | แก้บั๊ก/แก้ข้อความล้วน ไม่มีพฤติกรรมใหม่ |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ย้าย `fetch('/api/v1/version')` กลับเข้า dashboard page → RB1 แดง (มี 2 ไฟล์ที่ fetch)
- ลบ `<ReleaseBadge/>` จาก top bar → RB2 แดง
- เอา `<SidebarRelease collapsed={false}/>` ออกจาก drawer → RB3 แดง
- ให้ dashboard กลับไป declare `release` state เอง → RB4 แดง
- ให้ `displayBuild` กลับไปอ่าน `buildNumber` ก่อน `version` → RB5 แดง

---

## Fixed element ไม่ถูกจับเป็นลูกของ containing block (1 พ.ย. 2569) — `tests/fixed-positioning-guard.test.ts`

บั๊กคลาสเดียวกันกลับมาสามรอบ: `position: fixed` ที่อยู่ใน ancestor ซึ่งมี `transform` / `will-change` / `filter` จะยึดกล่องของ ancestor เป็น containing block แทน viewport — (1) `ScrollReveal` เก็บ `will-change-transform` หลัง reveal ทำให้ quick-view modal ของหน้า “สินค้าแนะนำ” เพี้ยน (2) จึงย้าย modal ไป `createPortal(…, document.body)` (3) `.page-enter` ใช้ `animation-fill-mode: both` ทำให้ `translateY(0)` ค้างตลอด → sticky buy bar, cart drawer และ ScrollToTop ที่อยู่ใน route wrapper เลื่อนหลุดจอ

รอบนี้จึงรวม invariant ให้มี **เจ้าของเดียว** และขยาย gate ให้คลุมทุกพื้นผิว fixed ฝั่งลูกค้า ไม่ใช่แค่ selector เดียว

| ตัว | บังคับว่า |
|---|---|
| G1 | route-entry animation มีเจ้าของเดียว: `.page-enter` ใน `globals.css` ไม่มี fill-mode `both`/`forwards` และ `tailwind.config.ts` ต้องไม่มี `page-enter` utility ซ้อน (เดิมมี `animate-page-enter` อีกตัว คนละ duration) |
| G2 | animation ที่ fill ไปข้างหน้า (`both`/`forwards`) ต้องไม่ค้าง `transform`/`translate`/`scale`/`rotate`/`will-change` ใน keyframe สุดท้าย — ยกเว้น `modal-exit`/`toast-exit` ที่ animate ตัว overlay เองแล้ว unmount |
| G3 | branch ที่ reveal แล้วของ `ScrollReveal` ต้องเป็น `opacity-100` เฉย ๆ ไม่มี `will-change`/`translate-`/`scale-` |
| G4 | overlay ที่ต้องหลุดทุก ancestor ถูก portal ไป `document.body` (`QuickViewModal`, `AnchoredPopover`) และพื้นผิว fixed ระดับ shell (`MobileBottomNav`, `AnnouncementBar`) ถูก mount จาก layout เท่านั้น ห้ามสร้างซ้ำใน page |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ (รันแล้ว: 3/9 แดง)**

- เปลี่ยน `backwards` กลับเป็น `both` ใน `globals.css` → G1 แดง
- ใส่ `'page-enter'` กลับเข้า `animation` map ใน `tailwind.config.ts` → G1 แดง
- เติม `both` ให้ animation ที่จบด้วย transform (เช่น `seed-pop`) → G2 แดง
- ย้าย `will-change-transform` ไปฝั่ง `opacity-100` ใน `ScrollReveal` → G3 แดง
- ถอด `createPortal` ออกจาก `QuickViewModal`/`AnchoredPopover` → G4 แดง

---

## วัน/เดือนของยอดขายอิงเวลาไทย ไม่ใช่เวลาของเครื่อง (2 พ.ย. 2569) — `tests/bangkok-day-boundary.test.ts`

แดชบอร์ด ("วันนี้", "เดือนนี้") รายงานยอดขายลูกค้า และยอดใช้จ่ายในกระเป๋าเงิน ตัดขอบเขตด้วย `new Date()` + `setHours(0, 0, 0, 0)` ซึ่งคือเที่ยงคืนของ**เครื่องที่รัน** ไม่ใช่ของร้าน — deploy ไม่ได้ตั้ง `TZ` ไว้ และ Linux ปกติเป็น UTC (ช้ากว่าไทย 7 ชั่วโมง) ออเดอร์ที่จ่ายช่วง 00:00–07:00 ของไทยจึงถูกนับเป็นของเมื่อวาน ทุกวัน

ไทยเป็น UTC+7 ตลอดปี (ไม่มี DST ตั้งแต่ปี 2484) จึงใช้ offset คงที่ได้แม่นยำ และขอบเขตไม่ขึ้นกับ TZ ของเครื่อง

| ตัว | บังคับว่า |
|---|---|
| B1 | `bangkokDayStart()` คืนเที่ยงคืนของวันไทย — 03:30 ไทยต้องเป็นวันเดียวกัน ไม่ใช่เมื่อวาน |
| B2 | `bangkokDayStart(n)` ถอยหลังเป็นจำนวนวันไทยเต็มวัน (หน้าต่าง 7 วัน, กราฟรายวัน) |
| B3 | `bangkokMonthStart()` ขึ้นเดือนใหม่ตามเวลาไทย (1 พ.ย. 02:00 ไทย ต้องไม่ค้างเป็น ต.ค.) |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เปลี่ยน `bangkokMonthStart()` กลับเป็น `new Date(y, m, 1)` → B3 แดง
- เอา `+ OFFSET_MS` ออกจาก `bangkokDayStart` (กลายเป็น UTC midnight) → B1 แดง

---

## สินค้าที่ slug เป็นภาษาไทยเปิดดูได้ (2 พ.ย. 2569) — `tests/product-slug-encoding.test.ts`

Next ส่ง dynamic segment ให้ page แบบ **percent-encoded** (`getDynamicParam` เรียก `encodeURIComponent` ทุก segment) `/product/microsoft-365-30-วัน-ytbr` จึงมาถึง page เป็น `microsoft-365-30-%E0%B8%A7…` แล้ว `getProductBySlug` มองหา string นั้นใน DB → ไม่เจอ → `notFound()` → 404 ลูกค้าแจ้งว่า "กดสินค้าบางอันเข้าไปดูแบบละเอียดไม่ได้" ทั้งที่สินค้าอยู่ใน sitemap และ `/api/v1/products`

slug ที่เป็น ASCII ไม่พังเพราะ `encodeURIComponent` ไม่เปลี่ยนอะไร — จึงพังเฉพาะสินค้าที่มีชื่อไทย (11 รายการจาก sitemap)

| ตัว | บังคับว่า |
|---|---|
| P1 | `decodeSlugParam()` คืน slug ที่เก็บใน DB จากค่าที่ Next ส่งมา (ไทย + `ไม่ต่อ-zli2`) |
| P2 | slug ASCII ผ่านไปโดยไม่เปลี่ยน |
| P3 | input เสียรูป (`100%-off`, `%E0%B8`) คืนค่าเดิม ไม่ throw — ต้องได้ 404 ไม่ใช่ 500 |
| P4 | ทั้ง `generateMetadata` และ `ProductPage` decode ก่อนเรียก `getProductBySlug` |
| P5 | canonical/OpenGraph เป็น URL ที่ encode แล้ว (`encodeURIComponent(slug)`) |
| P6 | catch-all ของ `/category/[...slug]` decode ทุก segment |
| P7 | `sitemap.ts` ไม่เขียนไทยดิบลงใน `<loc>` |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เอา `decodeSlugParam` ออกจาก `product/[slug]/page.tsx` → P4 แดง
- ส่ง `rawSlug` เข้า `getProductBySlug` → P4 แดง
- เอา `encodeURIComponent` ออกจาก canonical → P5 แดง

---

## หมวดหมู่ในเมนู 3 ขีดมาจากฐานข้อมูล (2 พ.ย. 2569) — `tests/sidebar-categories.test.ts`

`FacebookSidebar` เคย hardcode 4 ลิงก์หมวดหมู่ — `movie-series`, `music`, `chinese-apps`, `editing` — ซึ่ง **ไม่มีอยู่จริงในตาราง category** ทั้งสี่ตัวจึง 404 และเมนูไม่ตามการแก้หมวดหมู่ของแอดมินเลย (ลูกค้าแจ้ง: "3 ขีดไม่ซิงก์หมวดหมู่ — ทำงาน / ดูหนัง/ซีรีส์ / แอพจีน") ตอนนี้อ่านจาก `GET /api/v1/categories` ซึ่งเป็น reader ตัวเดียวกับที่หน้าแรกใช้

| ตัว | บังคับว่า |
|---|---|
| S1 | `FacebookSidebar.tsx` ไม่มี `/category/<slug>` แบบ hardcode และเรียก `/api/v1/categories` |
| S2 | href ของแต่ละหมวดสร้างจาก `c.slug` ที่ได้จาก API |
| S3 | route `/api/v1/categories` เสิร์ฟ tree จาก `getCategoriesWithProductCounts()` |
| S4 | route นี้อยู่ใน rate-limit table (กฎมีอยู่ก่อน route จะเกิด) |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ใส่ `/category/movie-series` กลับเป็น literal → S1 แดง
- เปลี่ยน `href: \`/category/${c.slug}\`` เป็น slug คงที่ → S2 แดง

---

## หมวดหมู่ที่เลือกบน /search ต้องประกาศตัวเอง (3 พ.ย. 2569, ขยาย 1.1.7) — `tests/search-category-chip.test.ts`

หน้า `/search?category=<slug>` คือปลายทางของทั้งการ์ดหมวดหมู่หน้าแรกและลิงก์ในเมนู 3 ขีด (ข้อ 1.1.5) ตอนตรวจของจริงบน production พบว่ากรองสินค้าถูกต้อง (19 ใบ) แต่ **ไม่มีชิปไหนมี `aria-current` เลย** ขณะที่ลิงก์ `สินค้าทั้งหมด` บน navbar ประกาศตัวเองว่าเป็นหน้าปัจจุบันทั้งที่พาไปคนละหน้า — คนที่ใช้ screen reader จึงได้ยินเหมือนยังอยู่หน้า "สินค้าทั้งหมด" และลูกค้าที่กดหมวดหมู่มาก็ไม่เห็นว่าตัวกรองติดอยู่ สไตล์ active (peach) มีอยู่แล้วแต่ไม่ได้ประกาศคู่กัน

| ตัว | บังคับว่า |
|---|---|
| C1 | ชิปหมวดที่ถูกเลือกมี `aria-current="page"` |
| C2 | ชิปที่เลือกยังใช้สไตล์ active (peach) คู่กับ aria-current — ห้ามมีอย่างใดอย่างหนึ่ง |
| C3 | ชิป "ทั้งหมด" เป็น current เฉพาะตอนที่ไม่มีตัวกรอง |
| C4 | `/search` ส่ง `searchCategory` ให้ `FacebookLayout` แล้วส่งต่อ `FacebookNavbar` |
| C5 | navbar ไม่ mark `/search` เป็น current เมื่อมี category อยู่ในผลลัพธ์ |
| R1 | render จริงของหน้า: ผลลัพธ์ที่มีตัวกรองมี `aria-current="page"` **หนึ่งเดียว** และอยู่บนชิปของหมวดนั้น |
| R2 | ทุก `href` ของชิปพา `?available=` (และ `sort=`) ต่อไป — กดเปลี่ยนหมวดแล้วตัวกรองไม่หลุด |
| R3 | slug ที่ไม่มีจริง = ไม่กรอง: ยังมี current หนึ่งเดียว, ไม่ส่ง slug เข้า reader, ไม่บอก chrome ว่ามีตัวกรอง |

1.1.7 ปิดสองรูที่เหลือในบริเวณเดียวกัน: (ก) `buildUrl` รู้จัก `available` แต่ทุกชิปเรียกโดยไม่ส่ง → กดหมวดตอนเปิด "เฉพาะที่มีของ" แล้วตัวกรองหายเงียบ ๆ (ตัวเรียงและตัวเปลี่ยนหน้าไม่เคยพลาด) (ข) `?category=` ที่ไม่มีจริงกรองจนว่าง **และ** ไม่มีอะไรเป็น current เลย (ไม่มีชิปไหนตรง และ navbar จะนิ่งเมื่อมี slug) ใต้หัวเรื่องที่บอกชื่อหมวดที่ไม่มีอยู่ — หน้าจึงแก้ slug ให้ตรงกับรายการชิปก่อน แล้วใช้ค่าเดียวทั้งกริด หัวเรื่อง breadcrumb ชิป และ chrome

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ลบ `aria-current={selected ? 'page' : undefined}` ออกจากชิปหมวด → C1 แดง
- เอา `!searchCategory` ออกจาก `isActive` ของ navbar → C5 แดง
- ลบ `available: availableOnly` ออกจาก `buildUrl` ของชิป → R2 แดง
- ใช้ `category` ดิบแทน `categorySlug` (หรือลบการ resolve) → R3 แดง

---

## Search refinement — Thai/English normalization, typo, duration and package matching (15 ธ.ค. 2569) — `tests/search-refinement.test.ts`

ฟังก์ชันจัดอันดับค้นหา (`src/lib/search/ranking.ts`) เป็น pure function: normalize ข้อความไทย/อังกฤษ (NFC, เลขไทย, วรรณยุกต์/การันต์), แปลงชื่อไทย/ตัวย่อ/alias สินค้าเป็น token เดียวกัน, รับคำผิด/คำบางส่วน, ให้ชื่อที่ตรงเป๊ะมาก่อน, จับคู่ระยะเวลา (1 เดือน = 30 วัน, 1 ปี = 12 เดือน, 1m/7d) และจำนวนจอ/แพ็กเกจ (÷4, 4 จอ, แชร์ 4 คน) โดยไม่คืนสินค้าที่ไม่เกี่ยวข้องเมื่อคำค้นไม่ตรง

| ตัว | บังคับว่า |
|---|---|
| N1 | Thai tone marks / karan / Thai digits / 30วัน normalize เป็นรูปเดียวกัน |
| N2 | คำทับศัพท์ไทย ตัวย่อ และ alias จาก ProductAlias ไปถึงสินค้าเดียวกัน |
| M1 | คำผิด (netflx, spotfy) และคำบางส่วน (netfl, capcu) ยังค้นเจอ |
| M2 | ชื่อตรงเป๊ะมาก่อนชื่อที่ตรงบางส่วน |
| D1 | 1 เดือน = 30 วัน, 1 ปี = 12 เดือน, 1 สัปดาห์ = 7 วัน, 1m/7d ทำงานจริง |
| D2 | ระยะเวลาที่สินค้าไม่มีต้องไม่ match (ไม่คืนผลลัพธ์หลอก) · relaxed mode ใช้แสดง "สินค้าที่ใกล้เคียง" เท่านั้น |
| P1 | จำนวนจอ/แพ็กเกจ (4 จอ, แชร์ 4 คน, ÷4, 4k, ส่วนตัว) ทำงานจริง |
| X1 | คำที่ไม่รู้จัก/คิวว่างคืนผลว่าง ไม่คืนสินค้าที่ไม่เกี่ยวข้อง |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ลบการ normalize วรรณยุกต์/การันต์ออก → `เน็ตฟลิกซ์` ไม่ถึง netflix → N1/N2 แดง
- ลบ fuzzy matching → `netflx` ว่าง → M1 แดง
- ลบ duration equivalence (1 เดือน → 30 วัน) → `Netflix 1 เดือน` ว่าง → D1 แดง
- ให้ relaxed mode ผ่านแม้แต่คำค้นที่มีแต่ระยะเวลา → D2/X1 แดง

---

## บันทึกแพตช์บนหลังบ้านต้องตรงกับสิ่งที่ขึ้น production (5 พ.ย. 2569) — `tests/patch-notes.test.ts`

เจ้าของร้านขอเห็นประวัติว่าอะไรขึ้น production แล้วบ้างในหน้าแอดมิน แทนที่จะต้องถามทีละรอบ ประวัติชุดนี้มีเจ้าของอยู่แล้วคือตาราง deploy ใน `docs/hostatom-live.md` (วันที่ · commit · BUILD_ID · สิ่งที่เปลี่ยน) ซึ่ง runbook บังคับให้เขียนทุกครั้งที่ deploy — ถ้าทำรายการที่สองขึ้นมาเอง สองชุดจะไม่ตรงกันภายในสองรอบ

จึงให้ `scripts/patch-notes.mjs` **สร้าง** `src/data/patch-notes.json` จากตารางนั้น (รันด้วย `npm run patch-notes`) และเทสต์นี้คือตัวกันไม่ให้ไฟล์ที่ commit ไว้เก่ากว่าบันทึก

| ตัว | บังคับว่า |
|---|---|
| P1 | สร้างใหม่จาก log วันนี้ ต้องเท่ากับ JSON ที่ commit ไว้เป๊ะ — แก้ log แล้วลืมรันสคริปต์ = แดง |
| P2 | เรียงใหม่→เก่าจริง, `BUILD_ID` ไม่ซ้ำ, ไม่มีวันที่อนาคต |
| P3 | ทุกแถวค้น build กลับได้: commit 7–40 hex, `BUILD_ID`, วันที่ ISO, หัวข้อ, รายละเอียด, version เป็น semver เมื่อมี |
| P4 | หน้าจริงอ่าน JSON นั้นและ map ทุกแถว, และ sidebar มี `/management/patch-notes` ด้วยสิทธิ์ `settings:read` |
| P4b | การ์ดบนสุดถาม build ที่รันอยู่ผ่าน `useRelease()` (คำขอเดียวของทั้งหลังบ้าน — `tests/release-badge.test.ts` ห้าม fetch ตัวที่สอง) และบอกตรง ๆ เมื่อ build ที่รันอยู่ยังไม่มีแถวในบันทึก — เพราะ JSON ถูกฝังตอน build จึงมีของ release ก่อนหน้าเสมอ |
| P5 | แถวที่ไม่ใช่ build (ล้าง DB, หมุน secret, repo hygiene) ไม่หลุดเข้ามาในรายการ |
| P6 | ทุก build ที่บันทึกไว้มีข้อความไทยของตัวเองใน `src/data/patch-notes-th.json` (คีย์ด้วย `BUILD_ID`) — เลเยอร์ไทยเขียนมือ จึงต้องมีประตูบังคับ ไม่งั้น build ใหม่จะโชว์อังกฤษบนแผงไทย |
| P7 | ไม่มีคีย์ไทยเกิน (orphan) ที่ไม่มี build รองรับ และทุกอันมีหัวข้อ + `change` อย่างน้อยหนึ่งบรรทัด และหัวข้อเป็นอักษรไทยจริง |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- แทรกแถว deploy ปลอมใน `docs/hostatom-live.md` โดยไม่รัน `npm run patch-notes` → P1 แดง (ทดสอบแล้วจริง: `expected [1.1.8…] to deeply equal [1.1.9…]` แล้วคืน log กลับ)
- ลบ `from '@/data/patch-notes.json'` ในหน้าแล้ว hardcode รายการ → P4 แดง
- ใส่วันที่อนาคตในแถว → P2 แดง
- ให้ parser รับแถวที่ commit หรือ `BUILD_ID` เป็น `—` → P3/P5 แดง
- ลบ entry ไทยของ build หนึ่งออกจาก `patch-notes-th.json` → P6 แดง; ใส่คีย์ที่ไม่มี build → P7 แดง

---

## หน้าบันทึกแพตช์ต้อง render ภาษาไทยได้จริง (5 พ.ย. 2569) — `tests/patch-notes-page.test.tsx`

รอบ 1.1.16 ตรวจแต่ว่า "ข้อความไทยอยู่ในไฟล์ JS ที่ให้บริการ" — ซึ่งพิสูจน์ได้แค่ว่า build พาไป ไม่ได้พิสูจน์ว่าหน้าโชว์ และการ์ดบนสุดยังว่างรายละเอียดของ build ที่เพิ่ง deploy เพราะ bundle ถูกสร้างก่อนแถวบันทึกของตัวเองจะมีอยู่จริง ชุดนี้จึง mount `<PatchNotesPage />` ด้วย JSON ที่ commit ไว้ (ไม่ใช่ fixture) แล้วตรวจสิ่งที่เจ้าของร้านเห็น

| ตัว | บังคับว่า |
|---|---|
| D1 | เมื่อ build ที่รันอยู่มีแถวแล้ว การ์ดบนสุดแสดงหัวข้อไทยของ build นั้นครบทั้งสี่หัวข้อ (ตามที่มีข้อมูล), วันที่แบบไทย `5 พ.ย. 2569`, และเนื้อรายละเอียดจริง และไม่มีการ์ดเตือน "ยังไม่มีแถว" |
| D2 | กรณี build ที่รันอยู่ยังไม่มีแถว (สภาวะของทุกครั้งหลัง deploy) การ์ดยังแสดงคำเตือนอย่างชื่อสัตย์ **และ** แสดงรายละเอียดไทยของ build ล่าสุดที่บันทึกไว้ครบหัวข้อ |
| D3 | ประวัติ render ทุก build ตามลำดับด้วยหัวข้อไทย และมี `details[open]` เดียวคือแถวของ build ที่รันอยู่ |

**พังได้จริง** — ลบ `<Detail note={newestTh} />` ในสาขา fallback → D2 แดง; เปลี่ยน `open={isLive}` เป็น `open` → D3 แดง (เปิดหลายแถว); ถอด `THAI_MONTHS` → D1 แดง

---

## ประตูแอดมิน `/management` ต้องเป็นประตู ไม่ใช่ 404 (4 พ.ย. 2569) — `tests/management-entry.test.ts`

ตรวจ production รอบ 1.1.7 แล้วเจอว่า `/management/` → 308 → `/management` → **404**: มี `app/management/layout.tsx` กับทุก sub-route แต่ไม่มีหน้า root เลย ขณะที่สเปกเรียก URL นี้ว่าเป็นทางเข้าแอดมิน (02-user-flow "Entry: /management/ → redirect to /management/login/", 03-IA "/management/ … Admin Dashboard") — คนที่พิมพ์หรือบุ๊กมาร์กตามเอกสารจึงเจอหน้าตาย ในขณะที่ `/management/login` ใช้ได้ปกติ ไม่มีใครเห็นเพราะลิงก์ในแอปชี้ sub-route ทั้งหมด

ทางแก้คือหน้า redirect ล้วน ๆ ซึ่งจะยังถูกอยู่ได้ก็ต่อเมื่อสามข้อนี้จริง จึงมีเทสต์คุมทุกข้อ:

| ตัว | บังคับว่า |
|---|---|
| M1 | มีหน้า `/management` จริง (ไม่ใช่ 404 อีก) |
| M2 | redirect ไป `/management/login` ทางเดียว — ไม่มีจุดหมายแอดมินที่สอง และไม่เรียก `router.push/replace` (การตัดสินสิทธิ์อยู่ที่ login ที่เดียว) |
| M3 | ไม่มี markup แอดมินเลย (`'use client'` / JSX / component จาก `@/components/admin`) — หน้าที่ย้ายทางจะแฟลช dashboard ให้คนที่ยังไม่ล็อกอินไม่ได้ |
| M4 | `/management/login` ยังเช็ค `/api/v1/auth/admin/me` แล้วพา session ที่ยังดีไป `/management/dashboard` — นี่คือเหตุผลที่ "หรือ dashboard เมื่อล็อกอินอยู่" จริงโดยไม่ต้องเขียนเช็คสิทธิ์ซ้ำ |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ลบ `src/app/management/page.tsx` → M1 แดง (และ production กลับไป 404)
- เปลี่ยน `redirect('/management/login')` เป็น `redirect('/management/dashboard')` → M2 แดง: คนที่ยังไม่ล็อกอินจะถูกส่งเข้า dashboard แล้วเด้งกลับ login
- ใส่ `'use client'` หรือ `<div>` ลงในหน้า → M3 แดง
- ลบการเช็ค `/me` ใน login เพื่อความเร็ว → M4 แดง (และ session ที่ยังดีจะเจอฟอร์มทุกครั้ง)

---

## Deploy runbook กับคำสั่งที่รันจริงใน Plesk ตรงกัน (2 พ.ย. 2569) — `tests/deploy-runbook.test.ts`

คำสั่ง deploy บน Plesk ถูกก๊อปด้วยมือจากเอกสาร ถ้าเอกสารกับสคริปต์เพี้ยนจากกันเมื่อไหร่ ก็ deploy ผิดแบบเงียบ ๆ — รอบ 1.1.2 คำสั่งที่แปะไปใช้ `tr` ซึ่ง **ไม่มีใน chroot ของ Plesk** และตายก่อน swap (เว็บยังเสิร์ฟของเก่า) ต่อมาจึงเพิ่ม guard แบบ `grep` ล้วน

| ตัว | บังคับว่า |
|---|---|
| D1 | `curl` มี `--max-time` และ bust cache ด้วย `$$` |
| D2 | คำสั่งที่แปะไม่มี `"` และไม่มี `$(` (Plesk ตัด/แทนค่าทิ้ง) |
| D3 | verify ก่อน swap และไม่ลบ `.next` เดิมทิ้ง |
| D4 | รับ stamp ที่ลงท้าย `-dirty` และไม่บังคับ `VERSION` |
| D5 | ข้อความที่สคริปต์พิมพ์ตรงกับบรรทัดในเอกสาร |
| D6 | summary ที่พิมพ์ไม่มี backtick |
| D7 | ขั้น pack ปฏิเสธ bundle ที่ dirty หรือ stamp ไม่ตรง |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เอา `--max-time` ออกจาก `curl` → D1 แดง
- ใส่ `tr '\n' ' '` กลับเข้า guard → D5/D2 แดง (คำสั่งไม่ตรงกับที่พิมพ์)

---

## Origin ของ URL ที่เว็บประกาศตัวเอง ไม่ใช่ localhost (2 พ.ย. 2569) — `tests/public-origin.test.ts`

production เสิร์ฟ canonical / `og:url` / ทุก `<loc>` ใน sitemap เป็น `http://localhost:4200` เพราะ `NEXT_PUBLIC_SITE_URL` ถูก **inline ตอน build** — ค่าที่ค้างมาจาก dev จึงถูกอบลง bundle ตรง ๆ และ `publicOrigin()` เดิมปล่อยค่าอะไรก็ได้ที่ "ไม่ว่าง" ผ่านไป พร้อม fallback เป็นโดเมน `vercel.app` ที่ไม่มีใครเข้า ผลคืองาน encode URL ภาษาไทยใน sitemap ที่เพิ่งทำไปเมื่อวานไม่มีความหมายเลย

| ตัว | บังคับว่า |
|---|---|
| O1 | ค่าที่ตั้งไว้และใช้งานได้ (production domain) ถูกใช้ตามนั้น |
| O2 | ตัด `/` ท้ายออก เพื่อไม่ให้ URL ที่ประกอบออกมามี `//` |
| O3 | ไม่ตั้งค่า / ว่าง / มีแต่ช่องว่าง → ได้ `https://nongkatistore.com` (ไม่ใช่ `vercel.app`) |
| O4 | ค่า loopback ทุกแบบ (`localhost`, `127.0.0.1`, `0.0.0.0`, `[::1]`, มี/ไม่มี port, ตัวพิมพ์ใหญ่) → ถูกมองว่า "ไม่ได้ตั้ง" และได้ production origin |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เอา `LOOPBACK` guard ออก → O4 แดง (คืน `http://localhost:4200` ตามที่ production เคยเป็น)
- เปลี่ยน fallback กลับเป็น `https://nong-kati.vercel.app` → O3 แดง
- เอา `.replace(/\/+$/, '')` ออก → O2 แดง

---

## ขายได้เท่าที่ส่งมอบได้จริง ไม่ใช่เท่าที่พิมพ์สต็อก (2 พ.ย. 2569) — `tests/sellable-stock.test.ts`

`ProductVariant.stock` เป็นตัวเลขที่แอดมินแก้มือได้ (เติมสต็อก) แต่การส่งมอบอ่าน `GiftCode` ที่มีอยู่จริง — ไม่มีอะไรผูกสองค่านี้ไว้ด้วยกัน เดิม `resolveOrderPricing` เช็คแค่ `stock` ดังนั้นการเติมสต็อกโดยไม่อัปโหลดโค้ดทำให้ขายของที่ส่งไม่ได้: ลูกค้าจ่ายเงิน → fulfilment โยน `INSUFFICIENT_STOCK` → ออเดอร์ไปค้างที่ `pending_manual_fulfilment` ทั้งที่เงินเข้าแล้ว

`resolveOrderPricing` เป็นตัวเดียวที่ทั้ง `previewOrder` และ `createOrderInner` ใช้ จึงกันที่จุดนี้จุดเดียว — จำนวนที่ขายได้ = `sellableStock(stock, codesAvailable)` (`src/lib/stock.ts`)

| ตัว | บังคับว่า |
|---|---|
| SS1 | จำนวนที่ขายได้คือค่าที่น้อยกว่าระหว่าง stock กับโค้ดที่ยังว่าง |
| SS2 | ข้างใดข้างหนึ่งเป็น 0 → ขายได้ 0 |
| SS3 | ค่าติดลบไม่ทำให้ตัวเลขติดลบ (คืน 0) |
| SS4 | stock 10 / โค้ด 0 → สร้างออเดอร์ไม่ได้ (`OUT_OF_STOCK`) |
| SS5 | stock 10 / โค้ด 3 ขอ 4 → ปฏิเสธแม้ stock พอ |
| SS6 | stock 10 / โค้ด 3 ขอ 3 → ผ่าน |
| SS7 | โค้ดเยอะแต่ stock น้อย → ยังปฏิเสธ (ของจริงมีทั้งสองด้าน) |

หน้าสินค้าใช้ตัวเลขเดียวกัน: `getProductBySlug` นับ `giftCodes` ที่ available มาด้วย และ `mapProduct` ส่ง `sellableStock` ออกไปเป็น `stock` — badge/จำนวนสูงสุดที่สั่งได้/JSON-LD availability จึงตรงกับที่ resolver จะยอมรับ (query ที่ไม่ดึง `_count` ยังคืน `stock` เดิม)

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เปลี่ยน guard กลับเป็น `v.stock < qty` → SS4/SS5 แดง
- ให้ `mapProduct` ส่ง `v.stock` ตรง ๆ (ไม่ผ่าน `sellableStock`) → SS1 แดงที่ระดับ helper
- ตัด `_count` ออกจาก `getProductBySlug` → หน้าสินค้าโฆษณาสต็อกที่ส่งไม่ได้ (ไม่มีเทสต์ครอบหน้านี้ — กันด้วย SS1–SS7 ที่ resolver)

---

## VAT ที่เขียนลงฐานต้องมาจากค่าที่ถูกต้อง (3 พ.ย. 2569) — `tests/vat-settings.test.ts`

ตัวเลขใน `SiteSetting['vat']` คูณทุกยอดออเดอร์ (`getVatConfig` แปลงเปอร์เซ็นต์เป็นเศษส่วนให้ `resolveOrderPricing`) แต่ route เดิม **แทนค่าที่ผิดด้วย 7 เงียบ ๆ**: `rate` ที่ไม่ใช่เลขบวกกลายเป็น 7 และ `enabled = b.enabled === true` แปลว่า client ที่ส่ง `"true"`/`"7"` มา (สตริง จากฟอร์ม หรือจาก serializer ที่เปลี่ยนชนิด) ได้ 200 กลับไปพร้อมเขียน `{enabled: false, rate: 7}` — VAT ถูกปิดทั้งร้าน หรือกลับมาเปิดที่ 7% โดยหน้าจอบอกว่า "บันทึกแล้ว" ไม่มีใครรู้จนยอดเงินเพี้ยน

ตอนนี้ทุก field ที่ผิดชนิดตอบ 400 พร้อมชื่อ field และ **ไม่แตะฐานข้อมูล** ค่าเดิมที่ใช้คิดเงินจึงยังอยู่

| ตัว | บังคับว่า |
|---|---|
| V1 | `{enabled: true, rate: 7}` → 200 และเขียนค่าตามที่ส่ง |
| V2 | `rate` 0 / ติดลบ / 0.05 / 30.5 / สตริง / null / ไม่ส่งมา → 400 `INVALID_RATE` และไม่มีการเขียน |
| V3 | `enabled` เป็นสตริง `"true"` / ตัวเลข 1 / null / ไม่ส่งมา / body ไม่ใช่ object → 400 `INVALID_ENABLED` และไม่มีการเขียน |
| V4 | ขอบของช่วงที่ยอมรับ (0.1 และ 30) ผ่านทั้งคู่ |
| V5 | ไม่มี token → 401 ทั้ง GET/PUT, role ที่ไม่มีสิทธิ์ (`order_manager`) → 403 และไม่มีการเขียน |
| V6 | GET คืนค่าที่เก็บไว้, ไม่มี row/JSON พัง → `{enabled: false, rate: 7}` (ค่าเริ่มต้นของฝั่งอ่าน ไม่ใช่การเขียน) |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- คืน `const rate = typeof b['rate'] === 'number' && b['rate'] > 0 ? b['rate'] : 7` และ `enabled = b['enabled'] === true` (พฤติกรรมเดิม) → V2/V3 แดง 10 เคส

---

---

## การ์ดโอนเงินในขั้นชำระเงิน (PMS) — `tests/PaymentMethodSelector.test.tsx`

`PaymentMethodSelector` คือด่านสุดท้ายก่อนลูกค้าโอน: การ์ดบัญชีร้านและภาพ QR มาจาก `manualInfo` ที่ประกอบจาก `SiteSetting['manual-transfer']` ถ้าตั้งบัญชีไว้แต่การ์ดไม่ขึ้น ลูกค้าไม่รู้จะโอนไปไหน และถ้า QR ขึ้นทั้งที่ร้านปิดการแสดงภาพ ลูกค้าอาจสแกนจ่ายเข้าบัญชีที่ไม่ต้องการ ชุดนี้ render component จริงใน jsdom และอ่านสิ่งที่ลูกค้าเห็น

| ตัว | บังคับว่า |
|---|---|
| P1 | ตั้งบัญชีร้านไว้ → การ์ดโอนเงินขึ้น พร้อมชื่อบัญชีและเลขบัญชีที่ตั้งไว้ |
| P2 | `displayQr: true` → มีภาพ QR ของร้าน (aria-label "พร้อมเพย์ธนาคารไทยของร้าน") |
| P3 | `displayQr: false` → ไม่มีภาพ QR แต่ยังเห็นชื่อบัญชีและเลขบัญชี |
| P4 | ไม่ได้ตั้งบัญชี (`manualInfo` ไม่ส่งมา) → ไม่มีการ์ดและไม่มี QR เหลือแค่ตัวเลือก PromptPay ไม่พังทั้งบล็อก |
| P5 | `walletBalanceThb: 0` → ไม่มีตัวเลือก "เครดิตในกระเป๋า" (ไม่เสนอทางที่ใช้ไม่ได้) |
| P6 | ลูกค้าล็อกอินมีเครดิต 84 → มีตัวเลือกกระเป๋า และกดแล้ว `onChange('wallet')` |
| P7 | จาก wallet กดกลับไป PromptPay → `onChange('promptpay')` ยังยิง (ไม่ถูกมองว่า "เลือกอยู่แล้ว" แล้วเงียบ) |

## แผงอัปสลิปหลังลูกค้าโอน (SUP) — `tests/SlipUploadPanel.test.tsx`

สองเคสจริงอยู่เบื้องหลังชุดนี้: หน้าจอลูกค้าขึ้น `NO_PENDING_ATTEMPT` สีแดง (รหัสเครื่องหลุดถึงจอ) และเคสที่เซิร์ฟเวอร์เก็บภาพสลิปไว้แล้วแต่แผงยังอัปซ้ำอีกรอบ เทสต์จึงนับจำนวน request จริงที่ออกไป ไม่ใช่แค่อ่านข้อความ

| ตัว | บังคับว่า |
|---|---|
| SU1 | ตรวจไม่ผ่านแต่เซิร์ฟเวอร์เก็บภาพแล้ว (`slipStored: true`) → แสดงเหตุผลจากเซิร์ฟเวอร์ + บอกว่าแอดมินจะตรวจต่อ, ออก request เดียว (ไม่อัปซ้ำ), ไม่เรียก `onConfirmed` |
| SU2 | ตรวจไม่ผ่านและยังไม่เก็บภาพ → อัปต่อเข้า `/api/v1/payments/slip-upload` (สองคำขอ) และแจ้งว่าแอดมินจะตรวจ |
| SU3 | ตรวจผ่าน → ข้อความยืนยันขึ้น และ `onConfirmed('confirmed')` ถูกเรียกครั้งเดียว |
| SU4 | ตรวจผ่านพร้อมโค้ด → แสดงชื่อสินค้าและโค้ดบนหน้านี้, ซ่อนปุ่มอัป, มีลิงก์ไป `/checkout/confirmation/<uuid>` |
| SU5 | เซิร์ฟเวอร์ตอบ error code แต่ไม่มี `message` → ห้ามพิมพ์รหัสดิบลงจอ ต้องบอกให้ส่งให้แอดมิน |
| SU6 | ปิดตรวจอัตโนมัติ (`slipVerifyEnabled: false`) → ยิง `/slip-upload` ตรง ๆ ไม่แตะ `slip-verify` |

## แถบประกาศหน้าแรก (AB) — `tests/announcement-bar.test.tsx`

เคสจริง 2 พ.ย. 2569: แอดมินเปิดประกาศแล้วแต่ไม่มีใครเห็น เพราะคอมโพเนนต์ล็อก `isVisible = false` ไว้ใน mount effect ตั้งแต่ render แรก (ตอนนั้นยังเป็นค่า fallback ที่ปิดอยู่) แล้วไม่มีอะไรตั้งกลับ เทสต์นี้จึงยืนยันทั้ง "ขึ้นเมื่อเปิด" และ "ไม่ขึ้นเมื่อปิด" — ขาดด้านหลังไป การแก้ให้ขึ้นตลอดก็จะผ่าน

| ตัว | บังคับว่า |
|---|---|
| AB1 | ประกาศเปิด → ข้อความจาก `/api/v1/announcement` ขึ้นบนจอ พร้อมปุ่ม "ปิดประกาศ" |
| AB2 | ประกาศปิด → ข้อความนั้นไม่โผล่บนจอเลย |

## ลบที่ค้างไม่ทำให้ dialog ค้างทั้งหน้า (DFT) — `tests/delete-flow-timeout.test.tsx`

`useDeleteFlow` ใช้ร่วมกับ dialog ยืนยันลบทุกหน้าแอดมิน ถ้า promise ที่ลบไม่เคย resolve ปุ่มและ dialog จะค้างจนต้องรีเฟรช ชุดนี้ทดสอบ hook ตรง ๆ ด้วย fake timer

| ตัว | บังคับว่า |
|---|---|
| DF1 | ลบที่ค้าง (promise ไม่ resolve) → ครบ 15 วินาทีได้ข้อความ retry, `busy` กลับเป็น false, เป้าหมายยังอยู่, กดยกเลิกได้ (ระหว่างกำลังลบ กดยกเลิกไม่ปิด dialog) |
| DF2 | promise reject (เน็ตขาด) → ข้อความเดียวกับ timeout ไม่ใช่ error ดิบ และไม่ปิด dialog |
| DF3 | เซิร์ฟเวอร์ปฏิเสธพร้อมเลขออเดอร์ → เก็บ `reason` + `orderNumbers` ไว้ให้โชว์ และไม่เรียก `onSuccess`; สำเร็จ → ปิด dialog, เคลียร์ error, เรียก `onSuccess` ครั้งเดียว |

## สวิตช์เปิด/ปิดแพ็กเกจในตัวแก้ไขสินค้า (PVT) — `tests/product-variant-toggle.test.tsx`

แพ็กเกจที่ถูกปิดขายไว้ต้องเปิดกลับได้จาก drawer แก้ไขสินค้าโดยไม่ทำให้ตัวเลือกอื่นหรือรหัสโค้ดที่ผูกอยู่หายไป — การเซฟต้องเป็นการแก้ในที่ (ส่ง `id` เดิม) ไม่ใช่ลบแล้วสร้างใหม่ เทสต์เปิดหน้าสินค้าจริง (mock แค่ shell/dialog/api) แล้วดัก body ของ PUT

| ตัว | บังคับว่า |
|---|---|
| PV1 | row ที่ `isActive: false` แสดงสวิตช์ "ปิด" (`aria-pressed="false"`) → กดแล้วพลิกเป็น "เปิด" และกดบันทึกแล้ว `PUT /api/v1/admin/products/p1` ส่ง `variants` หนึ่งตัวที่มี `id` เดิมและ `isActive: true` |

## แผงโอนเงินแมนนวลที่แอดมินกดใช้จริง (MT) — `tests/manual-transfer-form.test.tsx`

หลังแยกหน้าตั้งค่าออกเป็นไฟล์ละแผง (`src/app/management/settings/sections/`) แผงนี้ render ได้จริงใน jsdom แทนการสแกน source — ส่วนที่คุมว่า **ลูกค้าโอนเข้าบัญชีไหน** จึงทดสอบจากพฤติกรรม: โหลด → แก้ → กดปุ่มบันทึกของแผงเอง แล้วดู body ที่ออกไป และดูว่าจอพูดอะไรกับแอดมิน

| ตัว | บังคับว่า |
|---|---|
| MT1 | บัญชีที่โหลดมาจาก GET ถูกเซฟกลับครบทุกช่อง (ชื่อ/เลขบัญชี/ธนาคาร/ประเภท/QR) — การเซฟต้องไม่ทำให้บัญชีที่หน้าร้านใช้อยู่กลายเป็นว่าง และขึ้น "บันทึกแล้ว" เมื่อสำเร็จ |
| MT2 | เลขบัญชีที่แก้ในฟอร์มคือค่าที่ออกไป (ค่าที่โหลดมาตอน mount ไม่ทับสิ่งที่แอดมินพิมพ์) |
| MT3 | สลับประเภทเป็นพร้อมเพย์แล้วเลขบัญชียังอยู่ใน payload |
| MT4 | ตอนปิดใช้งาน ช่องบัญชีถูกซ่อน และเปิดสวิตช์แล้วโผล่ |
| MT5 | PUT ที่ถูกปฏิเสธ (`INVALID_ACCOUNT_NUMBER`) ขึ้น error และปุ่มไม่ขึ้น "บันทึกแล้ว" |
| MT6 | `INVALID_QR_IMAGE_URL` ถูกแปลเป็นข้อความไทยที่แอดมินรู้ว่าต้องทำอะไร |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- เปลี่ยน `accountNumber: form.accountNumber` เป็น `accountNumber: ''` ใน payload → MT1/MT2/MT3 แดง

---

## Inventory ที่ครอบ `.test.tsx` ด้วย (3 พ.ย. 2569) — `tests/quality-gates-coverage.test.ts`

`docs/quality-gates.md` ฉบับก่อนสแกนแค่ `*.test.ts` ทำให้ `.test.tsx` (render จริงใน jsdom) ทั้งหกชุดที่รันทุกครั้งใน `npm test` ไม่ต้องปรากฏในเอกสารเลย และเขียนเพิ่มก็ไม่ได้ เพราะ regex ฝั่ง ghost เคยตัดนามสกุลทิ้งเหลือ `.ts` แล้วฟ้องว่าเป็นรายการผีทั้งที่ไฟล์นั้นมีอยู่จริง G1/G2 จึงจับทั้งสองนามสกุล และทุกชุดที่สแกนเห็นต้องมีทั้งแถวในตารางภาพรวมและหัวข้อของตัวเอง (การเอ่ยในเนื้อความอย่างเดียวไม่นับ — บทเรียนจาก draft แรกที่ปล่อย `password-reset` ผ่านด้วยการอ้างถึงครั้งเดียว)

อีกด้านที่เคยหลุด: `pricing-persistence` มีสองแถวในตารางภาพรวมชี้ไฟล์เดียวกัน (id ซ้ำ, ไฟล์ซ้ำ) ทำให้อ่านเป็นสอง gate ทั้งที่มีอันเดียว — G3 เช็คแค่รูปทรงของแถว ไม่เคยเช็คว่าแถวซ้ำ G5 จึงเพิ่มมาบังคับ "หนึ่งแถวต่อหนึ่งชุด" (ตั้งใจทำแบบนี้เพราะข้อมูลซ้ำคือเอกสารที่ไม่ตรงกับความจริง ถึงจะไม่ถึงขั้นทำให้ไฟล์ไหนหายไป)

`e2e/*.spec.ts` ยังอยู่นอกการตรวจโดยเจตนา: เอกสารอธิบายด้วยแถว E1–E7 และ browser-smoke job, หลายตัวรันเฉพาะใน CI ไม่ใช่ `npm test`, และ vitest glob ไม่เคยเห็นไฟล์เหล่านั้น — regex ของ G1/G2 จึงไม่แตะ `.spec.ts` เลย (ถ้าแตะ จะกลายเป็น ghost ทันทีเพราะไฟล์ไม่ได้อยู่ใน `tests/`)

## กันขายเกินสต๊อก + กันการเดา order lookup (OG) — `tests/order-guards.test.ts`

audit 5 พ.ย. 2569 เจอสองรูตรงขอบของเส้นทางเงิน (ตัวเส้นทางเองแน่นดีแล้ว — Serializable, CAS claim, one-slip-one-order):

1. **ขายโค้ดสุดท้ายซ้ำได้** — สต๊อกถูกตรวจตอนสร้างออเดอร์ แต่โค้ดถูกหยิบตอนยืนยันการชำระเงิน ออเดอร์ที่ยังไม่จ่ายจึงไม่ถืออะไรเลย ลูกค้าสองคนสร้างออเดอร์ของหน่วยสุดท้ายพร้อมกัน โอนทั้งคู่ สลิปใบที่สองตรวจผ่าน แต่ `fulfilOrder` หาโค้ดไม่ได้ → ออเดอร์ถูกพักเป็น `pending_manual_fulfilment` และต้องคืนเงินด้วยมือ
2. **`POST /api/v1/orders/lookup` ไม่มี rate limit** — endpoint นี้คืน `confirmationUuid` ซึ่งเปิด `/orders/<uuid>` ที่ถอดรหัสและแสดงโค้ดที่ซื้อแล้ว และเลขออเดอร์เรียงต่อเนื่อง (`NK-2026-000183`) จึงเป็นการเดารหัสแบบไม่จำกัด

ตามด้วยการแก้รอบที่สอง (1.1.12, 5 พ.ย. 2569) ซึ่งกลับด้านของ OG5: bucket อีเมลเดิมเป็นแบบ peek (นับเฉพาะตอนเจอออเดอร์) ทำให้การเดาพลาดไม่กินโควตาเลย — คือการโจมตีเดียวที่ bucket นี้มีไว้กัน ตอนนี้นับทุกครั้งที่ 10/15 นาที และเพิ่ม OG6 สำหรับสลิปที่มาหลังออเดอร์หมดอายุ (เงินโอนไปแล้วต้องไม่หาย)

| ตัว | บังคับว่า |
|---|---|
| OG1 | ออเดอร์ใหม่ที่ขอหน่วยสุดท้ายถูกปฏิเสธด้วย `OUT_OF_STOCK` เมื่อมีออเดอร์ `pending_payment` อื่นถืออยู่ (ยอดที่ขายได้ = sellable ลบที่ถือ) |
| OG2 | คำขอของ hold ถูกกรองด้วย `order: { status: 'pending_payment' }` เท่านั้น — ไม่ใช่ทั้งตาราง (ไม่อย่างนั้นของจะถูกถือตลอดกาลหลัง sweep เปลี่ยนเป็น `expired`) |
| OG3 | เมื่อไม่มีอะไรถืออยู่ ออเดอร์เดิมผ่านได้ตามปกติ (ยืนยันว่า hold ไม่ได้บล็อกการขายปกติ) |
| OG4 | lookup จาก IP เดียวกันครั้งที่ 11 ภายใน 15 นาทีได้ 429 `RATE_LIMIT_EXCEEDED` พร้อม `Retry-After` |
| OG5 | lookup ที่ไม่เจอออเดอร์ **กิน** โควตาอีเมล — พลาด 10 ครั้งจาก 10 IP (ให้ IP bucket ไม่ใช่ตัวชน) แล้วคำขอที่ 11 ของอีเมลเดิมได้ 429 ขณะที่อีเมลอื่นจาก IP ใหม่ยังได้ 200 |
| OG6 | `claimOrderForConfirmation` รับทั้ง `pending_payment` และ `expired` ใน CAS เดียว — สลิปที่อัปโหลดหลังออเดอร์หมดอายุ 30 นาทียังยืนยันได้ และ `items: { some: {} }` ยังอยู่ใน `where` เดียวกัน |
| OG7 | คำขอ hold มี `createdAt: { gt: cutoff }` โดย cutoff = ตอนนี้ − payment window (30 นาที default) — ของที่ถืออยู่จึงคืนเองตามนาฬิกา ไม่รอ cron (5 พ.ย. 2569: GitHub schedule รันห่างกันหลายชั่วโมง ไม่ใช่ทุก 10 นาที) |

**พังได้จริง — ทดสอบด้วยการใส่มั๊กกลับ**

- ลบ `order: { status: 'pending_payment' }` ออกจาก `where` ของ `groupBy` → OG2 แดง (และของจะถูกถือตลอดกาล)
- เปลี่ยน `heldByVariant.get(variantId) ?? 0` เป็น `0` → OG1 แดง เพราะขายเกินได้อีกครั้ง
- คืน `increment: false` ให้ bucket อีเมล (นับเฉพาะตอน match) → OG5 แดง เพราะยิงพลาด 10 ครั้งแล้วคำขอจริงยังได้ 200
- ลบ `checkRateLimit` ฝั่ง IP ใน route → OG4 ได้ 404 แทน 429
- ตัด `'expired'` ออกจาก `status.in` ของ claim → OG6 แดง (และสลิปที่มาหลัง sweep จะถูกปฏิเสธอีกครั้ง ทั้งที่เงินโอนไปแล้ว)
- ตัด `createdAt: { gt: holdCutoff }` ออกจาก `where` → OG7 แดง (ของจะถูกถือจนกว่า cron จะรัน ซึ่งวัดจริงได้หลายชั่วโมง)

---

## กระเป๋าเงิน ปฏิทิน และยอดที่หายไป (5 พ.ย. 2569) — `tests/wallet-month-totals.test.ts`

ลูกค้าแจ้งว่า "เติมเงินผ่านบัญชีไม่ขึ้นยอดเดือนนี้ และไม่ขึ้นประวัติใช้จ่าย" ทั้งสองอาการมาจาก endpoint เดียวกันและเป็นบั๊กจริงคนละตัว

- **ยอดเติมเดือนนี้** เดิม `topups.filter(...).reduce(...)` บน 20 แถวล่าสุด ซึ่งรวม `wallet_spend` (ค่าติดลบ) ด้วย → การซื้อด้วยเครดิตไปลบยอดเติม และแถวที่เกิน 20 ตกหล่นไม่ถูกนับ ตอนนี้อ่านจาก `topUpLog.aggregate` ที่ `amountThb > 0` + `status: completed` + `createdAt >= bangkokMonthStart()` จึงเป็นยอดเครดิตเข้าจริงของทั้งเดือน
- **ประวัติใช้จ่าย** เดิมไม่มีเลย เพราะอ่านจาก ledger ของกระเป๋า แต่ออเดอร์ที่จ่ายผ่านธนาคาร/สลิปไม่เคยเขียนแถว `wallet_spend` ตอนนี้ `spendHistory` มาจากออเดอร์ `completed` (เลขที่, ยอด, จำนวนชิ้น, ลิงก์หน้าออเดอร์)
- **พังได้จริง** — เปลี่ยน `where.amountThb` กลับเป็น `undefined` → W1 แดง (ยอดกลายเป็นค่าที่หักแล้ว); ถอด `status: 'completed'` ออกจาก `order.findMany` → W2 แดง (where ไม่ตรงแล้ว ออเดอร์ที่ยังไม่จ่ายจะโผล่ในประวัติ)

### ตัวเลขต้องมาจากข้อมูล ไม่ใช่จาก mock — `tests/wallet-topup-month-formula.test.ts`

W1–W3 ข้างบนพิสูจน์แค่ "route ถามคำถามถูก" เพราะเทสต์เป็นคนป้อน `_sum` เอง (฿500) ถ้ามีคนเขียนสูตรผิดแต่ยังเรียก aggregate ด้วย where เดิม เทสต์ชุดนั้นก็ยังเขียว ขณะที่มือถือลูกค้าเห็นเลขผิด

ชุดนี้จึงสร้าง `prisma` ปลอมที่ **กรองแถวจริง** ตาม where (เท่ากับ, `{ gt }`, `{ gte }`, `status`, `orderBy desc`, `take`) แล้วเรียก `GET /api/v1/wallet` ตัวจริง — สูตรยังอยู่ใน route ไม่ได้ถูกคัดลอกมาอยู่ในเทสต์

- **fixture คือเดือนที่มีจริง** — 25 รายการเครดิต = ฿750 (19×฿30 + ฿10 อยู่ใน 20 แถวล่าสุด = ฿580, บวก ฿30/฿30/฿30/฿30/฿50 ที่เก่ากว่า = ฿170) พร้อมแถวซื้อ ฿500 สองครั้ง, เครดิต ฿500 ของเดือนก่อน และ ฿400 ที่ยัง `pending`
- **M1** ยอดต้องเป็น 750 และ "ไม่ใช่ 580" — เทสต์คำนวณผลรวม 20 แถวล่าสุด (สูตรเดิม) ไว้เป็นหลักฐานว่า fixture นี้สร้างบั๊กเดิมได้จริง
- **M2** `topups` ยังถูกจำกัด 20 แถว (หน้ารายการ) แต่ยอดรวมนับครบ 25
- **M3** แถวซื้อที่อยู่เหนือเครดิตในหน้า 20 แถว ต้องไม่หักยอด (90 ไม่ใช่ −10)
- **M4** เครดิตเดือนก่อน/ที่ยังไม่ completed ต้องไม่ถูกนับ (ไม่ใช่ 1250/1150)
- **M5** ออเดอร์ completed ฿9000 ไปลง `spendThisMonthThb`/`lifetimeSpendThb` เท่านั้น
- **พังได้จริง (5 พ.ย. 2569)** — คืนสูตรเดิม (`topups.filter(month).reduce(signed)`) แล้วรันชุดนี้: **ทั้ง 5 เทสต์แดง** ด้วย `expected 580 to be 750` (และ M3 `expected -10 to be 90`); คืนโค้ดเดิมแล้วเขียว 5/5

## transaction หมดอายุกลางทาง — `tests/slip-verify-tx-retry.test.ts`

ออเดอร์ NK-2026-000183 (1 พ.ย. 2569) คือเคสจริง: Slip2Go ตอบ `200200` (สลิปจริง ยอดตรง) แต่ transaction ยืนยันบน Prisma default 5 วินาทีหมดอายุกลางทาง (P2028) บน worker ที่เพิ่งตื่น → `500 FULFILMENT_FAILED` ทั้งที่เงินเข้าแล้ว และออเดอร์ยัง `pending_payment` รอหมดอายุ

แก้ด้วย `timeout: 30_000` + `maxWait: 10_000` และ retry อัตโนมัติ **หนึ่งครั้ง** (`CONFIRM_TX_ATTEMPTS = 2`) — แต่ทั้งสองสาขาไม่เคยถูกพิสูจน์ เพราะเชื่อกันว่าต้องใช้สลิปจริงกับ DB จริง

ไม่ต้องใช้สลิปจริง:สิ่งที่ถูกปลอมคือ **ขอบที่ช้า** (transaction) เท่านั้น

- `$transaction` ปลอมทำงานของผู้เรียกบน draft ที่ถูกทิ้ง แล้วโยน error รูป P2028 — ตรงกับ semantics จริงที่ว่า "transaction ตายทั้งก้อน" (rollback) โดยค่า timeout ที่ส่งไปยัง Prisma ยังเป็น 30s/10s ของ production
- **R1** รอบแรกหมดอายุ รอบสองสำเร็จ → `200 confirmed`, `verifySlip2Go` ถูกเรียก **ครั้งเดียว** (ไม่ตรวจ/ไม่ตัดเงินซ้ำ), มี attempt แถวเดียวที่ `succeeded`, claim/fulfil เกิดครั้งเดียว, ไม่มี reconciliation
- **R2** หมดอายุทั้งสองรอบ → คำตอบคือ `200 pending_manual_fulfilment` พร้อม `paymentVerified: true` (ไม่ใช่ 500 ให้ลูกค้าที่โอนเงินแล้ว), ออเดอร์ถูก park ด้วย `DELIVERY_PENDING`, attempt บันทึกครั้งเดียว
- **R3** ถ้า park ก็พัง → `500 RECONCILIATION_REQUIRED` เป็นคำตอบที่ซื่อสัตย์ **และ** มี reconciliation row ส่งถึงคน, ออเดอร์ยัง `pending_payment`, attempt ยัง `pending` ไม่มี claim ครึ่ง ๆ
- **R4** error ที่ไม่ใช่ P2028/P2034 (เช่น exception ธรรมดาใน transaction) ต้อง **ไม่** ถูก retry — มีแค่ transaction ที่หายไปเท่านั้นที่รันซ้ำได้
- **พังได้จริง (5 พ.ย. 2569)** — ตั้ง `CONFIRM_TX_ATTEMPTS = 1` → R1 แดง (`expected 'pending_manual_fulfilment' to be 'confirmed'`) และ R2 แดง; เอา parking transaction ออก → R2/R4 แดง (`expected 500 to be 200`); คืนโค้ดเดิม → 4/4 เขียว

## ใบกำกับภาษีเป็นสวิตช์ ไม่ใช่ฟีเจอร์ถาวร (5 พ.ย. 2569) — `tests/tax-invoice-setting.test.ts`, `tests/checkout-tax-invoice-gate.test.tsx`

เจ้าของร้านออกใบกำกับภาษีไม่ได้ จึงต้องปิดรับคำขอได้ทั้งระบบ ไม่ใช่ซ่อนแค่บางหน้า

- **ค่าเริ่มต้นคือเปิด** — ไม่มีแถว `SiteSetting('tax_invoice')` หรือ JSON เสีย = เปิด เพราะการตั้งค่าที่หายไปต้องไม่ลบฟีเจอร์ที่ร้านใช้อยู่เงียบ ๆ
- **จงใจไม่ coerce** — `PUT` ที่ส่ง `"false"`/`0`/`null` ตอบ 400 (บทเรียนเดียวกับ `/settings/vat`) เพราะสวิตช์นี้คุมสิ่งที่สัญญากับลูกค้า
- **ครบทั้งสี่จุด** — checkout (ซ่อน toggle + บังคับ `requiresTaxInvoice: false` ตอน submit), `POST /api/v1/orders` (ทิ้ง flag จากแท็บเก่า ไม่บล็อกออเดอร์), เมนูบัญชี (ซ่อนแถว ใบกำกับภาษี), และหน้าลูกค้า (ขึ้นข้อความว่าปิดรับคำขอใหม่ แต่ใบเก่ายังโหลดได้)
- **พังได้จริง** — เอา `taxInvoiceEnabled &&` ออกจาก `ContactForm` → G1/G2 แดง; เปลี่ยนค่า default ของ `getTaxInvoiceConfig` เป็น `false` → T1 แดง

### สองจุดที่เดิมพิสูจน์ด้วยมือเท่านั้น — `tests/tax-invoice-order-drop.test.ts`, `tests/account-nav-tax-invoice.test.tsx`

ข้อความข้างบนอ้างว่า "ครบทั้งสี่จุด" แต่สองจุดไม่เคยมีเทสต์: ฝั่งเซิร์ฟเวอร์ (แท็บที่เปิดค้างก่อนปิดสวิตช์ยัง POST flag มาถูกทิ้งหรือไม่) และเมนูบัญชี (แถวลิงก์หายจริงหรือแค่ตั้งใจให้หาย)

- **D1** `POST /api/v1/orders` (handler จริง, mock แค่ dependency) ต้องส่ง `requiresTaxInvoice: false` เข้า `createOrder` เมื่อสวิตช์ปิด **และยังสร้างออเดอร์ 201**; **D2** สวิตช์เปิดต้องคง `true`
- **N1** `AccountLayout` ตัวจริงใน jsdom: ปิดสวิตช์แล้วไม่มีลิงก์ ใบกำกับภาษี แต่ลิงก์อื่นอยู่ครบ; **N2** เปิดแล้วกลับมา
- **พังได้จริง** — ถอด `taxInvoice.enabled &&` ออกจาก route → D1 แดง (`expected true to be false`); เปลี่ยน `navItems` เป็น `NAV_ITEMS` ตรง ๆ → N1 แดง

## โค้ดที่ซื้อต้องคัดลอกได้บนมือถือ (5 พ.ย. 2569) — `tests/account-codes-copy.test.tsx`

- `navigator.clipboard.writeText` ตรง ๆ ไม่มี fallback = การแตะที่เงียบสนิทบนเบราว์เซอร์มือถือ/เว็บวิวในแอป (permission/secure-context ไม่ผ่าน)
- ตอนนี้ใช้ `CopyButton` ตัวเดียวกับหน้าออเดอร์: ลอง Clipboard API ก่อน, พังก็สร้าง textarea + `execCommand('copy')`, พังอีกก็ขึ้น "คัดลอกไม่สำเร็จ"
- ปุ่มมีทุกใบรวมโค้ดที่ใช้แล้ว (คนยังต้องใช้เก็บเป็นหลักฐาน) และเลย์เอาต์จะ stack บนจอแคบ ไม่ให้โค้ดยาวดันปุ่มตกขอบ

## สต็อกติดลบต้องไม่ลบของที่เพิ่งเติม (6 พ.ย. 2569) — `tests/fulfilment-stock-clamp.test.ts`

`fulfilOrder` จ่ายโค้ดแล้วลด `ProductVariant.stock` แล้วปัดเป็น 0 เพราะสต็อกอาจไม่ตรงกับคลังโค้ด — สองคำสั่งแยกกัน และคำสั่งที่สองเดิมเป็น `update({ data: { stock: 0 } })` เปล่า ๆ

- **ปัญหาจริง** — ถ้าแอดมินเติมสต็อก (เช่น `stock: 10`) commit ระหว่างสองคำสั่ง ค่า 10 จะถูกเขียนทับเป็น 0: ของที่เพิ่งเติมหายเงียบ ๆ, StockMove บันทึก `stockAfter: 0`, และออเดอร์ถัดไปเจอของหมดอีกครั้ง
- **ตอนนี้** — ปัดด้วย `updateMany({ where: { id, stock: { lt: 0 } }, data: { stock: 0 } })` แถวที่ไม่ติดลบแล้วจึงไม่ถูกแตะ · `stockAfter` ยังเป็น `Math.max(variant.stock, 0)` (ประวัติยังบันทึก 0 หลังปัด)
- **C1** สต็อก 0 สั่ง 2 → จบที่ 0 และ StockMove `stockAfter: 0` · **C2** เติม 10 ระหว่างกลาง → ต้องเหลือ 10 · **C3** สต็อก 5 สั่ง 2 → เหลือ 3 และไม่แตะ clamp เลย
- **พังได้จริง (6 พ.ย. 2569)** — คืน `update({ data: { stock: 0 } })` แล้วรันชุดนี้: C1/C3 เขียว แต่ **C2 แดง `expected +0 to be 10`**
- ที่ fake คือ DB เท่านั้น: `productVariant` ของ fake เคารพ `where` เหมือน Postgres และปล่อยให้การเติมสต็อกเกิดที่ interleaving ที่เคยทำข้อมูลหาย

## ชีตค้นหาบนมือถือ + ดูล่าสุด (6 พ.ย. 2569) — `tests/recently-viewed.test.ts`

แท็บ ค้นหา บนมือถือเคยพาไปหน้า `/search` เฉย ๆ — หน้าเต็มที่มีช่องค้นหาแต่ไม่มีอะไรบอกว่าเคยดูอะไรไว้ ชีตใหม่ (client ask จากภาพอ้างอิง) เปิดทับทันที: ช่องค้นหา + ยกเลิก, คำแนะนำสดจาก `/api/v1/search/suggest`, ชิปหมวดหมู่จริงเป็น "ลองค้นหา", และสินค้าที่เพิ่งเปิดเป็น "ดูล่าสุด"

- **ดูล่าสุดมาจากไหน** — `src/lib/recentlyViewed.ts` เก็บ 8 รายการล่าสุดใน localStorage (`nk-recent-products`) และ `RecentlyViewedTracker` (client, ไม่เรนเดอร์อะไร) บันทึกทุกครั้งที่เปิดหน้าสินค้า · ไม่มีเซิร์ฟเวอร์ ไม่มีบัญชี ไม่มีข้อมูลส่วนตัวเกินชื่อ/ราคา/รูปที่หน้านั้นแสดงอยู่แล้ว
- **R1** สินค้าใหม่สุดอยู่หน้า · **R2** เปิดซ้ำย้ายไปหน้าแทนการซ้ำ · **R3** เก็บไม่เกิน 8 · **R4** ไม่มี `window` (SSR/เทสต์) อ่านได้ `[]` ไม่ throw
- **ทำไมต้องกัน** — ค่าใน localStorage ไม่ผ่านการตรวจของใคร: build เก่า, devtools หรือการเขียนค้างครึ่งทางทำให้ `JSON.parse` พัง และ Safari โหมดส่วนตัว/quota ทำให้ `setItem` โยน — ทั้งคู่ต้องไม่ล้มชีตค้นหา
- **พังได้จริง** — เปลี่ยน `withRecent` เป็น `[...list, item]` → R2 แดง (`a` โผล่สองครั้ง); ถอด `try/catch` ใน `readRecentProducts` แล้วให้ค่าเป็น `"{oops"` → R4 แดง

## ลิงก์ที่ส่งหาลูกค้ามีเจ้าของเดียว (6 พ.ย. 2569) — `tests/site-url.test.ts`

ที่อยู่ของออเดอร์ในอีเมลถูกประกอบสองที่: ตอนส่งมอบ (`lib/fulfilment.ts`) และตอน "ส่งเมลซ้ำ" จากหลังบ้าน (`src/api/orderLookup.ts`) และสองที่นั้นพังไม่เหมือนกัน

- **ปัญหาจริง** — fulfilment fail-closed: production ที่ไม่มี `NEXT_PUBLIC_SITE_URL` จะโยนทันที ส่วน orderLookup ต่อท้ายด้วย `?? 'http://localhost:3000'` จึงส่งเมลที่ดูปกติออกไปได้จริง แต่ลิงก์ชี้เข้าเครื่องของลูกค้าเอง — และนี่คือเส้นทางที่แอดมินกดตอนลูกค้าบอกว่า "ไม่ได้รับโค้ด" พอดี
- **ตอนนี้** — `src/lib/siteUrl.ts` เป็นเจ้าของเดียว (ค่าที่ตั้งไว้ชนะ, ตัด `/` ท้าย, production ไม่มีค่าสำรอง, dev ใช้ localhost) และทั้ง fulfilment + orderLookup เรียกตัวเดียวกัน · `publicOrigin()` ใน `lib/siteConfig.ts` ยังคงเป็นตัวหลวมสำหรับ metadata/canonical เพราะเป็น URL ที่เราเรนเดอร์เอง ไม่ได้ส่งให้ลูกค้า
- **S1** production + ไม่มีตัวแปร → ทั้งสองเส้นทางโยนก่อนแตะอีเมล/outbox (ยืนยันว่า mailer และ `enqueueEmail` ไม่ถูกเรียกเลย) · **S2** ค่าที่ตั้งไว้ชนะและเป็น host ของลิงก์ · **S3** นอก production ยังได้ localhost ตามเดิม
- **พังได้จริง (6 พ.ย. 2569)** — ถอด guard ของ production ออกจาก `siteUrl()` แล้วรันชุดนี้: S2/S3 เขียว แต่ **S1 แดง `AssertionError: expected [Function] to throw an error`**

## เมนูบัญชีบนมือถือ (6 พ.ย. 2569) — `tests/mobile-bottom-nav-menu.test.tsx`

`MobileBottomNav` เปลี่ยนปุ่มบัญชีเป็น chooser เมื่อมี session แอดมิน (เข้าแดชบอร์ด / โปรไฟล์ผู้ดูแล — รหัสผ่าน/2FA) พฤติกรรมมีอยู่แล้ว แต่ไม่มีเกตเลย

- **M1** ปิดตอน mount: `aria-expanded="false"`, `aria-haspopup="menu"`, ไม่มี `role="menu"` ใน tree · **M2** แตะครั้งเดียวเปิด พร้อมปลายทางทั้งสองและอีเมลของบัญชี · **M3** pathname เปลี่ยน (กดปลายทางหรือ back) → ปิดเอง · **M4** ไม่มีแท็บล่างใน `/management` เพราะหน้านั้นมี chrome ของตัวเอง
- **ทำไมต้องกัน** — เมนูที่เปิดค้างหลังนำทางจะทับเนื้อหา และ `aria-expanded` ที่ค้าง `true` ทำให้ screen reader ประกาศผิด — ทั้งคู่ไม่มีอาการให้เห็นตอน build
- **พังได้จริง (6 พ.ย. 2569)** — ลบ `useEffect(() => setAdminMenuOpen(false), [pathname])` แล้วรันชุดนี้: M1/M2/M4 เขียว แต่ **M3 แดง** (ยังเจอ `role="menu"` หลังเปลี่ยนเส้นทาง)

## ชื่อแพ็กเกจในรายการออเดอร์ (13 พ.ย. 2569) — `tests/order-line-label.test.tsx`

ฟีดแบ็กลูกค้า: "เรื่องแสดงออเด้อยังไม่หาย … ไม่รู้ว่ารายการไหนคือของอันไหน"

- **ปัญหาจริง** — `OrderItem.skuCode` คือ snapshot ของ `ProductVariant.label` (pricing engine เขียน label ลงคอลัมน์นี้) แต่ UI ทุกหน้าพิมพ์ `{skuCode} × {quantity}` ออเดอร์ NK-2026-000203 จึงขึ้น "2 × 3" และ "1 × 2" ซึ่งอ่านเป็นชื่อแพ็กเกจคูณอะไรก็ไม่รู้ และแยกรายการที่ชื่อสินค้าเดียวกันไม่ออก
- **ตอนนี้** — `src/lib/orderLineLabel.ts` เป็นเจ้าของเดียว: `orderLineOptionLabel()` ตัดค่าว่าง/`default` และ `formatOrderLineDetail()` คืน "แพ็กเกจ 1 · จำนวน 3" · ใช้ในการ์ดออเดอร์ลูกค้า (`OrderDetailCard`), หน้าสรุปการชำระเงิน, รายละเอียดออเดอร์ฝั่งแอดมิน, dialog เปิดโค้ด และประวัติลูกค้า
- **L1–L3** ตัวจัดรูปแบบ (มี label / ไม่มี label / ค่า `default` / ช่องว่าง) · **L4** การ์ดที่มีสองบรรทัดสินค้าเดียวกันต้องแสดง "แพ็กเกจ เมลร้าน · จำนวน 2" และ "แพ็กเกจ เมลลูกค้า · จำนวน 3" แยกกัน
- **ทำไมต้องกัน** — ไม่มี type error และไม่มีอาการตอน build: ถ้ามีคนเผลอกลับไปพิมพ์ `skuCode × quantity` หน้าเว็บยังสวย แต่ลูกค้าแยกรายการไม่ได้อีก
- **พังได้จริง (13 พ.ย. 2569)** — เปลี่ยน `formatOrderLineDetail` ให้คืน `skuCode + " × " + qty` แล้วรันชุดนี้: L1/L4 แดง

## สลิปเติมเงินต้องไม่ถูก note ทับ (13 พ.ย. 2569) — `tests/admin-topup-review.test.ts`

ผลจาก audit: "top-up note ทับ slip link ใน `reference`"

- **ปัญหาจริง** — `TopUpLog.reference` เก็บ `/api/v1/payments/slip-download/<id>` ซึ่งเป็นหลักฐานการโอนที่แอดมินเพิ่งเปิดดู แต่ `POST /api/v1/admin/topups/[id]` เขียน `reference: note` ทับทั้งคอลัมน์เมื่อมีหมายเหตุ ทำให้หลังอนุมัติ/ปฏิเสธ สลิปหายจากหน้าประวัติเติมเงิน ขณะที่ `ReferenceCell` ยังแยกคอลัมน์ด้วย `|` เป็น สลิป + หมายเหตุ
- **ตอนนี้** — route ต่อท้าย: มีสลิปอยู่แล้ว → `log.reference + "|" + note` · ไม่ส่ง note → ไม่แตะคอลัมน์เดิม · แถวที่ไม่มีสลิป (เครดิตที่แอดมินปรับเอง) เก็บ note เดี่ยวได้เหมือนเดิม
- **T1–T4** อนุมัติพร้อม note ต้องได้ สลิป + note · อนุมัติเปล่าไม่แตะ reference · แถวไม่มีสลิปเก็บ note เดี่ยว · ปฏิเสธพร้อม note ต้องคงสลิปและสถานะ `failed`
- **ทำไมต้องกัน** — ไม่มี type error และหน้าแอดมินยังแสดงผลได้ทั้งสองแบบ: ถ้าเขียนทับอีก หลักฐานการโอนจะหายเงียบ ๆ ไม่มีใครเห็นตอน build

## รูปที่อัปโหลดแต่ไม่มีใครใช้ต้องถูกลบ (13 พ.ย. 2569) — `tests/image-orphan-cleanup.test.ts`

ผลจาก audit: "`image:` rows ไม่ถูกลบ"

- **ปัญหาจริง** — `POST /api/v1/admin/upload` เก็บรูปเป็น SiteSetting row `image:<key>` และคืน path `/api/v1/images/<key>` ให้สินค้าใช้ · ตอนเปลี่ยนรูป มีแค่ `Product.imageUrl` ที่เปลี่ยน row เก่าจึงค้างใน DB ตลอดไป (production: 58 row / 46 MB โดย 29 row / 16 MB ไม่มีใครอ้างถึง)
- **ตอนนี้** — `src/lib/imageCleanup.ts` เก็บกวาดหลังอัปโหลดสำเร็จ: ลบ row ที่ไม่มี product หรือ setting อื่นอ้างถึง และมีอายุเกิน 24 ชม. (แอดมินอัปโหลดก่อนกดบันทึกสินค้า จึงห้ามลบของใหม่) · อ่านค่าเป็น URL หรือ `image:` ตรง ๆ ก็ได้ · ลบไม่สำเร็จไม่ทำให้อัปโหลดล้ม
- **I1–I3** ลบเฉพาะ row เก่าที่ไม่มีใครอ้างและรายงานไบต์ที่คืนมา · row อายุน้อยกว่า 24 ชม. ต้องไม่ถูกแตะ · row ที่ setting อ้างถึงแบบ `image:<key>` ต้องอยู่
- **ทำไมต้องกัน** — ไม่มี type error และการอัปโหลดยังสำเร็จเหมือนเดิม: ถ้า pruner กลับไปลบของใหม่ รูปที่เพิ่งอัปโหลดจะหายก่อนกดบันทึกสินค้า

## รูปสินค้าย้ายจากฐานข้อมูลไปเป็นไฟล์ (14 พ.ย. 2569) — `tests/image-file-store.test.ts`

ผลจาก egress ของ Supabase: "ทุกการเปิดหน้าเว็บดึงรูปจาก DB"

- **ปัญหาจริง** — `POST /api/v1/admin/upload` เขียน `SiteSetting` row `image:<key>` เป็น data URL และ `GET /api/v1/images/[key]` decode ทุกครั้ง · บน copy มี 31 row = 34.4 MB (ใหญ่สุด 2.68 MB) จากทั้งหมด 46.2 MB ของตาราง SiteSetting · ทุก page view ที่มีรูปคือ egress ก้อนโตจาก DB
- **ตอนนี้** — `src/lib/imageStore.ts` เขียนไฟล์แบบ atomic (`.partial` แล้ว rename) ใต้ `NK_MEDIA_DIR` (ค่าเริ่มต้น `<cwd>/storage/media`) · `GET /api/v1/images/[key]` อ่านดิสก์ก่อนและไม่แตะ DB เลยเมื่อไฟล์มีอยู่ · ถ้าไม่มีไฟล์จึงค่อย fallback ไป row เดิม, ปฏิเสธ `slip:` ด้วย 403 เหมือนเดิม · upload ยังเขียน DB ให้เฉพาะ host ที่เขียนดิสก์ไม่ได้ · `scripts/extract-images-to-files.mjs` ย้าย row เก่าโดย verify SHA-256 จากไฟล์ก่อนลบ (dry-run เป็นค่าเริ่มต้น)
- **F1–F4** ไฟล์ที่เขียนแล้วอ่านกลับได้ไบต์ตรงกันและ MIME มาจาก suffix ของ key · route เสิร์ฟจากดิสก์โดยไม่เรียก prisma เลย · ไฟล์หาย/ยังไม่ย้ายต้องตกไปใช้ row เดิม · สลิปไม่โผล่ทาง route สาธารณะ และ key ที่มี `..`/`/` ถูกปฏิเสธ
- **ขยะบนดิสก์** — การย้ายไปไฟล์ทำให้ตัวเก็บกวาดเดิม (ซึ่งลบเฉพาะ row) ไม่มีอะไรให้ทำ: `pruneOrphanImageFiles` ลบไฟล์ที่ไม่มี Product/setting อ้างถึงและเก่ากว่า 24 ชม. โดยไม่แตะไฟล์ชื่อที่ไม่ใช่ key (เช่น `.partial`) — เทสต์อยู่ใน `tests/image-orphan-cleanup.test.ts` ชุดเดียวกัน
- **ทำไมต้องกัน** — รูปหายแล้วหน้าเว็บยัง 200 แต่เป็นช่องว่าง: ถ้า route เผลอเรียก DB ก่อน ต้นทุน egress จะกลับมาเงียบ ๆ และถ้าไม่มี fallback รูปรุ่นเก่าจะ 404 ทันทีที่ deploy

## ปุ่มย้อนกลับปิด overlay และล็อกการเลื่อนแบบ iOS (13 พ.ย. 2569) — `tests/mobile-overlay.test.tsx`

ผลจาก audit มือถือรอบเต็ม: "Android back ไม่ปิดตะกร้า/ชีตค้นหา และ iOS เลื่อนพื้นหลังทะลุ overlay"

- **ปัญหาจริง** — วัดบน production: เปิดตะกร้าแล้ว `history.length` ไม่ขยับเลย กด back จึงพาออกจากหน้าไปหน้าถัดไปโดยทิ้งตะกร้าค้าง และ `body { overflow: hidden }` ที่ใช้อยู่เดิมไม่หยุดการลากพื้นหลังบน iOS Safari (รวมถึง rubber-band) เพราะ Safari ไม่นับ overflow ของ body ในการล็อกสกรอล
- **ตอนนี้** — `src/hooks/useMobileOverlay.ts` เป็นเจ้าของสองอย่าง: `useOverlayDismiss` push history หนึ่ง entry ที่ติด marker `__nkOverlay` (คัดลอก state ของ router ไว้ จึงกลับไป entry เดิมได้ตรง) และปิด overlay เฉพาะเมื่อ `popstate` ไปตกที่ entry ที่ไม่ใช่ของตัวเอง — ซ้อนกันจึงถอยออกจากตัวในก่อน · ปิดจาก UI จะ `history.back()` เฉพาะเมื่อ entry ปัจจุบันยังเป็นของตัวเอง (นำทางไปแล้วจะไม่ back) · `useScrollLock` ตรึง `position: fixed; top: -scrollY` พร้อมชดเชย scrollbar แล้วคืน style และ `scrollTo(0, savedY)` เมื่อปิดตัวสุดท้าย (ถ้าเส้นทางเปลี่ยนจะคืน style แต่ไม่ลาก offset เก่าไปหน้าใหม่)
- **H1–H5** เปิดแล้ว push 1 entry · back ที่ตกนอก entry ปิด overlay · ปิดจาก UI เก็บ entry คืน · ซ้อนสองชั้นถอยออกทีละชั้น · ไม่มี overlay แล้วไม่แตะ history เลย · **S1–S4** body ถูก freeze ที่ -scrollY และคืน style · คืน offset เดิมเป๊ะ · ซ้อนกันปลดล็อกครั้งเดียวตอนปิดตัวสุดท้าย · ปิดเพราะเปลี่ยนเส้นทางไม่คืน offset เก่า
- **ทำไมต้องกัน** — ทั้งสองอย่างไม่มีอาการตอน build: history ที่ค้างทำให้ผู้ใช้ต้องกด back สองครั้งหรือหลุดออกจากหน้า และ scroll ที่ไม่ถูกคืนทำให้กลับมาแล้วหน้าอยู่คนละที่ — ตรวจด้วย unit test อย่างเดียวไม่พอ จึงมีสคริปต์ Playwright ขับ build จริงที่ 390×844 และ 360×800 ตรวจ URL/ลำดับ overlay/offset ด้วย
- **พังได้จริง (13 พ.ย. 2569)** — ถอด `useOverlayDismiss` ออกจาก `CartDrawer` แล้วรันสคริปต์: back ปิดตะกร้าไม่สำเร็จและ URL เปลี่ยน · ถอด `useScrollLock` ออกแล้ววัด: `body.style.position` ไม่ใช่ `fixed` และ offset หลังปิดไม่ตรง

## สรุป audit มือถือทั้งฉบับ (13 พ.ย. 2569)

ภาพรวม iOS/Android ทุกข้อ — safe-area/`viewport-fit=cover`, touch targets, HEIC และรายการที่ต้องทดสอบบนเครื่องจริง — อยู่ใน [mobile-audit.md](./mobile-audit.md) ตารางนี้ยังเป็นเจ้าของ gate; เคสใหม่สองตัว (`audit round 5: ...`, `safe-area plumbing ...`) อยู่ใน `e2e/touch-targets.spec.ts` และรันด้วย `npm run test:e2e` (e2e ไม่อยู่ใน inventory ของ `npm test` ตามดีไซน์) โดย safe-area พิสูจน์ด้วยการตั้ง `--nk-safe-bottom: 34px` แล้ววัดว่า taskbar และ content spacer โตตาม 34px พร้อมกัน

## Deploy artifact ต้องพา gate ไปเองด้วย (15 พ.ย. 2569) — `tests/deploy-artifact-selftest.test.ts`

ผลจาก P0-2: release ที่ live อยู่ (`206a6a2`) อยู่บน branch ไหนก็ไม่รู้ และสคริปต์ gate เกิดมาหลัง release บางตัว

- **ปัญหาจริง** — การ publish คือ force-push ไป orphan branch `deploy-artifact` ที่มีแค่ tarball · GitHub ไม่เริ่ม workflow `push` ถ้าไฟล์ workflow ไม่ได้อยู่ใน tree ที่ push ไป (วัดแล้ว 15 พ.ย. 2569: ไม่มีอะไรทำงานเลย) และ job จะ checkout commit ที่ subject ระบุ ซึ่งอาจเก่ากว่าตัวสคริปต์ gate
- **ตอนนี้** — `scripts/deploy-artifact.sh` ยัด workflow + `scripts/ci-postswitch-gate.sh` + `scripts/wait-for-build.mjs` (และ `postswitch-check.mjs` ถ้ามี) ลง artifact tree ด้วยเหตุผลเดียวกัน: release เก่าต้อง certify ได้ · subject ยังเป็น `deploy bundle <BUILD_ID> (git <40-hex>)` ซึ่ง workflow parse
- **สิ่งที่เทสต์พิสูจน์** — tree ที่ publish มี 4 ไฟล์ตามที่สคริปต์ตั้งใจ (ไม่มากกว่านั้น) · gate รันจาก commit ที่ subject ระบุ ไม่ใช่ default branch ที่ไม่มีสคริปต์ · ทางล้มทุกทาง exit ไม่เป็นศูนย์และบอกสิ่งที่ทำไม่ได้ (site ไม่เสิร์ฟ build นั้น, ไม่มี artifact ref, ไม่มี DB)
- **ของคู่กัน** — `scripts/target-db-check.mjs` ตอบคำถามก่อน step แรกของ cutover ว่า "ฐานปลายทางมีอยู่แล้วหรือยัง": `prisma migrate deploy` สร้างฐาน MySQL ที่ไม่มีให้เอง คำผิดใน `TARGET_DATABASE_URL` จึงไม่ล้ม แต่ migrate ฐานเปล่าแล้ว ETL เทข้อมูลจริงลงไป · แยก "ฐานไม่มี" (exit 3) ออกจาก "ต่อเซิร์ฟเวอร์ไม่ได้" (exit 4)
- **ทำไมต้องกัน** — gate ที่ skip ตัวเองให้ผลเหมือน release ที่ผ่าน: ไม่มีอะไรแดงและไม่มีใครรู้ว่ายังไม่ได้ตรวจ

## Stock ledger reconciliation — `tests/stock-reconcile.test.ts` (2026-11-17)

`scripts/stock-reconcile.mjs` ตอบคำถาม "27 vs 62" ด้วยการ replay `stockAfter` ของทุก `StockMove` เทียบกับ `ProductVariant.stock` — gate นี้กันไม่ให้มันกลับไปรายงาน DRIFT ผิด ๆ (ซึ่งเคยเกิดจริง 2026-11-16) หรือกลับไปเงียบเมื่อมี drift จริง

- **enforce อะไร:** (1) bulk void ต้องไม่เป็น DRIFT — clamp ครั้งเดียวมีผลกับ Σ(delta) เท่ากับ **overshoot** (`0 − expected`) ไม่ใช่จำนวนครั้ง: void 5 จากสต็อก 2 ทำให้ ledger หาย 5 แต่ counter หาย 2 ⇒ shortfall −3 จาก clamp 1 ครั้ง; (2) single-unit void ยังต้องอธิบายได้ (overshoot 1, gap −1); (3) chain ที่ `stockAfter` เพี้ยน หรือ counter ไม่ตรง tail ต้องยัง `consistent: false` พร้อม `unexplained: 1`; (4) CLI contract — `--help` = 0, flag แปลก / `--url` ที่ไม่มีค่า / ไม่มี URL = 2
- **อยู่ไฟล์ไหน:** pure logic `reconcile()` และตัวอ่าน flag ของ `scripts/stock-reconcile.mjs`
- **รันยังไง:** `npx vitest run tests/stock-reconcile.test.ts` (ไม่ต้องมี DB — เคส CLI รันด้วย env ที่ไม่มี `DATABASE_URL`)
- **แก้เมื่อแดง:** เคส clamp แดง ⇒ ดู `clampOvershoot`; การเทียบที่ถูกคือ `shortfall === -clampOvershoot` **ห้าม** ผ่อน assertion ฝั่ง drift เพราะสองเคสสุดท้ายคือหลักฐานว่า fix นี้ไม่ใช่ "เลิกรายงาน drift"
- **negative control:** bug เดิม (`shortfall === -clamps`) ถูกเขียนเป็น assertion ตรง ๆ ในเคสแรก (`expect(shortfall).not.toBe(-clamps)`) — ใครย้อน fix กลับ เคสนี้แดงทันที

## GiftCode availability invariant — `tests/giftcode-available-invariant.test.ts` (2026-11-17)

Production held **13** `available` GiftCodes with `variantId IS NULL` — counted as พร้อมขาย, visible in no product row, sellable by nothing. The app does not create them: `src/lib/catalogPurge.ts` detaches only `reserved`/`delivered` and deletes every other status, and both `scripts/purge-test-*.mjs` delete rather than detach. All 13 shared `updatedAt = 2026-11-14 12:37` with no `catalog.product_purge` audit near that minute, so they came from a one-off scripted/manual statement — the class of change a unit test cannot intercept.

- **enforce อะไร:** the invariant is enforced in the **database** (`prisma/migrations/20261117093000_giftcode_available_requires_variant`) with `BEFORE INSERT`/`BEFORE UPDATE` triggers that `SIGNAL SQLSTATE '45000'` when `status = 'available' AND variantId IS NULL`. Triggers were chosen over a `CHECK` constraint because the 13 legacy rows would fail a CHECK at apply time; triggers judge only new writes, so the migration can ship before those rows are retired.
- **อยู่ไฟล์ไหน:** the SQL above; the suite reads that migration file and applies **its own text** to a throwaway `GiftCodeGuardProbe` table, so deleting a trigger from the migration turns this red.
- **รันยังไง:** `DATABASE_URL=mysql://…@127.0.0.1:3306/<scratch> npx vitest run tests/giftcode-available-invariant.test.ts` — the suite **skips** unless the URL is loopback (`127.0.0.1`/`localhost`), so it can never create a table on the shop. CI's `mariadb:10.11` service satisfies that.
- **ครอบอะไร:** insert available+NULL → refused; insert available+variant → allowed; detach a sellable code → refused; revive a detached code back to available (the refill vector) → refused; retire (`status = voided`, then detached) → still allowed, which is how the live 13 get cleaned up.
- **แก้เมื่อแดง:** the fix is never to null the variant. Either attach the code to a real variant, or retire it via คลังสินค้า → โค้ดที่ไม่มีสินค้า (audit row `inventory.code_void`, `detached: true`).

## Detached retire on a real database — `tests/retire-detached-integration.test.ts` (2026-11-17)

`tests/admin-stored-accounts.test.ts` pins what the void handler *passes* to prisma. This suite is the other half: it seeds a detached `available` GiftCode (and an attached one as control), calls the real `PATCH /api/v1/admin/inventory/codes/:id/void` handler, and then reads the database back in SQL — `status = voided`, `voidedById`, `voidReason`, `voidedAt`, one `inventory.code_void` audit row whose JSON metadata carries `detached: true` and `variantId: null`, **zero** `StockMove` rows for the variant and `stock` unchanged at 5. The attached control must produce exactly one `-1/void` move and `stock` 4, so a passing run cannot mean "the branch stopped voiding anything".

- **why the fixture drops triggers:** the guard from `20261117093000_giftcode_available_requires_variant` refuses to create `available` + `variantId IS NULL`, so the seed drops both triggers, inserts, and re-applies the migration's own SQL before the handler runs — reproducing production's state (legacy rows, guards active).
- **safety:** skips unless `DATABASE_URL` is loopback (`127.0.0.1`/`localhost`), so it can never touch the shop; with no DB it reports `skipped` and the rest of `npm test` is unaffected.
- **schema:** if the target database has no `GiftCode` table it runs `prisma migrate deploy` first, so a fresh scratch database is enough (`CREATE DATABASE nk_retire`).
- **รันยังไง:** `DATABASE_URL=mysql://root:@127.0.0.1:3306/nk_retire npx vitest run tests/retire-detached-integration.test.ts` → 2 passed, ~10 s.
- **evidence it bites:** restoring the old `409 CODE_DETACHED` refusal in the void route fails exactly the detached case (`1 failed | 1 passed`), while the attached control keeps passing; restoring the file byte-for-byte returns `2 passed`.

## Inventory orphans block — `tests/inventory-orphans.test.ts` (2026-11-17)

A GiftCode detached from its product (`variantId: null`) appears in **no** product row, so `GET /api/v1/admin/inventory`'s `orphans` block is the only screen where the 13 production rows (2026-11-17) were visible — and the only place they can be retired from. Without a guard, a silent regression makes them invisible again, which is how they survived unnoticed for weeks.

- **enforce อะไร:** `orphans.total` counts every detached code and `orphans.available` the still-`available` subset, both via `count()` with distinct `where` clauses; the list is `available` only, `createdAt` ascending, `take: 200`; `available` is **not** `codes.length`, so the cap cannot understate the backlog; rows carry only `id`/`masked`/`createdAt` and never the plaintext; a row whose ciphertext will not decrypt reports `(อ่านไม่ได้)` while its neighbours stay readable. Anonymous access is **not** retested here — `tests/admin-authz-matrix.test.ts` already owns `GET /inventory` 401/403 for every credential shape (2026-11-17 review).
- **อยู่ไฟล์ไหน:** `src/app/api/v1/admin/inventory/route.ts` (the `orphans` block), prisma mocked — no database needed.
- **รันยังไง:** `npx vitest run tests/inventory-orphans.test.ts`
- **แก้เมื่อแดง:** these are semantic assertions, not shape checks — read the failing name. If you are tempted to relax the cap assertion, check first that `available` is still derived from `count()`; that pairing is what stops a truncated list from reporting "13 available" as "200 available".
- **negative controls (executed 2026-11-17):** removing `take: 200` fails only the cap case; `available: orphanRows.length` fails the counts pair; blanking the `(อ่านไม่ได้)` fallback fails only the unreadable-row case. Restoring the file byte-for-byte returns 7 passed.

## Colour utilities resolve — `tests/colour-utilities-resolve.test.ts` (2026-11-21)

A Tailwind class that names a token which does not exist is silently dropped: the element renders with **no colour at all**, and nothing fails — not the build, not `tsc`, not eslint. That is how the shop shipped three invisible modal scrims (`bg-overlay`), seven unstyled inventory inputs (`bg-surface-raised`), error fills that never painted (`bg-error0/15`) and 38 success labels that never turned green (`text-jade-600` — `jade` has no 600 step). The audit that found them was one-off; this gate makes it permanent.

- **enforce อะไร:** every colour-ish utility found under `src/` (`bg-` / `text-` / `border-` / `ring` / `fill` / `stroke` / `shadow` / `from` / `via` / `to` …) must be resolvable, proving it two ways — (1) it emits a selector when compiled through the project's own `tailwind.config.ts`, or (2) an identically named class is authored as a selector in a `.css` under `src/` (`.text-thai`). Compilation is one PostCSS pass over only the extracted candidates, so the whole gate runs in ~0.5 s. Not covered by design: arbitrary values (`bg-[#fff]`, the extractor stops at `[`) and dynamic names (`bg-${x}` — `src/` has none).
- **อยู่ไฟล์ไหน:** `tests/colour-utilities-resolve.test.ts`; the truth it reads is `tailwind.config.ts` (colour steps, `surface`/`fg`/`line` semantics) plus whatever the stylesheets author.
- **รันยังไง:** `npx vitest run tests/colour-utilities-resolve.test.ts`
- **แก้เมื่อแดง:** the assertion names `file:line` and the class. Pick a token that exists — check the step (jade = 900/700/500/400/200, topaz = 900/400/200, crimson = 900/700/500/400/200) or use a semantic one (`bg-surface-overlay`, `bg-surface-elevated`, `text-fg-success`, `text-fg-error`). Never "fix" it by deleting the class: the colour it was asking for is the point.
- **no baseline (emptied 2026-11-21):** the ten originally dead classes (eleven occurrences) are fixed at the source, not excused, and the `KNOWN_DEAD` list is gone. Eight were opacity modifiers on a token declared as a bare `var(--x)` — `bg-surface/80`, `bg-surface/95` (×1), `bg-surface-base/95` (×2), `hover:bg-surface/30` (×2), `border-line-subtle/30`, `border-line-brand/30`, `text-fg-error/70` — which Tailwind cannot turn into `<alpha-value>` without channels: `tokens.css` now publishes `--bg-base-rgb`, `--bg-surface-rgb`, `--border-subtle-rgb`, `--border-brand-rgb`, `--fg-error-rgb` per theme and `tailwind.config.ts` composes each token as `rgb(var(--x-rgb, <light>) / <alpha-value>)`, so plain `bg-surface` and `bg-surface/80` both compile. `bg-error/10` became `bg-coral-500/10` (the tint was meant to be coral, not a solid token). Shadow steps: `shadow-inset-sm` was a real token (`--shadow-inset-sm`, light + dark) that was never wired — it is now a `boxShadow` entry pointing at the var; `shadow-clay-md` (5 call sites) had no scale step between `clay-sm` and `clay-lg`, so it maps to `shadow-clay`. Any new occurrence of these fails CU1 with its `file:line`.
- **negative controls (executed 2026-11-21):** CU2 compiles `bg-jade-600`, `bg-overlay`, `bg-surface-raised` alongside a live class and asserts they emit nothing while the live one does — if the compiler ever returns an empty sheet, CU2 goes red instead of CU1 passing vacuously. Injection test: adding `bg-jade-600` to any `src/` file fails CU1 with `file:line  bg-jade-600`; removing it returns 2 passed.

## Slip provider code coverage — `tests/slip-provider-code-coverage.test.ts` (2026-11-21)

`POST /api/v1/payments/slip-verify` turns a provider verdict into an HTTP status and one Thai sentence through two `Record<string, …>` maps, and nothing tied those maps to what the mappers can return. Both directions had already broken silently: `master` carried `SLIP_DELAYED` in BOTH maps for weeks while neither mapper could produce it (Slip2Go’s `200404` answered `INVALID_SLIP`), and a mapper could invent a code that fell through `statusByCode[code] ?? 502` with the generic sentence.

- **enforce อะไร:** SC1 every code in `statusByCode` is producible by at least one mapper (a `code: '…'` return inside `mapSlip2GoError` / `mapSlipOkError`); SC2 every producible code has BOTH a status and a message; SC3 the two maps are keyed identically, all statuses are 4xx/5xx, no message is empty; SC4 runs the same scanner on a synthetic route + mapper that reproduce the historical bug; SC5 every verdict an admin can see has a short Thai label in `src/lib/slipCheckReason.ts` (and no orphan label — a label nothing can stamp is dead text).
- **อยู่ไฟล์ไหน:** `tests/slip-provider-code-coverage.test.ts` — reads `src/app/api/v1/payments/slip-verify/route.ts`, `src/lib/payment/slip2go.ts` and `src/lib/payment/slipok.ts` as text, because the maps are function-local and imports cannot see them. A code named only in a result-type union does not count as producible.
- **รันยังไง:** `npx vitest run tests/slip-provider-code-coverage.test.ts` (static, no mocks, no network).
- **แก้เมื่อแดง:** SC1 = an unreachable branch — teach the mapper to return that code or delete the map entry; SC2 = a new provider verdict with no status/message — add both; SC3 failing on the `slip2go`/`slipok` list means a third provider module appeared and must be added to `PROVIDERS`.
- **negative controls (executed 2026-11-21):** SC4 reproduces `5a70a0e` — `SLIP_DELAYED` mapped but unproducible, plus an unknown provider code — and asserts the scanner reports both; SC1/SC2 fail if fewer than six codes are parsed, so a moved function cannot pass vacuously.

## Manual-transfer blank-account warning — `tests/manual-transfer-account-warning.test.tsx` (2026-11-21)

`POST /api/v1/payments/slip-verify` now fails closed when the store receiving account is blank: with nothing to compare the slip’s receiver against, every slip is parked for manual review instead of auto-confirming. Correct behaviour, wrong surprise — an admin with an empty account number would only find out when customers start queuing.

- **enforce อะไร:** the โอนเงินแมนนวล panel in `/management/settings` shows a warning while `storeReceiverDigits(accountNumber)` yields no digits — the SAME resolver the route uses, so blank, spaces and dashes all count as unset. The warning names the consequence (ทุกสลิปจะถูกปฏิเสธและรอแอดมิน) and disappears the moment real digits are typed.
- **อยู่ไฟล์ไหน:** `tests/manual-transfer-account-warning.test.tsx` (jsdom) renders the real `ManualTransferSettings` component with a mocked `adminFetch`; nothing is re-implemented in the test.
- **รันยังไง:** `npx vitest run tests/manual-transfer-account-warning.test.tsx` — 4 cases: blank warns and states the consequence, symbol-only still warns, stored digits show nothing, typing digits clears it.
- **แก้เมื่อแดง:** fix the panel, not the test — the assertion is the operator contract that a blank receiving account is never silent.

## Hero-slide focal point — `tests/hero-slides-focus.test.ts` (fix 2026-11-23)

`ตั้งค่า → แบนเนอร์หน้าแรก → เพิ่มสไลด์` ส่ง body `{ imageUrl, alt, sortOrder }` โดยไม่มีคีย์ `imageFocus` เลย แต่ `parseFocus()` ตีความ "ไม่มีคีย์" เป็นค่าผิดรูปแบบแล้วตอบ `400 INVALID_IMAGE_FOCUS` ก่อนถึง `prisma.heroSlide.create` — รูปขึ้น storage แต่ไม่มีแถว slide จึงไม่มีแบนเนอร์ และ carousel (`page.tsx` เรนเดอร์เมื่อ `heroSlides.length > 0`) ไม่แสดงอะไรเลยตั้งแต่ `01d8da1` (2026-10-06)

- **HSF-1:** POST ที่ไม่มีคีย์ `imageFocus` → **201** และแถวถูกสร้างด้วย `imageFocus: null` (null = กึ่งกลางภาพ)
- **HSF-2:** POST ด้วย `imageFocus: "abc"` → ยัง **400** `INVALID_IMAGE_FOCUS` และไม่มีการเขียน DB
## Slip re-check after a delayed verdict — `tests/slip-recheck.test.ts` (2026-11-23)

A Bangkok Bank / GSB transfer is published to the provider 2–3 minutes after it happens, so `SLIP_DELAYED` is the normal FIRST answer for a genuine slip. Until now nothing on the server retried it: the only second chance was the customer uploading again, so a closed tab left a paid order unpaid until an admin noticed.

- **enforce อะไร:** `scheduleSlipRecheck(attemptId)` runs 2.5 minutes after the verdict inside the server process (unref'd — it never keeps the process alive), and `POST /api/v1/internal/orders/slip-recheck` sweeps anything the timer lost to a restart or deploy. Since 2026-11-24 a still-delayed check **re-arms that timer** while the budget lasts (≈2.5/5/7.5 นาที) and only after the spent credit is stamped on the row: the sweep asks for a 10-minute tick but GitHub lands it hours apart (measured in `prod-health-monitor.yml`), so the 20-minute window has closed by then and without the re-arm the documented 3 tries were really one — a slip the bank published at minute 4 got no automated re-check at all. Both call `recheckDelayedAttempt`, which re-reads the STORED slip file (not a customer upload), re-runs `verifySlipImage` (same provider preference + receiver rule as the live route), and on success settles through `confirmVerifiedSlip` — the same transaction, not a second copy of the money path.
- **อยู่ไฟล์ไหน:** `src/lib/slipRecheck.ts` (timer + sweep), `src/lib/payment/slipVerifyFlow.ts` and `src/lib/payment/slipConfirmation.ts` (the two halves extracted from `slip-verify/route.ts` so both callers share them), `src/app/api/v1/internal/orders/slip-recheck/route.ts` (cron auth like the sibling sweeps, wired into the 10-minute tick in `prod-health-monitor.yml`).
- **ต้นทุนและเพดาน:** every attempt is a paid provider call. Re-checks run sequentially, at most 3 per slip, only while the order is payable, and only with the stored evidence still on disk. `updatedAt` doubles as the backoff clock (the sweep only takes rows older than 2.5 minutes) and a CAS on it stops the timer and the sweep from both paying for the same check. When the budget is spent the attempt becomes `failed` — that is what removes it from the sweep, and the delay verdict stays readable in จัดการคำสั่งซื้อ. So does a payment **another writer already owns** (`duplicate_slip`, `already_claimed`): those two used to return without writing anything, leaving the row `SLIP_DELAYED`/`pending` and therefore sweepable forever, with `rechecks` frozen so the 3-call cap could never end it — every later tick bought the same check again. A terminal verdict now also keeps the receiver the bank named (`slipReceiverAccount`) and its raw `providerCode`, the same evidence the live route stores, so a delayed slip that later says `RECEIVER_MISMATCH` reaches จัดการคำสั่งซื้อ with the account an admin needs before confirming by hand. A close that is NOT a confirmation (budget spent, a terminal verdict such as `AMOUNT_MISMATCH`, the stored file gone, the provider unreachable on the last try, or `reconciliation_failed` at the cap) also fires `notifyPaymentPending`: the attempt just left the sweep, so the admin is the only remaining owner of that paid slip. A `reconciliation_failed` is not a verdict, so the attempt stays queued for another try, but it still spends the retry (`gatewayResponse.rechecks` is stamped with `error: 'RECONCILIATION_FAILED'`) — otherwise the sweep re-paid the provider every 2.5 minutes until the 20-minute window aged the row out. A resubmitted slip carries `gatewayResponse.rechecks` forward instead of stamping a fresh `gatewayResponse`, so it cannot reset the paid-call budget.
- **รันยังไง:** `npx vitest run tests/slip-recheck.test.ts` — the happy path (the tail mask `xxx-x-x3578-x` every observed payload carries confirms), a repeat delay, budget exhaustion, a real verdict replacing the delay (with its receiver + raw code kept), the re-armed retry firing twice and confirming, no re-arm after a failed stamp, order no longer payable, a missing slip file, a lost claim either way (the CAS skip and a payment another writer already owns), the sweep's query shape, and the endpoint's 503/401/200.
- **แก้เมื่อแดง:** fix `slipRecheck`/the libs, not the assertions. A red happy path means a delayed slip can no longer auto-confirm, which is the whole point of the feature.

## Receiver proof — a mask that fits is not proof of identity (2026-11-24) — `tests/receiver-policy.test.ts`, `tests/slip-flow.test.ts`

- **ช่องที่ปิดแล้ว (เดิมบันทึกไว้ว่าเป็น product policy):** หน้ากากบอกได้แค่ว่า «ตัวเลขที่มองเห็นเข้ากับบัญชีร้าน» ไม่ได้บอกว่าเป็นบัญชีร้านจริง — `xxx-x-x3578-x` เข้ากับทุกบัญชี 10 หลักที่มี 3578 ในตำแหน่ง 6–9 ดังนั้นสลิปจากธนาคารอื่นที่บังเอิญหน้ากากตรงกันเคยยืนยันออเดอร์และปล่อยโค้ดได้ทั้งที่เงินไม่ได้เข้าบัญชีร้าน และฝั่งธนาคาร (`checkReceiver`) ก็พิสูจน์แล้วว่าไม่ทำงาน
- **กฎใหม่:** `receiverIsProven()` ใน `src/lib/payment/receiverPolicy.ts` — ยืนยันอัตโนมัติได้เฉพาะเมื่อ (ก) provider พิมพ์เลขบัญชี**เต็ม** (ไม่มี mask) และตรงกับบัญชีร้าน หรือ (ข) ชื่อผู้ถือบัญชีที่ธนาคารส่งมาตรงกับ `manual-transfer.accountName` หลัง normalize (ตัดคำนำหน้า นาย/นาง/นางสาว/Mr…, ช่องว่าง, ตัวพิมพ์, zero-width) · นอกนั้น = `RECEIVER_UNPROVEN` (502) เก็บหลักฐาน + ping แอดมิน + ออเดอร์ยัง payable ไม่มีการเคลม/ส่งโค้ด
- **ทำไมไม่ใช่การเดา:** provider ไม่เคยคืนเลขเต็ม และ `checkReceiver` ฝั่งธนาคารไม่ทำงาน (ยืนยันสด 2 ครั้ง) ชื่อผู้ถือบัญชีคือหลักฐานเดียวที่เหลือและ adapter ทั้งสองคืนอยู่แล้วแต่ flow เดิมทิ้งไป · ร้านที่ยังไม่กรอกชื่อบัญชี = ยืนยันอัตโนมัติไม่ได้จนกว่าจะกรอก (fail closed โดยตั้งใจ)
- **พิสูจน์สองทาง:** `tests/slip-flow.test.ts` — สลิปหน้ากากตรงแต่ชื่อเป็นคนอื่น → 502 `RECEIVER_UNPROVEN`, ไม่เรียก claim/fulfil, แถว attempt เก็บ code + บัญชีที่ธนาคารระบุ + ping แอดมิน; สลิปที่ชื่อตรง → 200 `confirmed` ตามเดิม (happy path ไม่เปลี่ยน) · `tests/receiver-policy.test.ts` ล็อกกฎบริสุทธิ์ (เต็มบัญชี, ชื่อ, ตำแหน่งหน้ากากทั้งสองแบบ, title/ช่องว่าง, ชื่อว่าง, บัญชีว่าง)
- **ของเก่ายังจริง:** `checkReceiverMatch` ยังเป็นด่านแรก (ตัวเลขไม่เข้ากับบัญชีร้าน = `RECEIVER_MISMATCH`) การพิสูจน์ชื่อจึงเป็นด่านที่สอง ไม่ใช่แทนที่

## Artifact identity — the pack owns it, the log records it after the deploy (2026-11-24) — `tests/release-identity.test.ts`

- **กฎ:** BUILD_ID ไม่มีอยู่ก่อน build ดังนั้นแถว release ที่ยัง *prepared* ต้องไม่ระบุ BUILD_ID/commit — ระบุเมื่อ deploy จริงเท่านั้น (จาก `/api/v1/version`) · `scripts/patch-notes.mjs` ข้ามแถวที่ไม่มีทั้งสองค่าโดยตั้งใจ
- **ทำไม:** การเขียน BUILD_ID ลง `src/data/patch-notes*.json` หลัง build ทำให้ไฟล์ที่ ship ใหม่กว่า `.next` ⇒ artifact ไม่ใช่ bytes-of-HEAD และคำสั่ง re-pin ชี้ commit ที่ไม่ได้ build จากมัน
- **invariant ที่ pack บังคับ:** `.next/GIT_SHA = git rev-parse HEAD` แบบไม่มี `-dirty` และไม่มีไฟล์ tracked เปลี่ยนหลัง build; `scripts/deploy-artifact.sh` พิมพ์คู่ BUILD_ID/GIT_SHA, ตรวจกับ tar, และคัดลอกลง `tmp/release-stamp.txt` (gitignored) ให้ขั้น re-pin ใช้
- **พิสูจน์:** `tests/patch-notes.test.ts` P1 (JSON ตรงกับ log), P6/P7 (ทุก build ที่ log ไว้มีข้อความไทย และไม่มี key กำพร้า) · `DRY_RUN=1 bash scripts/deploy-artifact.sh` ต้อง exit 1 เมื่อ `origin/master` ไม่มี caller ของ `internal/orders/slip-recheck` (D10)
- **gate ที่กันการถอยกลับ:** `tests/release-identity.test.ts` — R1/R1b แถวที่ไม่มี commit หรือไม่มี BUILD_ID ถูกข้ามทุกแบบ และ parser ไม่แต่งแถวขึ้นเอง (นับเทียบกับตารางจริง), R2 แทรกแถว prepared ลง log จริงแล้ว JSON ที่ generate ยังเท่ากับที่ commit ไว้ (เตรียม release ไม่ต้องแก้ `src/data` เลย), R3 แถวที่ยังบอกว่า prepared จะพก commit/BUILD_ID ไม่ได้ — คนที่เขียน id ก่อน build จะแดงที่นี่, R4 รัน `scripts/deploy-artifact.sh` จริง (`SKIP_BUILD=1 DRY_RUN=1`) ใน git fixture: `tmp/release-stamp.txt` ต้องเท่ากับ `.next` ไม่ใช่ id ที่เขียนไว้ในเอกสาร, tree ต้องสะอาดหลังเขียน · mutation ที่ใช้ยืนยัน: ใส่ `PreBuild_123456` ในแถว prepared → R3 แดงพร้อมชื่อแถว
## Terminal payment records — a settled attempt is never rewritten (2026-11-24) — `tests/omise-webhook-wiring.test.ts`, `tests/slip-recheck.test.ts`

- **กฎ:** `PaymentAttempt.status = succeeded` เป็น terminal — ผู้เขียนที่มาถึงทีหลังต้องไม่เขียนทับด้วย `update` เปล่า ๆ: ต้องมี `status` อยู่ใน `where` ของ `updateMany` และปล่อยให้ 0 rows แปลว่า "มีคนอื่นปิดแถวนี้แล้ว"
- **ทำไม (พิสูจน์ได้สองทาง):** (ก) Opn ส่ง `charge.failed` ของ charge ที่สำเร็จไปแล้ว (ส่งซ้ำหรือมาช้า) แล้วแถวที่ปิดการชำระแล้วกลายเป็น `failed` ทั้งที่ยังถือ `slipVerifiedRef` — `/api/v1/payments/[id]/status` ที่ checkout poll และหน้าออเดอร์แอดมินจึงรายงานว่ายอดไม่สำเร็จบนออเดอร์ที่ completed (ข) re-check ที่ได้ credit คืนมาระหว่างที่ลูกค้ากดตรวจซ้ำจนสำเร็จ ไปตั้ง `status: failed` ทับ `succeeded` ตอนปิดแถว
- **พิสูจน์:** `tests/omise-webhook-wiring.test.ts` — event `failed` บน attempt `succeeded` → ไม่มี write และไม่ claim · `tests/slip-recheck.test.ts` — settlement ที่ลงไปแล้วกลางทาง → close ต้องเป็น `updateMany` ที่มี `status: pending` และต้องไม่มี write ใดที่ทำให้แถวเป็น `failed`
- **ยอดไม่ตรงจากเว็บฮุก:** charge ที่ gateway บอกว่าสำเร็จแต่ยอดไม่เท่ากับออเดอร์ เดิมทิ้งร่องรอยไว้แค่ `console.error` + attempt `failed` ⇒ ออเดอร์หมดอายุ เงินค้างในบัญชี และไม่มีใครถูกบอก · ตอนนี้เขียน `payment_reconciliation_required` (trigger `webhook_amount_mismatch`) พร้อม charge id ให้ refund และ ping ops channel เหมือน path อื่นที่ยืนยันเงินได้แต่บันทึกไม่ได้
- **ตรวจแล้วถูก ไม่ได้แก้:** ยอดจาก Opn เป็น satang ทั้ง `parseWebhookEvent` และ `retrieveCharge` · `slipVerifiedRef` เป็น `@unique` ทั้งตาราง สลิปเดียวจึงยืนยันสองออเดอร์ไม่ได้ · `claimOrderForConfirmation` เป็น CAS บน `status` + `items: some {}` · ยอดสลิปผ่าน `parseSlipAmount` แบบ strict และเทียบแบบ positive/total (NaN ไม่ผ่าน) · admin detail เลือกแสดง `slipVerifiedRef` ก่อน `failureReason` ที่ค้างอยู่จริงหลังยืนยันสำเร็จ


## CSP smoke gate นับเฉพาะ inline script ที่รันได้ (24 พ.ย. 2569) — `tests/csp-inline-scripts.test.ts`

- **สิ่งที่เจอ:** CI run 45354668003 แดงที่ `/legal/privacy-policy` (“every inline script must carry the per-request nonce”) ทั้งที่หน้าโหลดและ hydrate ปกติ — release นี้ใส่ `Breadcrumb` ลงหน้า legal และ breadcrumb พ่น `<script type="application/ld+json">` ซึ่ง middleware ตั้งใจไม่ใส่ nonce (data block ไม่ถูก execute) วัดจาก prod build จริง: 15 inline tag, nonce ครบ 14, ที่เหลือคือ ld+json ตัวเดียว
- **ตัวแยก:** `e2e/inline-script-csp.ts` — executable = ไม่มี type / module / text/javascript / application/javascript; data block = ld+json, json, text/template ฯลฯ `e2e/smoke.spec.ts` ใช้ตัวนี้ จึงยังบังคับ nonce กับ bootstrap script ทุกตัว แต่ไม่นับ data block (ไม่ใช่การผ่อน gate: ตัวที่ execute ยังต้องมี nonce ครบ)
- **เทสต์:** `tests/csp-inline-scripts.test.ts` — bootstrap ไม่มี nonce ต้องถูกจับ, ld+json ไม่ถูกจับ (เคสที่ทำให้ CI แดง), module ต้องมี nonce, `<script src>` ไม่ถูกนับ
- **พิสูจน์บน prod build:** `E2E_BASE_URL=http://127.0.0.1:4210 npx playwright test smoke.spec.ts -g "prerendered routes" --project=android-chrome` → 3 passed (รวม hydrate test ของ /account/login)
## `clearCart()` ต้อง durable ก่อน navigation — `tests/cart-clear-persistence.test.tsx`

- **สิ่งที่เจอ:** เส้นทาง QR สำเร็จ (`src/app/checkout/page.tsx` → `startPaymentPolling`) เรียก `clearCart()` แล้วตั้ง `window.location.href` ทันทีใน tick เดียวกัน แต่ `clearCart()` เดิมแก้แค่ React state และการเขียนลง `nk_cart:v2` อยู่ใน `useEffect` หลัง commit — ถ้า effect ไม่ทันก่อนเอกสารถูก unload ตะกร้ายังมีสินค้าที่จ่ายเงินแล้ว
- **ทำไมเพิ่งเห็น:** เป็น race กับภาระของ main thread ไม่ใช่ timeout — `mobile-payment-flow` ผ่าน 22/22 เมื่อรันไฟล์เดียว แต่ล้มในชุดเต็ม และ viewport ที่ล้มเปลี่ยนไปในแต่ละรอบ (iPhone 390×844 แล้ว Android 412×915) การ poll 15 วินาทีก็ยังเห็น 1 บรรทัด จึงไม่ใช่ "รอไม่นานพอ"
- **การแก้:** `clearCart()` เขียน `{ items: [] }` ลง storage แบบ synchronous (ผ่าน `writeStoredCart` + ตั้ง `lastWrittenJsonRef` ก่อน) แล้วจึง `setCart` — ไม่ต้องรอ effect และ effect จะไม่เขียนค่าเก่ากลับมา · ไม่มีการผ่อน assertion, ไม่ขยาย timeout, ไม่ skip
- **พิสูจน์:** `tests/cart-clear-persistence.test.tsx` เรียก `clearCart()` **นอก** `act()` แล้วอ่าน storage ทันที — ก่อนแก้ได้ 1 บรรทัด (แดง), หลังแก้ได้ 0 (เขียว) · e2e `mobile-payment-flow` assertion เดิมยังอยู่และยังเข้มเท่าเดิม

## Slip confirmation — "unique violation" ไม่ได้แปลว่า "สลิปถูกใช้แล้ว" (2026-11-26) — `tests/slip-confirm-duplicate-classification.test.ts`, `tests/slip2go-receiver.test.ts`

- **สิ่งที่เจอ (ปิด suspicion S-2 ของ audit 2026-11-25):** `confirmVerifiedSlip` เดิมตัดสิน `duplicate_slip` จากข้อความ `Unique constraint` เฉย ๆ แต่ transaction เดียวกันยังเขียนผ่าน `claimOrderForConfirmation` (coupon usage / `CouponRedemption.orderId`, outbox idempotency) และ `fulfilOrder` (StockMove, การจองโค้ด) — ถ้า unique ตัวใดตัวหนึ่งหลุดออกมา ลูกค้าที่เงินเข้าจริงจะได้ข้อความ "สลิปนี้ถูกใช้ยืนยันคำสั่งซื้ออื่นไปแล้ว" และไม่มี reconciliation row ให้ใครตามเงินก้อนนั้น
- **หลักฐานบน engine จริง:** probe บน MariaDB 10.11 (`nk_e2e`, สร้างแถว scratch แล้วลบ) ให้ `{"code":"P2002","target":"PaymentAttempt_slipVerifiedRef_key"}` ⇒ สลิปซ้ำจริงยังต้องตอบ `duplicate_slip`; ตัวแยกจึงอ่าน `meta.target` ก่อน แล้วจึงอ่านชื่อ index จากข้อความทั้งสามแบบ (`on the constraint:` MySQL, `on the fields:` PostgreSQL, `for key '…'` ของ MySQL ดิบ)
- **การแก้ (F-1, 2026-11-26):** `classifyUniqueViolation()` ใน `src/lib/payment/slipConfirmation.ts` แยกเป็นสามผล — `duplicate_slip` **เฉพาะ** เมื่อชื่อ index คือ `slipVerifiedRef`; ชื่ออื่นที่รู้จักตกไปเส้นทาง park `DELIVERY_PENDING` (บันทึกการชำระเงินครบ); **ชื่อไม่ได้เลย** ต้องไม่เป็นคำตอบใด ๆ เกี่ยวกับสลิป — park เป็น `UNATTRIBUTED_UNIQUE` โดยเก็บ `succeeded` + `slipVerifiedRef` ไว้ และเปิด reconciliation `slip_confirm_unresolved_unique` เสมอ (เดิมกิ่งนี้ตอบ `duplicate_slip` แล้วไม่มีแถวให้ตามเงิน) ข้อความถึงลูกค้าจึงพูดว่า "ยืนยันอัตโนมัติไม่ได้" ไม่ใช่ "สลิปนี้จ่ายออเดอร์อื่น" และจะบอกว่าแอดมินรับเรื่องแล้วก็ต่อเมื่อแถว reconciliation เขียนสำเร็จจริง; recheck ของสลิปที่ล่าช้าใช้ `notifyPaymentPending` ไม่ใช่ `notifyPaymentConfirmed` ในกิ่งนี้
- **รีเกรสชันที่ล็อกไว้:** `tests/slip-confirm-duplicate-classification.test.ts` — เคส `P2002` + `Unique constraint failed` ที่ไม่มี `meta.target` ต้องได้ `parked`/`UNATTRIBUTED_UNIQUE` + reconciliation 1 แถว (ไม่ใช่ `duplicate_slip`) และเคสที่ parking write ชน unique ซ้ำต้องได้ `reconciliation_failed` พร้อม `paymentRef` เดิม
- **Slip2Go success ที่ไม่มี payload:** `200000`/`200200` ที่ไม่มี `data` หรือมาแบบ non-200 เดิมไหลเข้า `mapSlip2GoError` แล้วตกที่กิ่ง `200*` เป็น `INVALID_SLIP` — ขัดกับกฎของโมดูลเองว่ามีแต่ slip-condition code เท่านั้นที่กล่าวหาสลิปได้ ตอนนี้ตอบ `UPSTREAM_ERROR` พร้อม `providerCode` (fallback/retry ได้ ไม่กล่าวหาลูกค้า)
- **พิสูจน์:** ก่อนแก้ เคสใหม่ 4 เคสแดง (2 ใน SCD, 2 ใน `slip2go-receiver`) หลังแก้ 22 passed; ชุดเต็ม `npx vitest run` เขียวทั้งชุด, `tsc --noEmit` และ eslint บนไฟล์ที่แก้ผ่าน · `npm run test:db` ไม่ได้รันในรอบนี้ (ต้องใช้ MariaDB ของ CI)

## ภาพประกอบแบรนด์ (raster) — ทะเบียนเดียว + ถอยไป SVG ได้ (2026-11-26) — `tests/brand-assets.test.ts`, `tests/mascot-art-fallback.test.tsx`

- **กฎ:** ภาพ raster ที่อนุมัติแล้วถูกใช้ผ่าน `src/components/brand/MascotArt.tsx` เท่านั้น และไฟล์ทุกไฟล์มาจากทะเบียน `src/lib/brandAssets.ts` — derivative ใต้ `public/brand/` ชื่อไฟล์มี SHA-256 (12 ตัว) ของไบต์ตัวเอง ไม่มี PNG/master อยู่ใน public, ทุกเอ็นทรีมี AVIF + WebP ความกว้างชุดเดียวกัน และ aspect ตรงกับ crop ที่วัดจาก alpha bounding box + margin 5%
- **ทำไมต้องมี gate:** ภาพเป็น decoration ที่อยู่ข้างหัวข้อ — ถ้าไฟล์หาย/เสีย ต้องเหลือ SVG เดิมในกล่องเดิม (ไม่ใช่รูปแตกหรือช่องว่างที่ดัน layout) และ mascot ที่แอดมินอัปโหลด (`appearance.mascotUrl`) ต้องชนะภาพ raster เสมอ; ทั้งสองกรณีคือเทสต์ใน `mascot-art-fallback`
- **ทะเบียนเทสต์อะไร:** ไฟล์มีจริง · ไบต์ตรงกับที่บันทึก · decode ได้เป็นฟอร์แมตที่อ้าง · ชื่อไฟล์ตรงกับ hash ของไบต์ · ความกว้าง AVIF=WebP · ไม่มีการขยายเกิน crop · `srcset`/fallback ชี้เฉพาะ `/brand/…` · ไม่มี `.png` ใน `public/brand`
- **แก้เมื่อแดง:** สร้าง derivative ใหม่ (สคริปต์ใน `assets/manifest.md`) แล้วอัปเดตทะเบียน — ห้ามแก้ชื่อไฟล์มือหรือวาง master ลง `public/`

## ฐานข้อมูลทดสอบ — identity ไม่ใช่ substring (2026-11-26) — `tests/test-db-guard.test.ts`, `e2e/test-db-url.ts`

- **ทำไมต้องแก้:** guard เดิมกันได้แค่ "ชื่อฐานข้อมูลมี e2e" ซึ่ง `nongkati_e2e_backup`, `shop-old-e2e` หรือ dump ที่กู้คืนมาก็ผ่านทั้งหมด ทั้งที่ข้างในคือข้อมูลจริง และ guard ยังยอม fallback ไป `DATABASE_URL` (ชี้ร้านจริง) เมื่อไม่มี `E2E_DATABASE_URL`
- **กฎใหม่ (สี่ข้อ แยกกัน):** ① ต้องมี `E2E_DATABASE_URL` — ไม่ fallback ไป `DATABASE_URL` ② ชื่อต้องเป็น `nk_e2e` หรือ `nk_e2e_<slug>` ทั้งคำ และ slug ที่หมายถึงสำเนาข้อมูลจริง (`prd`, `prod`, `live`, `backup`, `dump`, `old`, `staging`, …) ถูกปฏิเสธ ③ host ต้องเป็น loopback หรือชื่อ service ของ container ทดสอบ (`mysql`, `db`, `mariadb`) ④ ปฏิเสธทันทีถ้า `NODE_ENV=production`
- **บั๊กที่เจอระหว่างตรวจ (สำคัญกว่าตัว guard):** `playwright.config.ts` โหลด `.env.local` เข้า process ของ test runner ทำให้ spec ที่เรียก `new PrismaClient()` (`mobile-payment-flow`, `purchase-flow`, `management`) อ่าน `DATABASE_URL` ของ `.env.local` (`nk_itest_giftcode`) คนละฐานกับที่ global-setup เตรียมไว้ (`nk_e2e`) — `realCompletedOrder()` จึงหยิบ UUID จากฐานอื่น แล้วหน้า confirmation ก็ 404 ซึ่งอ่านเป็น "ตะกร้าไม่ถูกล้างหลังจ่ายเงิน" ทั้งที่ไม่เกี่ยวกับ payment เลย ตอนนี้ config pin `DATABASE_URL`/`DATABASE_DIRECT_URL` เป็น `isolatedDatabaseUrl()` ให้ process ของ test runner ตั้งแต่ต้น
- **แก้เมื่อแดง:** ถ้าเทสต์ guard แดง ให้แก้ guard ไม่ใช่ผ่อนเทสต์ — รายชื่อ host ที่อนุญาตคือค่าคงที่ตัวเดียว (`APPROVED_TEST_HOSTS`) และการเพิ่ม host คือการตัดสินใจ ไม่ใช่การแก้บั๊ก

## ความยินยอมคุกกี้กับแถบล่าง — skip ที่ซ่อนบั๊กจริง (2026-11-26) — `e2e/touch-targets.spec.ts`

- **อาการ:** เทสต์ "cookie consent actions are ≥44px" ถูก skip ในทุกโปรเจกต์มือถือมาตลอด โดยไม่มีการบันทึกว่าเป็นช่องว่างของ coverage
- **สาเหตุที่แท้จริงสองชั้น:** ① locator เป็น `div.fixed` แต่แบนเนอร์ถูกเปลี่ยนให้ไหลในเนื้อหาบนมือถือ (มีแค่ `md:fixed`) จึงหาไม่เจอ ② ต่อให้ locator ถูก `isVisible()` ที่เรียกทันทีหลัง `domcontentloaded` ก็แข่งกับ effect ที่โชว์แบนเนอร์หลัง hydration — เจอ `false` แล้ว skip ทันที
- **บั๊กที่โผล่เมื่อรันจริง:** แบนเนอร์กับ taskbar อยู่บนจอพร้อมกัน = ~18% ของ viewport แรก ซึ่งคือสิ่งที่ audit round 2 #5 ห้ามไว้ และเทสต์บรรทัดถัดไป (`nav.fixed.bottom-0` ต้อง hidden) ก็แดงจริง
- **การแก้:** แบนเนอร์ตั้ง `data-consent-open` ที่ `<html>` และ `globals.css` ซ่อน `nav[data-mobile-taskbar]` ตามแอตทริบิวต์นั้น (ไม่ต้องส่ง state ผ่าน layout) · เทสต์ยึดปุ่ม consent แทนคลาส และ `waitFor({state:'visible'})` แบบมีขอบเขตแทนการเดา
- **ผล:** ผ่านทั้ง android-chrome และ iphone-safari และ **จำนวน skip ลดจาก 12 → 10** (ที่เหลือคือ 4 เทสต์คีย์บอร์ด × 2 โปรเจกต์ และ skip ของ iOS image picker ที่ตั้งใจไว้)

## เทสต์ที่ถูกข้าม — ทะเบียนเดียว (2026-11-26) — `e2e/*.spec.ts`

รอบ isolated ล่าสุด (ฐาน `nk_e2e`, รีเซ็ตใหม่, production build) ได้ **253 passed · 0 failed · 10 skipped**.
สิบรายการที่ข้ามคือทั้งสิบนี้ ไม่มีอย่างอื่น และไม่มีข้อใดถูกปิดด้วยการผ่อน assertion:

| โปรเจกต์ | เทสต์ | เหตุผลที่บันทึกไว้ | coverage ที่ยังมีจริง |
|---|---|---|---|
| android-chrome, iphone-safari | `ios-safari` › image upload uses an iOS-friendly `image/*` picker | `no file input rendered on /checkout without an order` — ช่องอัปโหลดเกิดหลังสร้างออเดอร์เท่านั้น | เส้นทางอัปโหลดจริงอยู่ใน `mobile-payment-flow` (แนบไฟล์แล้วตรวจสลิป) |
| android-chrome, iphone-safari | `responsive-a11y` › skip link is first, visible on focus, jumps to `<main>` | `no Tab-key navigation on mobile browsers` | รันและผ่านบนโปรเจกต์ chromium (คีย์บอร์ดจริง) |
| android-chrome, iphone-safari | `responsive-a11y` › focus ring is visible on keyboard stops | เหมือนกัน | chromium |
| android-chrome, iphone-safari | `responsive-a11y` › add to cart via Enter, cart drawer focus-trapped, Escape closes | เหมือนกัน | chromium |
| android-chrome, iphone-safari | `responsive-a11y` › search submits on Enter | เหมือนกัน | chromium |

**กฎ:** การข้ามต้องมีเหตุผลที่เขียนไว้ที่ `test.skip(...)` เสมอ และต้องมีที่มาของ coverage — ถ้าเพิ่มการข้ามใหม่
ให้เพิ่มแถวในตารางนี้ในคอมมิตเดียวกัน มิฉะนั้นจำนวน skip จะกลายเป็นตัวเลขที่ไม่มีใครอธิบายได้ (ซึ่งคือสาเหตุที่
เทสต์ cookie consent ถูกข้ามเงียบ ๆ มาหลายเดือนก่อนจะพบว่ามันซ่อนบั๊ก taskbar ไว้)

---

## Admin shell geometry — `tests/admin-shell-geometry.test.ts` (2026-11-27)

- **enforce อะไร:** ตัวเลขเรขาคณิตของ admin shell มีเจ้าของเดียวคือบล็อก `[data-admin]` ใน `src/styles/tokens.css` — rail 232 / collapsed 64 / drawer 256 / bar และ brand header 60 / gutter เดสก์ท็อป 24 / gutter มือถือ 16. สแกน `AdminShell`, `AdminSidebar`, `AdminTopBar` แล้วห้ามมี `w-64`, `w-16`, `h-14` หลงเหลือ เพราะค่าพวกนี้เคยอยู่เป็น literal ในสามไฟล์ และมี token ตายสองชุด (`--sidebar-width`, `--nav-height`) ที่เสนอคำตอบที่สองโดยไม่มีใครใช้. ตรวจเพิ่มว่า scope เดียวกัน pin `--accent-ramp-*` และ `--duration-interactive` / `--animate-page-duration` ไว้จริง เพื่อไม่ให้ Appearance ของหน้าร้านเปลี่ยนสีหรือความเร็วแอนิเมชันของหลังบ้าน.
- **อยู่ไฟล์ไหน:** `tests/admin-shell-geometry.test.ts`; ความจริงที่มันอ่านคือ `src/styles/tokens.css` และตัว components สามไฟล์นั้น.
- **รันยังไง:** `npx vitest run tests/admin-shell-geometry.test.ts`
- **แก้อย่างไรเมื่อแดง:** ถ้าแดงเพราะ literal โผล่กลับมา ให้เปลี่ยนเป็น `var(--admin-*)` ไม่ใช่แก้เทสต์. ถ้าแดงเพราะตัวเลขใน tokens ถูกแก้ ให้ยืนยันกับ decision record (Admin UI 2.0 §8.2) ก่อน — ตัวเลขชุดนี้เป็นมติ owner วันที่ 2026-11-27 ไม่ใช่ค่าที่ปรับได้ตามรสนิยม.
- **negative control:** ใส่ `w-64` กลับเข้า `AdminSidebar` แล้วรันไฟล์เดียว → ต้องแดงที่ "carries no geometry literal"; ถอดออก → เขียว.

---

## Admin mobile drawer — modal จริง ไม่ใช่แค่ชื่อ — `tests/admin-drawer-a11y.test.tsx` (2026-11-27)

- **enforce อะไร:** drawer ของหลังบ้าน (`< md`) ประกาศตัวเป็น `role="dialog"` + `aria-modal="true"` มาตั้งแต่ Batch 1 แต่ยังทำตัวเป็น modal ไม่ครบ: `Tab` เดินออกไปยังหน้า content ข้างหลังได้ และหน้าเบื้องหลังยังเลื่อนได้ใต้เมนูที่เปิดอยู่. เทสต์นี้ล็อกพฤติกรรมสี่อย่างที่ shell ต้องให้ผู้ใช้ — focus เข้า drawer, `Tab`/`Shift+Tab` วนอยู่ข้างใน (รวมกรณี focus อยู่ที่ panel เอง), `Escape` ปิดแล้วเรียก `onCloseMobile`, focus กลับไปยังปุ่มที่เปิด, `document.body.style.overflow` เป็น `hidden` ตลอดที่เปิดและคืนค่าเดิมเมื่อปิดหรือ unmount (ห้ามค้างล็อก)
- **อยู่ไฟล์ไหน:** `tests/admin-drawer-a11y.test.tsx`; พฤติกรรมจริงอยู่ใน `DRAWER_FOCUSABLE` / `drawerFocusables` และ effect เดียวใน `src/components/layout/AdminSidebar.tsx`
- **รันยังไง:** `npx vitest run tests/admin-drawer-a11y.test.tsx`
- **แก้อย่างไรเมื่อแดง:** ถ้าแดงเพราะ selector ของ focusable ไม่ตรง ให้แก้ `DRAWER_FOCUSABLE` ไม่ใช่ผ่อน assertion; ถ้าแดงเพราะ scroll lock ค้าง ให้ตรวจ cleanup ของ effect — การล็อกต้องผูกกับ `mobileOpen` เท่านั้น ไม่ใช่กับ `shown` (ช่วงแอนิเมชันปิดต้องคืน scroll แล้ว)
- **negative control:** ลบ `body.style.overflow = 'hidden'` ออก → "locks body scrolling" แดง; ลบ `onKey` ที่ดัก `Tab` ออก → "wraps Tab" แดง.

---

## T02 list surfaces — ตารางเดียว ความหมายเดียว — `tests/admin-list-surface.test.tsx` (2026-11-27)

- **enforce อะไร:** ตารางรายการหลังบ้านทุกหน้าเคยตัดสินใจซ้ำกันเองหกเรื่อง (ความกว้างคอลัมน์, การจัดแนวหัวตาราง, ที่อยู่ของ horizontal scroll, ความต่างระหว่าง loading/empty/not-loaded/error, retry และความหนาแน่นของแถว) จนเพี้ยนกัน — orders ใช้สปินเนอร์เป็น empty state, customers ขึ้น "ไม่พบลูกค้า" ก่อนกดค้นหา และแถว action ของ products ล้นขวา 23px ที่ 320px. เทสต์นี้ล็อกว่า `DataTable` มีชื่อเข้าถึงได้ + `colgroup` ความกว้างจริง + scroll อยู่ในกรอบตัวเอง, `TableRowState` แยก loading / empty / error เป็นข้อความคนละประโยค, ปุ่ม retry มีเฉพาะ error, `CardState` แยก not-loaded จาก empty, `ListToolbar` มี `role=group` และ `ListHeader` stack ที่ 320 แทนการ clip
- **อยู่ไฟล์ไหน:** `tests/admin-list-surface.test.tsx`; primitives อยู่ที่ `src/components/admin/DataTable.tsx` และ `src/components/admin/ListToolbar.tsx`; padding ของ compact มาจากกฎ `[data-table-density='compact']` ใน `src/app/globals.css`
- **รันยังไง:** `npx vitest run tests/admin-list-surface.test.tsx`
- **แก้อย่างไรเมื่อแดง:** ถ้าแดงเพราะสถานะถูกยุบกลับเป็นข้อความเดียว ให้คืน state ใน `TableRowState`/`CardState` และแก้หน้าที่เรียก ไม่ใช่ผ่อน assertion; การเพิ่มคอลัมน์ในหน้าใดต้องส่ง `width` เข้า `columns` ไม่ใช่ปล่อยให้ browser เดา
- **negative control:** ลบ `onRetry` branch ออกจาก `TableRowState` → "offers retry only for a failed read" แดง; ลบ `flex-col` ออกจาก `ListHeader` → "stacks the page header" แดง.

---

## T05 operational workspaces — หน้าปฏิบัติการใช้ primitives เดียวกัน — `tests/admin-operational-surface.test.tsx` (2026-11-27)

- **enforce อะไร:** order detail เดิมเป็น overlay ที่ไม่มี `role`, ไม่ trap focus และ Escape ปิดไม่ได้; reconciliation มีตารางสร้างมือสามตารางที่สีและ empty state ต่างกัน; tickets วาด drawer เองและไม่มีลำดับการสนทนา. เทสต์นี้ล็อก `StatusBanner` (error เป็น `alert`, success เป็น `status`, retry เฉพาะเมื่อมี handler), `SummaryTile`, `ConversationMessage` และสัญญาของ `OrderDetailWorkspace`: เปิดเป็น dialog, Escape เรียก `onClose`, ออเดอร์รอส่งโค้ดเห็นปุ่ม "ส่งโค้ดอีกครั้ง" โดยไม่เห็นแบบฟอร์มคืนเงิน, ออเดอร์สำเร็จเห็นแบบฟอร์มคืนเงินที่ส่ง draft เดิม (amount/category/voidCodes/toCredit), และ error ของการเปิดเผยโค้ดขึ้นเป็น alert ในแผง
- **อยู่ไฟล์ไหน:** `tests/admin-operational-surface.test.tsx`; primitives อยู่ที่ `src/components/admin/OperationalSurface.tsx`; order detail อยู่ที่ `src/components/admin/OrderDetailWorkspace.tsx` (ใช้ `Drawer` จาก `src/components/feedback/Drawer.tsx`); หน้าที่ย้ายมาใช้: `src/app/management/{orders,reconciliation,tickets}/page.tsx`
- **รันยังไง:** `npx vitest run tests/admin-operational-surface.test.tsx`
- **แก้อย่างไรเมื่อแดง:** ถ้าแดงเพราะ action ถูกเพิ่ม/ย้าย ให้ยึดพฤติกรรมเดิม (ยืนยันการชำระเงิน, ส่งโค้ดอีกครั้ง, ส่งอีเมลซ้ำ, คืนเงินแบบบันทึกเท่านั้น, เปิดเผยโค้ดแบบมีสิทธิ์) และแก้ที่ component ไม่ใช่ผ่อน assertion; การเปลี่ยนข้อความปุ่มต้องอัปเดตเทสต์พร้อมเหตุผลด้านธุรกิจ
- **negative control:** เอา `role={tone === 'error' ? 'alert' : 'status'}` ออก → "announces an error as an alert" แดง; แสดงส่วนคืนเงินโดยไม่เช็ก `status === 'completed'` → "hides the refund form" แดง.

---

## T04 visual editors — พรีวิวต้องบอกว่าตัวเองคืออะไร — `tests/admin-visual-editor.test.tsx` (2026-11-27)

- **enforce อะไร:** แต่ละหน้า editor เคยวาดหัวเรื่อง ปุ่มบันทึก กล่องรูป พรีวิว และแบนเนอร์ error เอง จนพรีวิวที่ยังไม่บันทึกดูเหมือนของจริง และข้อความ error ไม่มี role. เทสต์นี้ล็อก primitive ชุดเดียว: `EditorSection`/`EditorPage`, `EditorSaveButton` (idle → saving → saved, disabled ตอน saving/ไม่พร้อม), `EditorFeedback` (error = `alert` + retry, note = `status`), `ImageField` (ส่งไฟล์ให้หน้าเป็นเจ้าของ upload; ปุ่มลบมีเฉพาะเมื่อมีรูป), `PreviewFrame`/`PreviewChip` (live/edited/preview ต้องมีข้อความต่างกัน) และ `EnableField` (switch ที่ประกาศ `aria-checked` และเคารพ disabled)
- **อยู่ไฟล์ไหน:** `tests/admin-visual-editor.test.tsx`; primitives อยู่ที่ `src/components/admin/VisualEditor.tsx`; ผู้ใช้: `src/app/management/{promo-banner,faq,trust-badges,og-share,product-frames}/page.tsx` และ `src/app/management/settings/sections/{AppearanceSettings,AnnouncementSettings,BannerSettings}.tsx`
- **รันยังไง:** `npx vitest run tests/admin-visual-editor.test.tsx`
- **แก้อย่างไรเมื่อแดง:** ถ้าแดงเพราะเพิ่มสถานะใหม่ ให้เพิ่มใน primitive และอัปเดตเทสต์พร้อมเหตุผล — ห้ามให้หน้าหนึ่งมีแบนเนอร์หรือพรีวิวคนละภาษา; การเปลี่ยนข้อความ badge ต้องแก้ทั้ง `PreviewFrame` และ `PreviewChip`
- **negative control:** เปลี่ยน `role={tone === 'error' ? 'alert' : 'status'}` ใน `StatusBanner` เป็น `role="status"` → "announces a failed save as an alert" แดง; ลบเงื่อนไข `value &&` รอบปุ่มลบใน `ImageField` → "offers replace + remove" แดง

---

## T06 reports & analytics — ตัวเลขการเงินอ่านได้แถวเดียว และ “ไม่มีข้อมูล” ไม่ใช่ศูนย์ — `tests/admin-report-surface.test.tsx` (2026-11-27)

- **enforce อะไร:** เดิมแต่ละหน้า (Dashboard, Analytics, รายงาน, ยอดซื้อรายคน, สต๊อกค้าง, Audit Log) วาดการ์ด ตัวเลข และตารางเอง ค่าเงินใช้ `font-mono` บ้าง `tabular-nums` บ้าง, กำไรที่ยังไม่มีต้นทุนถูกพิมพ์เป็น ฿0.00 ซึ่งอ่านเหมือนศูนย์ที่วัดได้, และ monthly summary ใช้ 5 คอลัมน์ตั้งแต่ 480px ทำให้ ฿1,234.56 ตัดบรรทัดที่ 768. เทสต์นี้ล็อก `MoneyValue` (null = — พร้อมคำอธิบาย, 0 = ฿0.00, tabular + nowrap), `MetricGrid` (3-up ที่ `md`, 5-up ที่ `xl`), `MetricTile`, `PeriodTabs` (`aria-pressed` + disabled), `BarChart` (ชื่อเข้าถึงได้, ค่าใน tooltip, ศูนย์ที่วัดได้ยังมีแท่งฐาน), `BarList` (empty message) และ `ReportCard`
- **อยู่ไฟล์ไหน:** `tests/admin-report-surface.test.tsx`; primitives อยู่ที่ `src/components/admin/ReportSurface.tsx`; ผู้ใช้: `src/app/management/{dashboard,analytics,reports,reports/customer-sales,reports/slow-stock,audit}/page.tsx`
- **รันยังไง:** `npx vitest run tests/admin-report-surface.test.tsx`
- **แก้อย่างไรเมื่อแดง:** ถ้าต้องการรูปแบบตัวเลขใหม่ ให้แก้ `MoneyValue`/`CountValue` ตัวเดียว ไม่ใช่หน้าใดหน้าหนึ่ง; ห้ามเปลี่ยน `null` ให้กลายเป็น 0 เพื่อให้การ์ดเต็ม และห้ามลด `whitespace-nowrap`/`tabular-nums` เพื่อให้พอดีจอ — ให้เปลี่ยนจำนวนคอลัมน์ของ `MetricGrid` แทน; การเปลี่ยนช่วงพักหน้าจอต้องอัปเดตเทสต์พร้อมเหตุผล
- **ขอบเขตที่ตั้งใจไม่แก้:** Audit Log ยังกลืน error ของการค้นหาเป็นตารางว่าง (F1) และ FD-04 ยังถูกบล็อกจนกว่าจะมี Financial Metric Contract ที่เจ้าของอนุมัติ — T06 แตะเฉพาะ presentation จึงไม่เปลี่ยน audit semantics หรือสูตรการเงิน
- **negative control:** เอา `whitespace-nowrap` ออกจาก `MoneyValue` → “uses tabular numerals and forbids wrapping” แดง; เปลี่ยน `columns={5}` ให้ `sm:grid-cols-5` → “keeps the monthly summary 3-up at 768” แดง; ให้ `MoneyValue` คืน `formatThb(0)` เมื่อ amount เป็น null → “renders an unavailable amount as a dash” แดง
---

## T07 authentication — ฟอร์มที่ติดป้ายจริง และความล้มเหลวที่มองเห็นได้ — `tests/admin-auth-surface.test.tsx` + `tmp/admin-ui-capture/batch6.mjs` (2026-11-27)

- **enforce อะไร:** หน้า login ใช้ `aria-label` แทน `<label>` ในช่องรหัส 2FA, กล่อง error เป็น div เปล่า (`role="alert"` ไม่มี), และปุ่มแสดงรหัสผ่านไม่ได้ประกาศสถานะ. ตอนนี้ทุกช่องมี label ที่ผูกด้วย `htmlFor`, คำอธิบาย/ข้อผิดพลาดผูกด้วย `aria-describedby`, error ประกาศเป็น alert, และปุ่มลูกตามี `aria-pressed`/`aria-busy`. ลำดับขั้น (credentials → 2FA หรือตั้งค่าครั้งแรก), การเริ่มใหม่เมื่อ challenge ถูกใช้, การจำอีเมล, `/management/settings?tab=security&changePassword=1` และ redirect หลังเปลี่ยนรหัสผ่านยังเหมือนเดิมทุกจุด
- **อยู่ไฟล์ไหน:** `src/app/management/login/page.tsx`, `src/app/management/settings/sections/ChangePassword.tsx`, `src/app/management/settings/shared.tsx` (`Field`)
- **รันยังไง:** `DATABASE_URL=mysql://root@127.0.0.1:3306/nk_e2e node tmp/admin-ui-capture/batch6.mjs http://127.0.0.1:4301`
- **แก้อย่างไรเมื่อแดง:** ถ้าเพิ่มขั้นตอน auth ใหม่ ต้องเพิ่มในสคริปต์เดียวกัน (ไม่ใช่สคริปต์แยกที่ล็อกอินคนละวิธี); ห้ามลด `role="alert"` หรือ `aria-describedby` เพื่อให้ข้อความพอดี — ให้ย่อข้อความแทน
- **negative control:** ลบ `htmlFor` ออกจาก label รหัสผ่าน → `getByLabelText('รหัสผ่าน')` ใน `admin-auth-surface` แดง; เอา `role="alert"` ออกจากกล่อง error → `findByRole('alert')` แดง

## T03 settings — URL ที่ตรงกับส่วน และสิทธิ์ที่ไม่ถูกแสดงเป็นฟอร์มว่าง — `tests/admin-settings-navigation.test.tsx` + `tmp/admin-ui-capture/batch6.mjs` (2026-11-27)

- **enforce อะไร:** การเปลี่ยนแท็บไม่เคยเขียน `?tab=` กลับลง URL (deep link ใช้ได้ทางเดียว), ตัวเลือกแท็บเป็นคอลัมน์ 192px แม้ที่ 390px จนฟอร์มเหลือความกว้างไม่พอ, ปุ่มบันทึกของหัวหน้าไม่ได้บอกว่าบันทึกส่วนไหน, และบทบาทที่ไม่มี `settings:read` เห็นฟอร์มร้านค้าว่างพร้อมรหัส `INSUFFICIENT_PERMISSIONS` ดิบ ๆ. ตอนนี้ `?tab=` ถูก push ต่อการเปลี่ยนส่วน (Back กลับได้), chooser เป็นแถวเลื่อนเต็มความกว้างก่อน `lg`, ปุ่มหัวหน้าอ่าน "บันทึก · <ส่วน>", และ 403 แสดงข้อความ "ไม่มีสิทธิ์" โดยไม่เรนเดอร์ฟอร์มหรือลงทะเบียน saver (เปลี่ยนรหัสผ่านของตัวเองยังใช้ได้)
- **อยู่ไฟล์ไหน:** `src/app/management/settings/page.tsx`, `settings/shared.tsx`, `settings/sections/StoreSettings.tsx`, `settings/sections/SecuritySettings.tsx`
- **แก้อย่างไรเมื่อแดง:** ถ้าเพิ่มแท็บ ต้องเพิ่มใน `TABS` และคง `?tab=`; ห้ามให้เซกชันที่ GET 403 ลงทะเบียน saver; ห้ามรวม saver ของการชำระเงิน/ภาษีเป็นก้อนเดียว — ขอบเขตเดิมคือหนึ่งส่วนหนึ่งคำขอ
- **negative control:** เปลี่ยน `pushState` กลับเป็น `replaceState` → "Back did not return to the previous section" แดง; ให้ `StoreSettings` ลงทะเบียน saver ตอน `denied` → ปุ่มหัวหน้าจะเปิดให้บันทึกทั้งที่อ่านไม่ได้ (สคริปต์ตรวจ `ไม่มีสิทธิ์`)
## PF-R05 product frame preview theme — `tests/admin-product-frame-preview-theme.test.tsx` (2026-11-27)

- **enforce อะไร:** หน้าจัดการกรอบแสดงทั้งสองธีมพร้อมกัน แต่เดิมส่ง `themeOverride` ให้ overlay เท่านั้น ส่วนพื้นหลังกรอบและโลโก้เพลตยังเป็น `dark:` ของหน้าแอดมิน ผลคือการ์ด “โหมดมืด” ในแอดมินโหมดสว่างเห็นกรอบมืดบนพื้นพีชอ่อน. ตอนนี้เมื่อมี override พื้นหลังเลือกจาก `PRODUCT_FRAME_BACKGROUND_THEME_CLASS` ตามธีมที่ประกาศ และ overlay เป็นไฟล์ธีมนั้น; เมื่อไม่มี override (หน้าร้าน) ยังใช้คู่ `light … dark:` เดิมทุกไบต์ จึงไม่เกิดสีกระพริบก่อน hydration
- **อยู่ไฟล์ไหน:** `src/components/product/ProductFrame.tsx`, `src/lib/productFrames.ts`, `src/app/management/product-frames/page.tsx`
- **แก้อย่างไรเมื่อแดง:** ห้ามย้ายการเลือกสีไปใช้ `dark:` ในพรีวิว; ถ้าเพิ่ม preset ต้องเพิ่มทั้งสองแผนที่ (`PRODUCT_FRAME_BACKGROUND_CLASS` และ `..._THEME_CLASS`) ด้วยค่า literal เพื่อให้ JIT เห็นคลาส
- **negative control:** ให้ `backgroundClass` กลับไปใช้ `PRODUCT_FRAME_BACKGROUND_CLASS` เสมอ → "paints the dark plate behind a dark preview inside a light admin" แดง

---

## Immersive Storefront 02 — สีฉากที่แยกจาก accent และ easter egg ที่ไม่สะสมอะไร — `tests/storefront-stage.test.ts` (2026-11-28)

- **enforce อะไร:** ฉากหน้าแรก (Composition 02) เคยจะดึงสี rose/lavender จาก accent ของร้าน ถ้าทำเช่นนั้นร้านที่เลือก accent เขียวจะเปลี่ยนทั้งฮีโร่เป็นเขียว. ตอนนี้ `--stage-*` เป็นสีฉากแบบ fix ในบล็อก `.storefront-stage` (light + dark) และไม่มีตัวใดอ้าง `--accent-ramp-*`; accent ยังเป็นเจ้าของ CTA/link/wordmark. ชั้นตกแต่งเพิ่มเป็น sibling ของ copy ไม่ใช่ wrapper และ paint อย่างเดียว (ไม่มี `transform`/`will-change` ค้าง) จึงไม่ทำให้ sticky navbar หรือ taskbar ยึดกล่องผิด. `mascot-poke` เป็น animation แบบ `1` ไม่ใช่ `both`
- **อยู่ไฟล์ไหน:** `src/styles/tokens.css`, `src/app/globals.css`, `src/components/home/HeroStage.tsx`, `src/components/home/HeroMascotPoke.tsx`, `src/components/layout/FacebookLayout.tsx`, `src/components/layout/FacebookNavbar.tsx`
- **รันยังไง:** `npx vitest run tests/storefront-stage.test.ts` (รวมอยู่ใน `npm test`)
- **แก้อย่างไรเมื่อแดง:** ถ้าต้องการสีฉากใหม่ ให้แก้ token ใน `.storefront-stage` ทั้งสองธีม ไม่ใช่เพิ่ม `bg-peach-*` ใน component; ถ้าต้องเพิ่มชั้นตกแต่ง ให้คงเป็น sibling และห้ามใส่ `transform` บนบรรพบุรุษ; easter egg ใหม่ต้องไม่มีเสียง/ที่เก็บสถานะ/คะแนน และต้องมีสถานะนิ่งเมื่อลดการเคลื่อนไหว
- **negative control:** เปลี่ยน `--stage-rose` เป็น `rgb(var(--accent-ramp-200) / 1)` → “never derives an environment colour” แดง; ใส่ `transform: translateY(0)` ใน `.stage-glow` → “paint-only” แดง; ใส่ `new AudioContext()` ใน `HeroMascotPoke` → “is silent and stateless” แดง

---

## Premium Integration 03 — polka สองชั้นที่แยกจาก accent, หัวร้านที่ไม่มีจานกลม และ Cloud Bank ที่ผ่านการตรวจ alpha ก่อน encode — `tests/storefront-stage.test.ts` (2026-11-28)

- **enforce อะไร:** ชั้น polka ทั้งสองชั้น (PA-R01 วงกลม+halo, PA-R02 พื้นผิวรอบฮีโร่) ต้องเป็นสีฉากแบบ fix ในบล็อก `.storefront-stage` ทั้งสองธีม — `--stage-dot`, `--stage-texture-dot`, `--stage-halo-opacity`, `--stage-texture-opacity`, `--stage-headline-stroke` — และห้ามอ้าง `--accent-ramp-*`/`peach`/`coral` เช่นเดียวกับ sky (D1). halo ต้องหายไปใต้ `md` เพราะมือถือวาดเฉพาะลายบนดิสก์. หัวเรื่องใช้ `paint-order: stroke fill` (เส้นขอบอยู่หลังตัวอักษร) และบรรทัดที่สองเอียงด้วย `rotate:` ไม่ใช่ `transform:` เพื่อไม่ให้ guard containing-block ตีความผิด. Cloud Bank V3 ต้องอยู่ใน registry พร้อม crop 1430×528, กว้าง 320/640/960, ไฟล์ AVIF 960 ต้อง ≤35 KB, เป็น `position: absolute` และซ่อนใต้ `md` — ภาพพังจึงไม่ขยับฮีโร่ และมือถือยังใช้ Cloud Vol. 1. ราคาเริ่มต้นต้องมีเงื่อนไข `Number.isFinite(price)` และไม่พิมพ์จำนวนสมมุติ. มาสคอตหัวร้าน 31px/38px และไม่มี `rounded-full`/`shadow-clay` ใน lockup
- **อยู่ไฟล์ไหน:** `src/styles/tokens.css`, `src/app/globals.css`, `src/components/home/HeroStage.tsx`, `src/components/layout/FacebookNavbar.tsx`, `src/lib/brandIllustrations.ts`, `src/components/layout/Footer.tsx`; เครื่องมือ asset: `tmp/pa03-cloudbank-audit.mjs`, `tmp/pa03-cloudbank-derivatives.mjs`, `tmp/pa03-cloudbank-proof.mjs`; capture: `tmp/pa03-capture.mjs`
- **รันยังไง:** `npx vitest run tests/storefront-stage.test.ts tests/brand-assets.test.ts` (รวมอยู่ใน `npm test`); ตรวจภาพด้วย `node tmp/pa03-capture.mjs` หลัง `next start` ที่ 4301
- **แก้อย่างไรเมื่อแดง:** สี polka ใหม่ต้องแก้ token ใน `.storefront-stage` ทั้งสองธีม ไม่ใช่เพิ่ม `bg-peach-*` ใน component; ห้ามให้ halo/พื้นผิวปรากฏบนมือถือ; ห้ามเปลี่ยน `paint-order` เป็น stroke ทับตัวอักษร และห้ามใช้ `transform` เอียงบรรทัดที่สอง; ถ้าต้องการธนาคารเมฆใหม่ ต้องรัน audit → derivatives (ตัด veil ที่ alpha < 32) → proof ทั้งสามโทน ก่อนลง registry; ห้ามใส่ `rounded-full` กลับไปที่โลโก้
- **negative control:** ตั้ง `--stage-dot: rgb(var(--accent-ramp-200) / 1)` → “declares both polka layers … as fixed scene values” แดง; เอา `@media (max-width: 767px){ .stage-halo{display:none} }` ออก → “paints two independent dot layers” แดง; เปลี่ยน `.stage-bank { position:absolute }` เป็น `static` → “integrates Cloud Bank V3 …” แดง; ลบ `Number.isFinite` → “never renders a starting price” แดง; ใส่ `rounded-full` กลับใน lockup → “grows the header mark …” แดง
- **หมายเหตุ asset:** ไฟล์ V3 ที่เจ้าของส่งมามี veil alpha ต่ำ 364,006 px (สูงสุด 30/255) นอก silhouette และแตะขอบแคนวาส 3,326 px — ตรวจแล้วตัดทิ้งตอน export โดยไม่แตะ master (ดู `docs/review/premium-integration-03-implementation.md` §2)

---

## PI-R01 — ทิศทางมาสคอตฮีโร่ต้องตรงกับ reference และการอัปโหลดต้องทดสอบใน media ที่แยก — `tests/storefront-stage.test.ts` (2026-11-28)

> **ถูกแทนที่ 2026-11-30 (ดู §11–§12 ของ `docs/review/premium-integration-03-implementation.md` §14).** ทิศทางที่ gate นี้อ้างถึงเดิม (รีโมตขวา = ไม่พลิก) ถูกเจ้าของร้านกลับด้านในการตรวจรับ production: ฮีโร่ต้องหันเข้าหาพาดหัว ซึ่งคือ master ที่พลิก. ข้อความด้านล่างเก็บไว้เป็นประวัติ; contract ปัจจุบันคือ `facesLeft` แบบ opt-in (ทดสอบในไฟล์เดียวกัน).

- **enforce อะไร:** มาสคอตฮีโร่ต้องหันตาม approved PA03 reference (รีโมตอยู่ขวาของผู้ดู ป๊อปคอร์นอยู่ซ้าย) ซึ่งตรงกับไฟล์ศิลป์ต้นฉบับ — ห้ามมี horizontal mirror (`-scale-x-100`/`scaleX(`) ใน `MascotArt` และฮีโร่ต้องไม่ส่ง `mirrored` อีก. การอัปโหลดของเจ้าของร้าน (`SiteMascot` branch) ต้องไม่ถูก transform ใด ๆ จึงคงทิศทางตามไฟล์ที่อัปโหลด. ตรวจทิศทางได้ด้วยเมตริก: centroid ของรีโมต (พิกเซลมืด neutral) เทียบ centroid ของขนสีส้ม — ค่าบวก = รีโมตขวา; ทั้ง study, ไฟล์ต้นฉบับ และ build ต้องเป็นบวกเหมือนกัน (ดู `tmp/pir01-direction-metric.mjs`)
- **อยู่ไฟล์ไหน:** `src/components/home/HeroMascotPoke.tsx`, `src/components/brand/MascotArt.tsx`, `src/lib/imageStore.ts` (`NK_MEDIA_DIR`), `scripts`/`tmp` เครื่องมือวัดทิศทาง
- **รันยังไง:** `npx vitest run tests/storefront-stage.test.ts`; ภาพหลักฐาน `node tmp/pir01-orientation.mjs` หลัง `next start` ที่ 4301
- **แก้อย่างไรเมื่อแดง:** ถ้าต้องพลิกศิลป์ ให้แก้ที่ไฟล์ derivative/master ตามกระบวนการ approved artwork ไม่ใช่ใส่ flip ใน component; ถ้าจะเปลี่ยนทิศทางอีกต้องอัปเดต reference และเมตริกพร้อมกัน; ห้ามแตะ branch ของ `SiteMascot` (อัปโหลดเจ้าของร้าน)
- **negative control:** ใส่ `-scale-x-100` กลับใน `MascotArt` → contract “keeps the hero mascot in the approved PA03 orientation” แดง และเมตริกพลิกเป็นค่าลบ
- **test-isolation incident (2026-11-28):** การทดสอบอัปโหลดมาสคอตเรียก `pruneOrphanImages` ของแอปตามปกติ ซึ่งลบไฟล์ใน `storage/media` ที่ไม่มี row อ้างถึงและเก่ากว่า 24 ชม. — ใน fixture มีแต่ไฟล์ตกค้างจากการรันก่อนหน้า ไม่มี Product/SiteSetting ใดอ้างถึง จึงไม่กระทบข้อมูลจริง แต่เป็นการลบไฟล์ของ fixture ที่กู้คืนไม่ได้.**ข้อกำหนด:** การทดสอบอัปโหลด/ลบรูปในอนาคตต้องชี้ `NK_MEDIA_DIR` ไปที่โฟลเดอร์ชั่วคราวเฉพาะรอบ (เช่น `tmp/media-verify-<run>`) และตรวจว่า `mediaDir()` ชี้ที่นั่นก่อนอัปโหลด; ห้ามชี้ไปที่ `storage/media` ที่ใช้ร่วมกัน และต้องเก็บรายการไฟล์ก่อน/หลังเพื่อยืนยันว่าไม่มีการลบไฟล์เดิม

## NAV-BRAND — โลโก้หัวเว็บกับท้ายเว็บต้องเป็นมาสคอตตัวเดียวกัน — `tests/nav-brand-mark.test.tsx` (2026-11-30)

- **enforce อะไร:** ส่วนหัวของเว็บใช้ `mascot-base` (rev 3) ตั้งแต่ PI-R03 แต่ท้ายเว็บยังวาด `HamsterMascot` แบบ SVG ผ่าน `SiteMascot` อยู่ — หน้าเดียวกันจึงมีมาสคอตคนละแบบหัวท้าย. `NavBrandMark` เป็นเจ้าของทั้งภาพ การอัปโหลดของเจ้าของร้าน และ fallback แล้ว gate นี้ pin สี่ข้อ: (1) ไม่มี override → `<picture>` AVIF/WebP ของ `mascot-base` และ `alt=""`; (2) มี override → `<img>` ของ URL ที่อัปโหลด ที่กล่องเดิม และไม่มี `scale-x`; (3) decode พลาด → `HamsterFace` SVG ที่ยังถือคลาส `nav-brand-mark`; (4) `size={38}` ของท้ายเว็บเป็น inline 38px ขณะที่หัวเว็บไม่ pin (ใช้ CSS 38/31px ตาม PA-R03)
- **อยู่ไฟล์ไหน:** `src/components/brand/NavBrandMark.tsx`, `src/components/layout/FacebookNavbar.tsx`, `src/components/layout/Footer.tsx`, `src/app/globals.css` (`.nav-brand-mark` / `.nav-brand-optical`)
- **รันยังไง:** `npx vitest run tests/nav-brand-mark.test.tsx` (สัญญาระดับ source อยู่ใน `tests/storefront-stage.test.ts` เช่นกัน)
- **แก้อย่างไรเมื่อแดง:** ถ้าต้องเปลี่ยนงานศิลป์ ให้เปลี่ยนที่ registry/derivative ตามกระบวนการ approved artwork ไม่ใช่เพิ่ม `<img>` หรือ SVG ใหม่ในดีไซน์ของ navbar/footer; ห้ามลบ branch ของ `useMascotUrl` (การอัปโหลดของเจ้าของร้าน) เพื่อให้เทสต์ง่ายขึ้น; ถ้าท้ายเว็บต้องเปลี่ยนขนาด ต้องอัปเดต PA-R03 และภาพหลักฐานพร้อมกัน
- **negative control:** ลบ `style={box}` ออกจาก `NavBrandMark` → เทสต์ 38px แดง; เปลี่ยน footer กลับไป `<SiteMascot size={38} />` → สัญญา source ใน `storefront-stage.test.ts` แดง

## CR-01 — final visual direction: ฮีโร่ 140/175/189, lockup หนึ่งเดียว, C5, drawer shortcuts, category badge — `tests/cr01-final-direction.test.ts` (2026-11-30)

- **enforce อะไร:** ห้าข้อที่อนุมัติเชิง creative แล้ว และเป็นตัวเลขที่ tweak ทีหลังทำหลุดได้เงียบ ๆ: (A) `.hero-grid` ใช้ track `var(--hero-art-size)` = 140 / 175 (341px+) / 189 (390px+) / 200 (640px+) / 364 (md+) พร้อม gutter 8px และ gap 4px — `HeroStage` ต้องใช้ `px-2` บนมือถือและ disc ต้องเต็มกล่อง art; (B) `BrandLockup` (mark + wordmark) ต้องถูกเรียกจาก navbar, drawer และ footer และ CSS ต้องเป็น 38/19 → 44/22 ที่ 390 เท่านั้น (ไม่มี 31px เหลืออยู่), drawer ห้ามกลับไป `HamsterFace` + `text-lg`; (C5) `<h1>` ต้องมี `stage-headline-line1`/`line2` เป็น HTML จริง สีจาก `--stage-headline-cocoa`/`--stage-headline-pink` พร้อม outline ครีม 4px ตัวเดียวทุกความกว้าง (`paint-order: stroke fill`) และค่ากลางคืน `#f0cfa6`/`#f78aa8`/`#fff4e6`; (D) shortcut ต้อง derive จาก `streaming-app` children ที่ `productCount > 0` และมี `imageUrl` จำกัด 8 รายการ อยู่ใน `.drawer-scroll` และคง path เดิมของ drawer ไว้; (E) threshold ของ badge เป็นค่าของ content box (130/176 = 148/208 ลบ padding ของ tile) โดยเฉพาะ `.category-count` ที่กันที่ ห้ามใส่ padding ที่ `.category-copy` และซ่อนทั้ง badge ใต้ threshold
- **อยู่ไฟล์ไหน:** `src/components/brand/BrandLockup.tsx`, `src/components/home/HeroStage.tsx`, `src/components/home/HeroMascotPoke.tsx`, `src/components/layout/FacebookSidebar.tsx`, `src/components/layout/FacebookNavbar.tsx`, `src/components/layout/Footer.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/styles/tokens.css`
- **รันยังไง:** `npx vitest run tests/cr01-final-direction.test.ts` และ `npx vitest run tests/storefront-stage.test.ts`; ภาพ/metrict จริงจาก `node tmp/cr01/capture-final.mjs` หลัง `next start` ที่ 127.0.0.1:3100
- **แก้อย่างไรเมื่อแดง:** ถ้าต้องเปลี่ยนขนาด ให้แก้ที่ custom property/คลาสเดียว (`--hero-art-size`, `.nav-brand-*`, `--stage-headline-*`) ไม่ใช่เพิ่ม utility ทับใน component; ห้ามอัปเดตเทสต์ให้ผ่านโดยไม่เปลี่ยนค่าที่ลูกค้าอนุมัติ; ถ้า container query ต้องขยับ ให้คิดจาก content box (ลบ padding ของ tile) ไม่ใช่border box
- **negative control:** ใส่ `!h-[200px]` กลับใน `HeroMascotPoke` → CR-01A แดง; เปลี่ยน drawer header กลับเป็น `HamsterFace` → CR-01B แดง; ลด stroke เป็น 3px → CR-01C แดง; เอา `.slice(0, SHORTCUT_LIMIT)` ออก → CR-01D แดง; ย้าย `padding-right` จาก `.category-count` ไป `.category-copy` → CR-01E แดง

**หลักฐานรอบนี้ (30 พ.ย. 2569):** 320/360/390/430 × light/dark — art 140/175/189/189, copy 160/165/181/221, CTA 48px ที่ ≥360, headline 2 บรรทัดทุกความกว้าง, ไม่มี text/art ทับกัน (Range rects), drawer 8 แอพ (iQIYI … Monomax) min target 59.5px, ดูทั้งหมด 44px, scroll 828/728 ถึงท้าย, greeting แสดงใต้ mascot ทุกความกว้าง (gap 4px, อยู่ในการ์ด, ไม่ทับ CTA, Enter/Space ใช้ได้, หายใน 4.2s), brand ทั้งสามพื้นผิวใช้ `mascot-base` 44/22 เหมือนกัน, desktop art 364 / h1 594.9px ไม่เปลี่ยน

## Quick product writes — PATCH ห้ามลบ, duplicate ห้ามคัดลอกของ (2026-11-29) — `tests/product-quick-writes.test.ts`, `tests/db/product-quick-writes.test.ts`

- **กฎ 1 (PATCH ไม่ใช่ PUT ย่อ):** `PUT /admin/products/:id` ถือว่า `variants` คือชุด کامل และ purge แถวที่ไม่ได้ส่งมา — ฟอร์มด่วนที่ส่งแพ็กเกจเดียวจึงเคยลบแพ็กเกจอื่นได้ `PATCH` จึง **เพิ่ม/แก้ตาม id เท่านั้น ไม่มี delete** และแถวที่ไม่มีการเปลี่ยนแปลงจะไม่ถูกส่งไปเลย
- **กฎ 2 (compare-and-swap):** ทุกแถวที่แก้ต้องแนบ `expectedUpdatedAt` ที่อ่านมา; เซิร์ฟเวอร์ใช้ `updateMany({ where: { id, productId, updatedAt: expected } })` แล้วถือ `count === 0` = `409 STALE_VARIANT` (ไม่ใช่ read-then-write ที่สองคำขอแทรกกันได้) — พิสูจน์บน MariaDB จริงด้วยคำขอพร้อมกันสองตัว: ผลคือ `[200, 409]` และราคาที่เก็บเป็นค่าของคำขอที่ชนะเท่านั้น
- **กฎ 3 (สำเนาไม่มีของ):** duplicate คัดลอกเฉพาะ Product fields/tags/variants (สต๊อก 0, `isActive` ของแพ็กเกจเดิม, `sortOrder` เดิม) เป็น **ฉบับร่าง** `sku: null`, slug `<slug>-copy[-n]` — ไม่แตะ `GiftCode`, `CodeUploadBatch`, `StockMove`, `InventorySnapshot`, `CartItem`, `OrderItem` เลย; รูปใช้ path ร่วม (ห้าม prune เพราะยังถูกอ้างถึง)
- **กฎ 4 (สิทธิ์ลบ):** `DELETE /admin/products/:id` ต้องมี `products:delete` — โทเคนที่มีแค่ `products:write` ได้ 403 ก่อนถึง purge (D1)
- **พิสูจน์ระดับ unit:** `tests/product-quick-writes.test.ts` — spy ว่า PATCH ไม่เรียก `productVariant.delete*`/`giftCode.deleteMany`, stale → 409 และไม่เขียน product, variant ของสินค้าอื่น → 409 ก่อนเข้า transaction, StockMove delta ถูกต้อง, duplicate สร้าง stock 0 และ audit `product.duplicate`, POST ซ้ำ SKU → 409 ทั้ง pre-check และ P2002 race, เกิน 50 แพ็กเกจ → 400
- **พิสูจน์บน engine จริง:** `tests/db/product-quick-writes.test.ts` — สินค้าต้นทาง 10 สต๊อก + 10 รหัส + 1 batch → สำเนาเป็น draft ที่ 0/0/0 และต้นฉบับเท่าเดิมทุก field; แก้ราคาแพ็กเกจหนึ่ง → อีกแพ็กเกจ id/stock/updatedAt เท่าเดิม และรหัส/batch ยังอยู่
- **แก้อย่างไรเมื่อแดง:** อย่า "ทำให้ผ่าน" ด้วยการให้ PATCH เรียก PUT หรือเพิ่ม `deleteMany` — นั่นคือบั๊กที่ gate นี้กัน; ถ้า stale 409 เกิดถี่เกินไป ให้ตรวจว่าฝั่ง UI ส่ง `updatedAt` ที่เพิ่งอ่านจริง ไม่ใช่ค่าที่ cache ไว้ข้ามหน้า

## Quick inventory writes — caps, masked preview และ stock ที่ atomic (2026-11-29) — `tests/inventory-quick-writes.test.ts`

- **enforce อะไร:** ห้ากฎที่เคยพังเงียบ ๆ ในเส้นทางเติมสต๊อก: (1) การลดสต๊อกติดลบต้องปัดด้วยเงื่อนไข ไม่ใช่เขียน `0` ทับ (`POST /admin/inventory`); (2) `stockAfter` ต้องมาจากค่าที่ write คืน ไม่ใช่ค่าที่อ่านก่อนเขียน; (3) preview ต้องคืนตัวอย่างที่ **ปิดบังบนเซิร์ฟเวอร์** เท่านั้น ไม่มี plaintext ใน response; (4) ต้องมีเพดาน 1 MiB / 5 000 รายการ / 4 000 ตัวอักษร / 100 บรรทัด ก่อนแตะ DB; (5) paste และ single-record ใช้ `inventory:upload` ตัวเดียวกับการเติมมือ
- **อยู่ไฟล์ไหน:** `src/lib/inventoryWrite.ts` (เจ้าของเดียวของการเขียน batch และ stock delta), `src/lib/inventoryCaps.ts`, `src/app/api/v1/admin/stock/bulk/route.ts`, `src/app/api/v1/admin/stock/record/route.ts`, `src/app/api/v1/admin/inventory/route.ts`, `src/app/api/v1/admin/inventory/codes/[id]/route.ts`
- **รันยังไง:** `npx vitest run tests/inventory-quick-writes.test.ts`; คู่กับ engine จริงที่ `tests/db/inventory-quick-writes.test.ts`
- **แก้อย่างไรเมื่อแดง:** อย่าแก้ด้วยการให้ route เรียก Prisma สองคำสั่งแบบเดิม หรือให้ preview ส่ง plaintext กลับมา — ทั้งสองอย่างคือบั๊กที่ gate นี้กัน; ถ้า test ของ permission แดง ให้ตรวจว่า role ที่ถือ `products:write` ถือ `inventory:upload` ด้วย (ปัจจุบันมีสอง role และถือทั้งคู่)
- **negative control:** เอา `stock: { lt: amount }` ออกจาก floor → เคส “restock ระหว่างสองคำสั่ง” แดง; ใส่ `codes` กลับใน preview → การตรวจ “ไม่มี plaintext” แดง

## Delivery-record composer — structured ต้องได้ข้อความเดียวกับ paste (2026-11-29) — `tests/delivery-record.test.ts`

- **enforce อะไร:** การกรอกแบบมีช่องต้อง **ประกอบเป็นข้อความเดียว** ที่เหมือน paste เป๊ะ (byte-for-byte) — ไม่มี schema/enum/คอลัมน์ใหม่ จึงไม่ต้องพึ่ง template ในอนาคตและประวัติการส่งของลูกค้าไม่เปลี่ยน · ตรวจ destination ตามช่องทาง, ปฏิเสธข้อความที่ขึ้นต้นด้วยชื่อแพ็กเกจซ้ำ, นับเพดานเป็น byte UTF-8, และไม่ปล่อยรหัส error ดิบขึ้นจอ
- **อยู่ไฟล์ไหน:** `src/lib/deliveryRecord.ts`, `src/lib/inventoryCaps.ts`, `src/app/api/v1/admin/stock/record/route.ts`
- **รันยังไง:** `npx vitest run tests/delivery-record.test.ts`
- **แก้อย่างไรเมื่อแดง:** ถ้าจะเปลี่ยนรูปแบบข้อความ ให้แก้ composer และ route พร้อมกันแล้วอัปเดต test — ห้ามให้ route ประกอบข้อความเองคนละแบบ; ถ้าเพิ่มช่องทางใหม่ ให้เพิ่มใน `DELIVERY_METHODS` แล้วชุด destination test จะบังคับให้ระบุกฎ
- **negative control:** เปลี่ยน `composeStructuredRecord` ให้ trim ค่าภายใน → เคส “คงช่องว่างภายในค่า” แดง

## Quick add "บันทึกแล้วเพิ่มต่อ" — เคลียร์เฉพาะบัญชีที่ยืนยันแล้ว (2026-11-29) — `tests/quick-add-another.test.tsx`

- **enforce อะไร:** ฟอร์มเพิ่มบัญชีด่วนต้องไม่ทำข้อมูลหายและต้องไม่หลอกว่าบันทึกแล้ว — (1) เคลียร์ข้อความ/ค่าช่องเฉพาะเมื่อเซิร์ฟเวอร์ตอบ `added === 1`; (2) HTTP 200 ที่ `added: 0` หรือ `duplicate: true` คือ no-op: คง draft, แสดงสถานะ "มีอยู่แล้ว", ไม่เรียก `onSaved`, ไม่ปิดไดอะล็อก; (3) 409 (stale stock), validation error และ network error คงข้อความทั้งหมดไว้ให้แก้ต่อ; (4) สองคลิกในจังหวะเดียวกันส่ง request เดียว; (5) คงสินค้า แพ็กเกจ ช่องทางส่งมอบ header และหมายเหตุ (ข้อมูลที่ใช้ซ้ำได้ ไม่ใช่ข้อมูลบัญชี); (6) header/notes อย่างเดียวไม่ถูกนับเป็นบัญชีให้กดบันทึก
- **อยู่ไฟล์ไหน:** `tests/quick-add-another.test.tsx`; ตัวคอมโพเนนต์อยู่ที่ `src/app/management/inventory/QuickAddRecordDialog.tsx`; คู่กับ engine จริงที่ `tests/db/inventory-quick-writes.test.ts` (เพิ่มเคส 5 คำขอซ้ำพร้อมกัน = เข้า 1 แถว)
- **รันยังไง:** `npx vitest run tests/quick-add-another.test.tsx`
- **แก้อย่างไรเมื่อแดง:** ตัวเลข `added` ต้องมาจาก response ของ route (`createMany().count`) ไม่ใช่การเดาจาก `res.ok`; ถ้าเพิ่มฟิลด์ใหม่ต้องแยกให้ชัดว่าเป็น "ข้อมูลบัญชี" (เคลียร์) หรือ "บริบทที่ใช้ซ้ำ" (คงไว้) และอัปเดตเมทริกซ์ในเทสต์พร้อมกัน

## Quick actions และการ์ดบนมือถือ (PIX-I04) — `tests/admin-quick-actions.test.tsx`

- **enforce อะไร:** เมนู More ต่อแถวต้องเป็นเมนูที่ใช้คีย์บอร์ดได้จริง (Arrow ขึ้น/ลง, Home/End, Escape คืน focus ไปที่ปุ่มเปิด) และเรียก action ครั้งเดียว · หน้า `/management/products` และ `/management/inventory` ต้องเรนเดอร์ **ต้นไม้เดียว**: การ์ดเมื่อ viewport < 1024px (lg) (มีสต๊อกที่กรอก/พร้อมส่ง/ประมาณรายแพ็กเกจ) และตารางเมื่อ md ขึ้นไป — ถ้าเรนเดอร์ทั้งคู่จะทำให้ชื่อ accessible ของปุ่มซ้ำและสับสน · คำอธิบายสต๊อกต้องอยู่ใน `<details>` ที่เปิดได้ ไม่ใช่กำแพงข้อความ
- **อยู่ไฟล์ไหน:** `tests/admin-quick-actions.test.tsx`; พรีมิทีฟอยู่ที่ `src/components/admin/RowActionMenu.tsx` และ `src/components/admin/useCompactViewport.ts`; หน้าอยู่ที่ `src/app/management/products/page.tsx` และ `src/app/management/inventory/page.tsx`
- **รันยังไง:** `npx vitest run tests/admin-quick-actions.test.tsx`
- **แก้อย่างไรเมื่อแดง:** อย่าแก้ด้วยการซ่อนต้นไม้ที่สองด้วย CSS (jsdom ไม่มี layout และ screen reader จะเห็นทั้งคู่) — ใช้ `useCompactViewport()` เป็นตัวเลือกในการเรนเดอร์; action ที่เพิ่มใหม่ต้องกรองด้วย permission เดียวกับ route ฝั่งเซิร์ฟเวอร์

## Quick inventory writes บน engine จริง — concurrency และ duplicate (2026-11-29) — `tests/db/inventory-quick-writes.test.ts`

- **enforce อะไร:** บน MariaDB จริง: เพิ่มสองเรกคอร์ดพร้อมกันต้องได้ stock +2 และ `stockAfter` สองค่าที่ต่างกันจริง (N+1, N+2) · เรกคอร์ดเดียวกันส่งพร้อมกันสองครั้งลงจริงครั้งเดียว · `adjustStockAtomic` ปัดที่ 0 ไม่ติดลบ และการเติมทีหลังไม่ถูกเขียนทับ
- **อยู่ไฟล์ไหน:** `src/lib/inventoryWrite.ts`, `src/app/api/v1/admin/stock/record/route.ts`, `vitest.db.config.ts`
- **รันยังไง:** `DATABASE_URL=mysql://… DATABASE_DIRECT_URL=… npx vitest run --config vitest.db.config.ts tests/db/inventory-quick-writes.test.ts` บน schema ทิ้ง (loopback เท่านั้น)
- **แก้อย่างไรเมื่อแดง:** อาการ “stockAfter ซ้ำกัน” = กลับไปใช้ค่าอ่านก่อนเขียน; อาการ “stock เพิ่ม 1 แทน 2” = `skipDuplicates` หรือ unique hash ถูกแก้; ห้ามผ่อน assertion เป็น “อย่างน้อย”
- **negative control:** ให้ `addCodesToVariant` ใช้ `stockAfter = variant.stock + added` จาก pre-read → ค่า `[11, 12]` กลายเป็นซ้ำและแดง

## Delivery templates — pure core, permissions, flag และ UX (PIX-I05) — `tests/delivery-template*.test.*`

- **enforce อะไร:** เทมเพลตการส่งมอบเป็น **รูปแบบที่ใช้ซ้ำได้** ไม่ใช่ที่เก็บรหัสผ่าน: ไม่มีช่องค่าในสคีมา, strict body ปฏิเสธ `value`/`defaultValue`/`example`/`sample`/`secret`/`values`/`{{…}}`, คีย์ `fld_`+12 ตัวถูกสร้างฝั่งเซิร์ฟเวอร์และคงที่, ชนิดช่องเปลี่ยนไม่ได้, การเรนเดอร์เท่ากับ `composeStructuredRecord` ทุกไบต์ (ONED 186/378/8) · สิทธิ์ P-1…P-5 มีเฉพาะ super_admin + catalogue_manager · flag ปิด = 404/400 และ raw/structured/bulk ไม่เปลี่ยน · UI ซ่อนโหมดเทมเพลตเมื่อโหลดไม่ได้, รายงานเวอร์ชันใหม่โดยไม่แทนที่, และมีทางออก \"บันทึกเป็นข้อความอิสระ\" เมื่อเทมเพลตถูกเก็บถาวร
- **อยู่ไฟล์ไหน:** `src/lib/deliveryTemplate.ts`, `src/lib/deliveryTemplateApi.ts`, `src/lib/featureFlags.ts`, `src/app/api/v1/admin/delivery-templates/**`, `src/app/api/v1/admin/stock/record/route.ts`, `src/lib/inventoryWrite.ts`, `src/app/management/inventory/QuickAddRecordDialog.tsx`, `src/app/management/delivery-templates/page.tsx`
- **รันยังไง:** `npx vitest run tests/delivery-template.test.ts tests/delivery-template-permissions.test.ts tests/delivery-template-flags.test.ts tests/delivery-template-quick-add.test.tsx tests/delivery-templates-page.test.tsx`; คู่กับ engine จริงที่ `tests/db/delivery-template.test.ts`
- **AC-01 (atomic):** `POST /:id/versions` รับ `assignment {name?, variantId?}` และทำใน transaction เดียวกับ CAS — validation ล้ม, ชื่อชน, template ถูกเก็บถาวร หรือแพ้ CAS ต้องไม่เหลือการย้ายขอบเขตไว้ (DB test สามข้อ)
- **AC-02/03 (draft):** เปลี่ยนแพ็กเกจหรือเทมเพลตเมื่อมีค่าที่กรอก = ถามก่อนเสมอ · 409 `TEMPLATE_SCOPE_MISMATCH` คงค่าและเทมเพลตเดิม · บันทึกแล้วเพิ่มต่อ = ล้างค่า, ทิ้ง override, กลับไปใช้เทมเพลตเริ่มต้นของแพ็กเกจ (กำกวม/ไม่มี = บอกตรง ๆ ไม่เดา) · ไม่เขียน draft ลง browser storage
- **แก้อย่างไรเมื่อแดง:** ถ้าแก้รูปแบบการเรนเดอร์ ต้องแก้ `composeStructuredRecord` และเทมเพลตพร้อมกันแล้วอัปเดต golden fixture — ห้ามให้มี renderer ที่สอง; ถ้าเพิ่มสมาชิกใน field/content ต้องอัปเดต whitelist และเพิ่ม negative test ว่า `values`/ค่าเริ่มต้นยังถูกปฏิเสธ; อย่าผ่อน assertion ของ ONED เป็น \"ใกล้เคียง\"
- **negative control:** ใส่ `value` ลงใน field definition → DT-CORE แดง; ให้ preview ใช้ `currentVersion` แทนเวอร์ชันที่ pin → DT-QA/DB แดง; ให้ flag ปิดแล้ว route ตอบ 200 → DT-FLAG แดง; ให้ "บันทึกแล้วเพิ่มต่อ" คงเทมเพลตที่ override ไว้ → DT-QA แดง; ให้ archive ยิง PATCH ทันทีโดยไม่ถาม → DT-PAGE แดง; ให้ assignment ถูก PATCH แยกก่อนสร้างเวอร์ชัน → DB (AC-01) แดง

## Catalogue artwork + category environments (NK 2.0, 2026-12-03) — `tests/catalogue-artwork-integration.test.ts`

- **enforce อะไร:** งานศิลป์สินค้าที่ Codex ตรวจแล้ว 5 ตัว (Netflix, Disney+ Hotstar, Spotify, YouTube, iQIYI) ต้องอยู่ใน registry เดียว ไฟล์มีจริงและไม่ว่าง; HBO GO / VIU / Apple Music และงาน seasonal ต้องไม่อยู่ใน registry (ใช้ fallback ภาพหมวดหมู่เดิม) · การ์ดสินค้าแสดง mark แบบ `object-contain` แต่ภาพถ่าย/อัปโหลดของแอดมินยัง `cover`, `ProductFrame` ยังห่อ `imageUrl` จริง · **หมวดหมู่**: ภาพสินค้าที่สืบทอดมา (representative image ของ drawer) ต้องไม่ถูกอ่านเป็น “แอดมินแทนที่ภาพหมวดหมู่” — สล็อต override คือ `artworkUrl` เท่านั้น · mapping ตามความหมาย: movie-series → CAT-01 ชมพู, music → พื้น golden-peach + งานหูฟัง/โน้ต `category-music`, chinese-apps → CAT-03 โคม/ดอกไม้
- **อยู่ไฟล์ไหน:** `src/lib/catalogueArtwork.ts`, `public/brand/catalogue/`, `src/components/product/ProductCard.tsx`, `src/components/home/CategoryShowcase.tsx`, `src/lib/categoryArt.ts`, `src/app/page.tsx`
- **รันยังไง:** `npx vitest run tests/catalogue-artwork-integration.test.ts`
- **แก้อย่างไรเมื่อแดง:** ถ้าเพิ่ม mark ใหม่ ต้องมาจากแพ็กเกจที่ตรวจแล้วเท่านั้น และอัปเดต `UNVERIFIED_SERVICE_MARKS` พร้อมกัน; ห้ามแก้ด้วยการใส่ภาพสินค้าลง `imageUrl` ของหมวดหมู่เพื่อให้ badge กลับมา — นั่นคือRegression ที่เทสนี้กัน; ถ้าเปลี่ยนชื่อกลุ่ม ให้แก้ `EXACT_GROUPS` ไม่ใช่เพิ่ม regex ที่กว้างขึ้น
- **negative control:** ใส่ `'hbo-go'` ใน `CATALOGUE_MARKS` → A แดง; เปลี่ยนการ์ดกลับเป็น `object-cover` อย่างเดียว → B แดง; ใส่ `if (item.imageUrl) return null;` กลับไป → C แดง; ให้ `music` ชี้ `cat-02-productivity` → D แดง

## Promotional CTA destination safety (2026-12-03) — `tests/promo-destination-safety.test.ts`

- **enforce อะไร:** ปลายทางภายในของปุ่มโปรโมชันต้องถูกจัดประเภทได้ว่า “มีหน้านี้จริง” หรือ “ไม่พบ” — `/promotions` (สาเหตุ 404 ของพรีวิว) ต้องเป็น unknown ขณะที่ `/search`, `/product/<slug>`, `/category/<slug>`, query string และ trailing slash ต้องผ่าน; ลิงก์ภายนอก http(s) ถือว่าอยู่นอกขอบเขตของแอป ไม่ตัดสิน · การเตือนต้อง **ไม่บล็อกการบันทึก** (ไม่มีการตอบ 400 สำหรับ path ที่รูปแบบถูก) และตัวแก้ไขต้องแสดงคำเตือนพร้อมบอกว่า 404
- **อยู่ไฟล์ไหน:** `src/lib/storefrontRoutes.ts`, `src/app/api/v1/admin/settings/promo-banner/route.ts`, `src/app/management/promo-banner/page.tsx`
- **รันยังไง:** `npx vitest run tests/promo-destination-safety.test.ts`
- **แก้อย่างไรเมื่อแดง:** ถ้าเพิ่มหน้าใหม่ ให้เพิ่มใน `STATIC_PATHS`/`DYNAMIC_PREFIXES` — อย่าผ่อนเป็นการตรวจแค่ขึ้นต้นด้วย “/”; ห้ามเปลี่ยนคำเตือนเป็นการปฏิเสธการบันทึก เพราะร้านอาจชี้ไปหน้าที่จะเพิ่มภายหลัง
- **negative control:** ลบ `/search` ออกจาก `STATIC_PATHS` → เทส “accepts the storefront routes” แดง; เปลี่ยน route ให้ตอบ 400 เมื่อ `CTA_DESTINATION_UNKNOWN` → เทส “stays a warning” แดง

## Approved storefront typography (Playpen Sans Thai + Anuphan, 2026-12-03) — `tests/typography-integration.test.ts`

- **enforce อะไร:** แพ็กเกจ `typography/production-v1` ต้องถูกใช้แบบ self-hosted ครบและครั้งเดียว: `@font-face`  font family ละหนึ่งตัว (Playpen 600–700, Anuphan 400–700) ด้วย `font-display: swap` ไฟล์ woff2 ใน `public/brand/fonts/nk2/v1/` ต้องตรง sha256 ของแพ็กเกจ และต้องมี SIL OFL ทั้งสองฉบับอยู่ข้างไฟล์ · **ขอบเขต:** `.nk-type` อยู่บน shell ของหน้าร้าน (main/navbar/drawer/announcement) เท่านั้น ห้ามอยู่บน `<body>` หรือ tree ของ `/management` — แอดมินยังใช้ Mitr + Noto Sans Thai Looped · **บทบาทตัวอักษร:** hero lead / step / category / CTA เป็น Playpen, product name / price / body เป็น Anuphan (Playpen ไม่มี ฿ จึง fall through ไป Anuphan) · **สี CTA:** golden-orange `#ffb648→#f79a2b→#ef8a18` ตัวอักษร `#421f17` (hover `#ffc45a→#faaa38→#f39722`) สำหรับช้อป/โปรโมชัน และ strawberry-pink `#f2557d` ตัวอักษร `#381b14` (hover `#fb6d91`) สำหรับปุ่มซื้อ
- **อยู่ไฟล์ไหน:** `src/app/nk-typography.css`, `src/app/layout.tsx`, `public/brand/fonts/nk2/v1/`, `src/components/layout/FacebookLayout.tsx`, `FacebookNavbar.tsx`, `FacebookSidebar.tsx`, `src/components/home/HeroStage.tsx`, `StepsSection.tsx`, `CategoryShowcase.tsx`, `PromoBanner.tsx`, `AnnouncementBar.tsx`, `src/components/product/ProductCard.tsx`
- **รันยังไง:** `npx vitest run tests/typography-integration.test.ts`
- **แก้อย่างไรเมื่อแดง:** ถ้าอัปเดตไฟล์ฟอนต์ ต้องมาจากแพ็กเกจที่อนุมัติเท่านั้น แล้วอัปเดต `PACKAGE_DIGESTS` พร้อมกัน; ห้ามเพิ่ม `@font-face` ซ้ำหรือ preload คนละ URL กับที่ face ใช้; ห้ามใส่ `.nk-type` บน `<body>` เพื่อให้ครอบทุกหน้า — ให้เพิ่มบน shell ของหน้าร้านแทน
- **negative control:** เปลี่ยน sha256 ในเทสให้ไม่ตรงไฟล์ → A แดง; ลบ `licenses/anuphan-OFL.txt` → B แดง; ใส่ `nk-type` บน `<body>` → C แดง; ให้ `.nk-t-price` ใช้ `--nk-font-display` → D แดง; เปลี่ยนสีปุ่มซื้อกลับเป็น `#ffffff` → E แดง

## การ์ดหมวดหมู่แคบ — คอลัมน์ข้อความสดต้องไม่ถูกภาพประกอบวาดทับ (6 ธ.ค. 2569) — `tests/category-card-collision.test.ts`

- **enforce อะไร:** Codex วัดได้ว่าจำนวนสินค้าของการ์ด Tools ถูกมาสคอตวาดทับที่ 320 และ 360px (วัดจาก alpha channel ของภาพเอง: 472 px² ที่ 320px, 186 px² ที่ 390px) เพราะการ์ดนี้เป็นใบเดียวที่ขนาดภาพอิงความสูง (`width: auto`) · การ์ด paint-only จึงประกาศสัญญาสองคอลัมน์เหมือนการ์ดอื่น: `--nk-cat-art-col` คือคอลัมน์ภาพประกอบ และ `.nk-cat-copy` กว้าง `calc(100% - var(--nk-cat-art-col))` จึงจบก่อนภาพเสมอ · ภาพใช้ `width: var(--nk-cat-art-col)` + `max-height: 100%` (ไม่มีทางโตทับ) · ใต้ 768px ใช้ภาพแนวตั้ง `cat-02-productivity-mobile-art-only` และภาพแนวนอนถูกซ่อน · จำนวนสินค้าใช้ `white-space: normal` (ตัดบรรทัดแทนการลดขนาด/ล้น) นามหมวดใช้ `overflow-wrap: anywhere` · **ปฏิทินถูกวาดครั้งเดียว**: ชุดภาพ paint-only มีปฏิทินอยู่แล้ว การ์ดจึงไม่เรนเดอร์ `cat-02-productivity-motif` อีก (นั่นคือปฏิทินซ้อนที่เห็นบนการ์ดแคบ) · สัญญาผูกกับ **กลุ่ม** ไม่ใช่ slug `tools` หมวดที่ถูกแจกคอมโพสิชันนี้ในอนาคตจึงได้รับการป้องกันเดียวกัน · ครึ่งแรกของไฟล์เทสต์เรนเดอร์ `CategoryShowcase` จริงด้วยชื่อไทยสั้น/ยาว จำนวน 1–2 หลัก และ slug ที่ไม่รู้จัก
- **อยู่ไฟล์ไหน:** `src/app/globals.css` (บล็อก "paint-only category cards"), `src/components/home/CategoryShowcase.tsx` (`GROUP_ART.productivity`, `artMobile`), `src/lib/data.ts` (ตัวอ่านหมวดหมู่), `e2e/category-card-collision.spec.ts` (พิกเซลจริงบนเบราว์เซอร์)
- **รันยังไง:** `npx vitest run tests/category-card-collision.test.ts` และ `npx playwright test e2e/category-card-collision.spec.ts` (320/360/390/430 × 2 ธีม บนโปรเจกต์ chromium)
- **แก้อย่างไรเมื่อแดง:** ห้ามแก้ด้วยการย่อตัวอักษรหรือ `text-overflow: ellipsis` — ให้ปรับ `--nk-cat-art-col` หรือเลื่อนภาพเข้าในคอลัมน์; ห้ามใส่ `background` ทึบหลังข้อความเพื่อบังภาพ; ถ้าเปลี่ยนชุดภาพ ต้องมาจากแพ็กเกจที่อนุมัติและคง `art` + `artMobile` ให้ครบ
- **negative control:** คืน `width: auto; height: 96%` ให้ `.nk-cat-paint .nk-cat-art` ในบล็อกมือถือ → เทสต์ CSS แดง; ใส่ `white-space: nowrap` กลับ → แดง; ใส่ `motif` คืนใน `GROUP_ART.productivity` → เทสต์ "one calendar, one layer" แดง; ลบ `artMobile` → เทสต์ภาพแนวตั้งแดง

## Movie Night surface parity (NK 2.0, 2026-12-04) — `tests/theme-parity-movie-night.test.ts`

- **enforce อะไร:** คอมโพสิชัน NK 2.0 ที่อนุมัติในรอบ 699 ถูกทำในโหมด Cozy Day เดียว — พื้นผิวครีมจำนวนหนึ่งเป็นค่า literal จึงค้างเป็นครีมขณะที่โทเคนหมึกพลิกเป็นโหมดกลางคืน (หัวเว็บ 1.27:1, ชื่อสินค้า 1.08:1, ตัวอักษรหัวข้อบนพื้นโกโก้ ~1.1:1) เทสนี้ปักหมุด **คู่กลางคืน** ทีละคู่: M1 header `[data-theme='dark'] [data-nav-surface='stage']` ต้องอ่าน `var(--bg-nav)` ไม่ใช่ hex ใหม่ · M2 `.nk-heading-art` ต้องมี filter กลางคืน (GT-03/04/09/10 เป็น SVG สีเดียว `#36170e` มงกุฎทองเป็นงานศิลป์แยกและไม่ถูกกรอง) · M3 step card + `.step-hill` · M4 `.product-stage` / `.product-title` / `.product-sub` / `.product-wish` · M5 `.nk-faq-card` ต้องใช้ขั้นโกโก้เดียวกับกา์ดอื่น · M6 `[data-theme='dark'] .nk-type` ต้องประกาศ `--nk-text-primary/secondary/price` และ **ห้าม** ประกาศ `--nk-text-promo` (ประโยคโปรโมชันอยู่บนแถบสีชมพูที่อนุมัติทั้งสองธีม) · M7 `.nk-hero-trust-desc` ต้องเป็น `display: block` ไม่มี `-webkit-line-clamp` และแถบต้องเป็นคอลัมน์เดียวบนมือถือ (ข้อมูลธุรกิจห้ามหายเพราะการตัดบรรทัด)
- **อยู่ไฟล์ไหน:** `src/app/globals.css`, `src/app/nk-typography.css`, `src/components/product/ProductCard.tsx`, `src/components/home/FAQAccordion.tsx`, `src/components/home/MobileBottomNav.tsx`
- **รันยังไง:** `npx vitest run tests/theme-parity-movie-night.test.ts`
- **แก้อย่างไรเมื่อแดง:** ถ้าเพิ่มพื้นผิวใหม่ที่ถือข้อความ ให้เพิ่มคู่ `[data-theme='dark']` ในบล็อก “MOVIE NIGHT SURFACES” ของ `globals.css` และเพิ่ม gate ที่นี่ — ห้ามแก้ด้วยการใส่ `text-white` ใน JSX เพราะจะพังโหมดสว่าง; ถ้าต้องเปลี่ยนสีหัวข้อ ให้แก้ที่ `.nk-heading-art` ไม่ใช่แก้ไฟล์ SVG ที่อนุมัติแล้ว
- **negative control:** ลบบล็อก `[data-theme='dark'] [data-nav-surface='stage']` → M1 แดง; ลบ `.nk-heading-art` filter → M2 แดง; คืน `-webkit-line-clamp: 2` ให้ `.nk-hero-trust-desc` → M7 แดง; เพิ่ม `--nk-text-promo` ในบล็อกกลางคืน → M6 แดง

## สิทธิ์ตามบทบาทที่ live (7 ธ.ค. 2569) — `tests/admin-live-permissions.test.ts`

ลูกค้าแจ้ง (PDF หน้า 21): บัญชีที่แสดงว่า **Super Admin** กลับใช้งานบางอย่างไม่ได้ / สิทธิ์ที่เห็นกับที่ทำได้ไม่ตรงกัน — ตรวจแล้วไม่ใช่การจงใจลดสิทธิ์ และไม่ได้แก้ด้วยการเปิดประตูให้กว้างขึ้น

ต้นเหตุคือ token แอดมินพก `perms` ที่ snapshot ไว้ตอนล็อกอิน ขณะที่เมนูและป้ายบทบาทอ่าน **role สด** จากฐานข้อมูล ดังนั้นเมื่อ permission map เปลี่ยน (เพิ่มสิทธิ์ในรุ่นใหม่ หรือลดสิทธิ์ของบทบาท) ทั้งสองฝั่งจะขัดกันจนกว่า access token อายุ 15 นาทีจะหมด — ป้ายบอก Super Admin แต่ API ตอบ 403 หรือกลับกัน

`verifyAdminJwt` อ่านแถว `AdminUser` อยู่แล้วเพื่อตัดบัญชีที่ถูกปิด/ลดบทบาท/ต้องเปลี่ยนรหัส เทสนี้ปักครึ่งที่เหลือ: ชุดสิทธิ์ที่ใช้จริงต้องมาจาก role ในแถวนั้น

| ตัว | บังคับว่า |
|---|---|
| AUTH05-1 | token ที่ mint ก่อนมีสิทธิ์ใหม่ (perms ว่าง) ของ support_agent ยังเปิด `tickets:read` ได้หลังตรวจ — เพราะ role สดมีสิทธิ์นั้น |
| AUTH05-2 | สิทธิ์ที่ role ไม่มี ที่ role ไม่มี ถูกปฏิเสธ (`settings:write` = false) — ไม่ได้กลายเป็น super admin |
| AUTH05-3 | token ที่ mint ตอนเป็น super_admin แล้วถูก demote ต้องตายทั้งใบ (role ไม่ตรง = null) และสิทธิ์เดิมไม่รอด |
| AUTH05-4 | บัญชีที่ต้องเปลี่ยนรหัสยังได้ perms ว่างเหมือนเดิม |

- **อยู่ไฟล์ไหน:** `src/lib/jwt.ts`
- **รันยังไง:** `npx vitest run tests/admin-live-permissions.test.ts`
- **แก้อย่างไรเมื่อแดง:** ห้ามแก้ด้วยการเชื่อ `payload.perms` อีก — ต้องอ่าน role จาก DB แล้ว map ผ่าน `ROLE_PERMISSIONS` ทุกครั้ง

---

## Admin 3.0 workspace model — `tests/admin-3-workspaces.test.ts` (2026-12-11)

- **enforce อะไร:** เมนู Admin 3.0 เปลี่ยนจาก 7 หมวดเป็น 8 workspace แต่ต้องไม่ทำให้ความสามารถเดิมหายไป. เทสต์นี้เดินดูกว่า `page.tsx` ทุกไฟล์ใต้ `src/app/management` ปรากฏเป็น destination (ยกเว้น `/management` ประตูทางเข้า, `login` และ `dev-seed` ที่ 404 ในโปรดักชันโดยตั้งใจ), ตรวจว่า permission ที่ประกาศมีจริงใน registry และ super_admin ถือครบ, ตรวจว่า pruning ตามบทบาทใช้ `ROLE_PERMISSIONS` ไม่ใช่ permission ของ workspace, และตรวจ active state / breadcrumb / menu search ว่าค้นไม่เจอหน้าที่บทบาทนั้นเปิดไม่ได้
- **อยู่ไฟล์ไหน:** `tests/admin-3-workspaces.test.ts`; โมเดลจริงอยู่ที่ `src/lib/adminWorkspaces.ts`; ตัวเรนเดอร์คือ `src/components/admin3/*`
- **รันยังไง:** `npx vitest run tests/admin-3-workspaces.test.ts`
- **แก้อย่างไรเมื่อแดง:** ถ้าแดงเพราะมีหน้าใหม่ที่ยังไม่อยู่ในโมเดล ให้เพิ่ม destination ไม่ใช่แก้เทสต์; ถ้าแดงเพราะ permission ไม่ตรง ให้แก้ `ROLE_PERMISSIONS` หรือ map ของ route ไม่ใช่ผ่อน assertion. การซ่อนเมนูไม่ใช่ authorization boundary — `ROUTE_PERMISSIONS` + `rbac.ts` ยังเป็นด่านจริง.
- **negative control:** ลบ destination `/management/inventory` ออกจากโมเดล → "covers every admin page" แดง; ใส่ permission ที่ไม่มีใน registry → "only declares permissions that exist" แดง.

### Admin 3.0 — authenticated run (Phase 01.1, 2026-12-10)

- **enforce อะไร:** ตัวเชลล์จริงต้องทำงานกับบัญชีจริง ไม่ใช่แค่ HTTP 200 แบบไม่ล็อกอิน — ล็อกอินอีเมล+รหัสผ่าน+TOTP, เชลล์ขึ้นครบ 8 workspace, หน้าจอเดิมเข้าได้, deep link เปิดตรงได้, บทบาทที่จำกัดเห็นเมนูน้อยลงจริงและโดน 403 จากเซิร์ฟเวอร์, ออกจากระบบแล้ว deep link เด้งกลับหน้า login, และหน้าร้านไม่ติดเชลล์แอดมิน
- **อยู่ไฟล์ไหน:** `docs/admin-3/tools/verify-auth.mjs`; ผลรันและภาพอยู่ที่ `docs/admin-3/evidence/auth/` (`results.json`)
- **รันยังไง:** ต้องมีฐานข้อมูล local + บัญชีสังเคราะห์ (`scripts/create-admin.ts`) + `next dev -p 3103` แล้ว `node docs/admin-3/tools/verify-auth.mjs`
- **ผลล่าสุด:** 21/21 ผ่าน, 0 page error — `super_admin` 8 workspace, `finance_viewer` 3 workspace, `/api/v1/admin/staff` 200 vs 403
- **ข้อจำกัด:** ไม่ได้ทดสอบหมดอายุเซสชัน/refresh, การ enroll 2FA ของบัญชีใหม่, และการที่ข้อความสนับสนุน "เข้ามาใหม่" (ทดสอบแค่อ่าน endpoint + ตัวเลขบนกระดิ่ง)

---

## Corrective Update 01 — `tests/maintenance-authorization.test.ts`, `tests/payment-evidence.test.ts`, `tests/financial-provenance.test.ts`, `tests/finance-ledger-evidence.test.ts`, `tests/latest-request.test.ts`, `tests/monetary-precision.test.ts`, `tests/money-capability-policy.test.ts` (2026-12-14)

- **enforce อะไร:** ① งาน maintenance ภายในที่เปลี่ยนสถานะต้องแยก "ผู้เรียกตามกำหนดเวลา" (`NK_CRON_SECRET`) ออกจาก "ผู้ดูแลที่ลงมือเอง" ซึ่งต้องมี capability ของ operation นั้นจริง — JWT ที่ยังไม่หมดอายุเพียงอย่างเดียวไม่พอ, บทบาทที่จำกัดได้ 403 และบัญชีที่ต้องเปลี่ยนรหัสผ่านได้ `PASSWORD_CHANGE_REQUIRED` · ② การเงินใช้ตัวแยกหลักฐานเดียวร่วมกันทั้ง summary, ledger และ dashboard — attempt ที่ failed/pending ไม่ใช่เงิน, การยืนยันโดยแอดมินไม่สืบทอดสถานะผู้ให้บริการ, `slipVerifiedRef` เป็นเพียงตัวกันซ้ำ ไม่ใช่หลักฐาน, ข้อมูลเก่าที่อ่านหลักฐานไม่ได้ถูกติดป้าย `unverified_historical` · ③ Dashboard/Finance ใช้ newest-request-wins จึงไม่มีคำตอบเก่าหรือ error เก่าเขียนทับช่วงเวลาที่เลือกใหม่ · ④ ปรับเครดิตกระเป๋าที่มีทศนิยมเกินสองตำแหน่งถูกปฏิเสธก่อนเขียน (`INVALID_PRECISION`) ไม่กลายเป็นรายการศูนย์บาท · ⑤ สิทธิ์การเงินแยกจากสิทธิ์แก้ลูกค้า: `customers:credit` (super_admin เท่านั้น) และ `topups:approve` + `topups:read` (super_admin + order_manager ตามนโยบายเจ้าของ 2026-12-14) — ปุ่มที่ซ่อนต้องตรงกับ 403 ของ route จริง
- **อยู่ไฟล์ไหน:** `src/lib/internalMaintenance.ts`, `src/lib/payment/evidence.ts`, `src/lib/latestRequest.ts`; suites: `tests/maintenance-authorization.test.ts`, `tests/payment-evidence.test.ts`, `tests/financial-provenance.test.ts`, `tests/finance-ledger-evidence.test.ts`, `tests/latest-request.test.ts`, `tests/monetary-precision.test.ts`, `tests/money-capability-policy.test.ts`
- **รันยังไง:** `npx vitest run tests/maintenance-authorization.test.ts tests/payment-evidence.test.ts tests/financial-provenance.test.ts tests/finance-ledger-evidence.test.ts tests/latest-request.test.ts tests/monetary-precision.test.ts tests/money-capability-policy.test.ts`
- **แก้อย่างไรเมื่อแดง:** แก้ที่ตัวแยกหลักฐานหรือ capability map ไม่ใช่ผ่อน assertion หรือใส่ค่าพิเศษในเทสต์; การซ่อนปุ่มเป็นเพียงการแสดงผล — ด่านจริงคือ `checkPermission` ใน route
- **negative control:** ให้ route maintenance ยอมรับ JWT ที่ไม่มี capability → M5 แดง; ให้ `classifyOrderPayment` นับ attempt ที่ `failed` → E2/P1 แดง; เปลี่ยนการอนุมัติ top-up ให้เขียน `slipVerifiedBy` เป็นค่า provider → E4/P4 แดง
- **DB-backed proof (ต้องมี MariaDB loopback):** suite ใน `tests/db/` — financial-evidence-consistency ยืนยัน summary = ledger = dashboard บน engine จริง; รันคู่กับ financial-classification, payment-invariants, verified-slip-claim, slip-attempt-race ด้วย `DATABASE_URL` ชี้ฐานข้อมูลแยก และ financial-concurrency กับเซิร์ฟเวอร์ local (`NK_TEST_BASE_URL`) สำหรับ wallet idempotency / refund / fulfilment

## Search and Feature Simplification S1 (15 ธ.ค. 2569) — `tests/search-simplification-s1.test.ts`

- **enforce อะไร:** ① คำค้นหาเพิ่มเติม (`ProductAlias`) ต้องผ่านการตรวจรูปแบบ (NFC, ตัดช่องว่างซ้ำ, ปฏิเสธอักขระควบคุม/ค่าว่าง/ยาวเกิน 191), เทียบซ้ำแบบไม่สนตัวพิมพ์ และถูกจัดอันดับด้วยเอนจินเดียวกับผลค้นหาและคำแนะนำ รวมถึงรายการที่ไม่ได้อยู่ในแผนที่ทับศัพท์พื้นฐาน · ② หน้าตั้งค่าการชำระเงินแสดงสถานะที่ใช้งานจริงเท่านั้น (โอนเงิน/สลิปต้องเปิด + มีชื่อและเลขบัญชี, Opn/Omise อ่านจาก environment, Slip2Go/SlipOK, กระเป๋าเงิน) และห้ามมีค่าความลับหรือเลขบัญชีเต็มใน response · ③ ของที่ซ่อน/ลบต้องไม่แตะข้อมูลเดิม: แท็กซ่อนจากเมนูหลักและหน้าแก้ไขสินค้าแต่ตัวกรองอยู่ในตัวกรองเพิ่มเติมและไม่ส่ง `tagIds` ตอนแก้ไข, สวิตช์อีเมล 4 ตัวและ Report card 4 ใบที่ไม่มี endpoint ถูกซ่อน, Reviews/Facebook ถูกซ่อนแต่ route/ข้อมูลเดิมยังอยู่, `/dev/*` ตอบ 404 ใน production
- **อยู่ไฟล์ไหน:** `src/lib/search/aliasInput.ts`, `src/app/api/v1/admin/search-aliases/**`, `src/app/management/search-aliases/page.tsx`, `src/lib/payment/capability.ts`, `src/app/management/settings/sections/{PaymentSettings,EmailSettings,StoreSettings}.tsx`, `src/app/management/reports/page.tsx`, `src/app/account/layout.tsx`, `src/app/dev/layout.tsx`, `src/lib/{adminNav,adminWorkspaces}.ts`, `src/app/management/products/page.tsx`
- **รันยังไง:** `npx vitest run tests/search-simplification-s1.test.ts`
- **แก้อย่างไรเมื่อแดง:** แก้ที่กฎ/enforcement จริงหรืออัปเดตเทสต์พร้อมเหตุผลการเปลี่ยนผลิตภัณฑ์; ห้ามผ่อนการตรวจความลับหรือ reintroduce ปุ่มที่ไม่มีผล; ห้ามใส่ `tagIds` กลับในฟอร์มแก้ไขสินค้า (การบันทึกที่ไม่ส่ง `tagIds` คือสิ่งที่ทำให้แท็กเดิมไม่ถูกล้าง)
- **negative control:** ใส่ `tagIds: selectedTagIds` กลับใน `ProductSettings`/products editor → เทสต์แท็กแดง; ใส่ `disabled={!supported}` หรือการ์ด revenue กลับ → เทสต์รายงานแดง; ใส่ `EMAIL_TEMPLATES` กลับ → เทสต์อีเมลแดง; ใส่ `facebook` ลงฟอร์มร้าน → เทสต์ร้านแดง
