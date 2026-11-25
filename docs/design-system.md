# Nong-Kati Design System — v2 (Clay)

> **สถานะ: source of truth** (ตั้งแต่ 26 ก.ย. 2569)
> เอกสารก่อนหน้า (04-design-system.md ฉบับ ink-navy `#0D1424` / amber แบบ dark-first)
> **เลิกใช้แล้ว** — ผลิตภัณฑ์จริงถูกสร้างและขัดเงาบนระบบ clay/peach มาตลอด
> (ผ่าน contrast/touch-target gate ใน Playwright) จึงขึ้นทะเบียนระบบนี้เป็นทางการ
> ตามการตัดสินใจของเจ้าของร้าน การแก้ค่าใด ๆ ต้องแก้ที่ `src/styles/tokens.css` > **พร้อมเอกสารนี้** ใน commit เดียวกัน

แนวคิด: น้องแฮมสเตอร์ดินน้ำมัน (clay) — อบอุ่น มีมิติ เป็นมิตร แต่คุมระเบียบด้วย
token เดียวกันทั้งแอป ทั้ง light (default) และ dark cocoa

---

## 1. โทนสีหลัก (Primitive)

### Clay ramp — พื้น/เส้น/ตัวอักษร cocoa

| token    | hex       | ใช้                              |
| -------- | --------- | -------------------------------- |
| clay-50  | `#fafaf9` | ขาวอุ่น (surface)                |
| clay-100 | `#fdf8ee` | ครีมอ่อน                         |
| clay-200 | `#f5ebd8` | เส้นบาง                          |
| clay-300 | `#eadcc3` | เส้น default                     |
| clay-400 | `#d9c4a5` | เส้นเข้ม                         |
| clay-700 | `#8c6d46` | ตัวอักษรรอง/muted (4.5:1 บนครีม) |
| clay-900 | `#4e3820` | ตัวอักษรหลัก                     |
| clay-950 | `#3a2a18` | พื้น dark mode                   |

### Peach/Butterscotch ramp — สีแบรนด์

| token     | hex       | ใช้                          |
| --------- | --------- | ---------------------------- |
| peach-50  | `#fff7ed` | พื้นหน้าเว็บ (cream)         |
| peach-100 | `#ffedd5` | พื้นไฮไลต์                   |
| peach-300 | `#fdba74` | เส้นแบรนด์                   |
| peach-500 | `#f97316` | ปุ่มหลัก (ตัวอักษรขาว)       |
| peach-700 | `#c2410c` | ลิงก์/ไอคอนแบรนด์บนพื้นสว่าง |
| peach-800 | `#9a3412` | หัวข้อเน้น (4.5:1+)          |

### สีอื่น (ใช้เป็นสถานะ/หมวดหมู่เท่านั้น)

coral (error — `#b8404b` ขึ้นไปบนพื้นสว่าง), jade (success — `#0a5c30` ขึ้นไป),
sapphire (info), topaz/fawn (warning) — **ค่าที่ต่ำกว่า 4.5:1 ห้ามใช้เป็นตัวอักษร**
บนพื้นสว่าง (เช่น jade-500/coral-500 ใช้ได้เฉพาะไอคอนขนาดใหญ่/พื้นหลัง chip)

## 2. Semantic tokens (แสดงคู่ light/dark)

| token                  | Light      | Dark         |
| ---------------------- | ---------- | ------------ |
| bg-base                | peach-50   | clay-950     |
| bg-surface             | warm-white | clay-900     |
| bg-nav                 | `#fdebd3`  | clay-900     |
| bg-brand               | peach-500  | peach-400    |
| bg-brand-subtle        | peach-100  | `#5c4426`    |
| fg-primary             | clay-900   | clay-100     |
| fg-muted / placeholder | clay-700   | clay-400/500 |
| fg-brand               | peach-700  | peach-200    |
| border-default         | clay-300   | clay-700     |
| bg-footer              | clay-950 `#3a2a18` | bg-sunken `#2c1e12` |
| fg-footer              | clay-100 (13.0:1)  | clay-100 (15.2:1)   |
| fg-footer-muted        | clay-300 (10.2:1)  | clay-400 (9.5:1)    |
| border-footer          | clay-800   | clay-700     |
| --texture-dot (ลายจุด) | peach-300 @ 32% | peach-400 @ 8% |

**ลายจุด (polka texture) ไม่ใช่สีพื้น:** `.polka` วางทับบน `bg-*` ของ element
เดียวกันเสมอ (`bg-coral-100`, `bg-peach-50`, `bg-surface`) — ห้ามตั้ง `background-color`
ในตัว utility เพราะ contrast scanner ไล่ตาม chain ของ `background-color` และจะทับพื้น
ของ promo band เงียบ ๆ ขนาดจุดคือ **2px radius** (ไม่ใช่ diameter → จุด 4px) บน **12px gap**
เท่ากันทั้งสองธีม เปลี่ยนเฉพาะค่า alpha ซึ่งคำนวณให้ composite อยู่ที่ **1.14–1.20:1**
บนพื้นหลักของธีมนั้น (peach-300 @ 22% เดิมได้ 1.10:1 จึงอ่านเป็นเม็ดกระดาษ ไม่ใช่ลายจุด)

กติกา: ห้าม hardcode hex ใน component — อ้าง semantic token
(`bg-surface`, `text-fg-muted`, `border-line`) ผ่าน Tailwind ที่ map ไว้แล้ว

## 3. Typography

- Display: **Mitr** (`--font-display`) — หัวข้อ
- UI: **Noto Sans Thai Looped** (`--font-ui`) — เนื้อความ
- Scale: 12/14/16/18/20/24/30/36px (text-xs → text-3xl)
- H1 หน้า: 20px mobile / 24–28px desktop, weight 700 — **หนึ่ง H1 ต่อหน้า** (มี e2e gate)
- ไทย: เปิด `word-break: break-word` + ห้าม hyphen (`.text-thai`)

## 4. Spacing / Radius / Elevation

**สัดส่วนการใช้งาน (70/20/10)** — 70% สะอาดแบบ commerce UI, 20% พื้น clay
(การ์ด/ปุ่ม/ช่องกรอก), 10% บุคลิกแฮมสเตอร์ — ก่อนเพิ่มของตกแต่งใหม่ ให้แก้ปัญหา
การใช้งานจริงก่อนเสมอ

**Elevation 3 ระดับ (บังคับ):**

| ระดับ  | token            | ใช้กับ                                 |
| ------ | ---------------- | -------------------------------------- |
| subtle | `shadow-clay-xs` | แถว, chip, tile พักตัว                 |
| raised | `shadow-clay-sm` | การ์ด, product tile, input, sticky bar |
| modal  | `shadow-clay-lg` | drawer, dialog, popover เท่านั้น       |

ห้ามใช้ Tailwind `shadow-lg`/`shadow-xl` (เทาเย็น หลุดพาเลตต์) — เงาอื่นที่อนุญาต
มีเพียง `shadow-clay-brand` (CTA hero/ปุ่มลอย) `shadow-clay-press` (สถานะกด)
และ **`shadow-clay` (น้ำหนักกลาง) เฉพาะแผงหมวดหมู่ (categories panel) และ `AppTile`**
— สองพื้นนี้เป็น clay หนาแน่นที่ต้องการมิติมากกว่า `clay-sm` แต่ไม่ถึง `clay-lg`
(modal-only) ตาม `docs/spec/nk-00-foundation.md` §6; ที่อื่นยังใช้สามระดับเดิม
หน้า checkout/payment ใช้ระดับ raised ลงไป พื้นเรียบ เส้นบาง เพื่อ
สื่อความปลอดภัย

- Spacing base 4px (space-1 … space-32) — ห้ามค่าอื่นที่ไม่ได้มาจาก scale
- Radius: md 8px (input) / xl 16px (การ์ด) / 2xl 20px (การ์ดใหญ่) / full (ปุ่มยา)
- Elevation 3 ระดับแบบ clay (inset สว่าง + drop โค้งลง):
  `shadow-clay-sm` → `shadow-clay` → `shadow-clay-lg` + `shadow-clay-press` (สถานะกด)

## 5. Motion

- interactive 180ms / page entry 240ms / deliberate 450ms (drawer)
- easing: `ease-out-quart` ทั่วไป, `ease-spring` เฉพาะจุดเน้น
- เคารพ `prefers-reduced-motion` เสมอ (มี global guard)

## 6. การเข้าถึง (บังคับด้วย Playwright gate)

- Contrast ตัวอักษร ≥ 4.5:1 ทุกหน้าทั้งสองธีม (`e2e/contrast.spec.ts`)
- Touch target ≥ 44×44px (`e2e/touch-targets.spec.ts`)
- Landmark: 1 main + skip link + H1 ต่อหน้า (`e2e/landmarks.spec.ts`)
- Dialog: focus ไปตัว dialog, Tab ค้างใน, Escape ปิด, ล็อก scroll, คืน focus
- Disclosure (FAQ): `aria-expanded` + `aria-controls` + เนื้อหายุบใช้ `hidden`
- Error ฟอร์ม: `role="alert"` + `aria-invalid` + `aria-describedby` เสมอ
- Focus ring: `shadow-focus-ring` (2px พื้น + 4px แบรนด์)

## 7. มาสคอตแฮมสเตอร์ (บทบาทตามสถานการณ์)

หนึ่งตัวละสถานการณ์ ไม่วางคู่ทุกหัวข้อ/ปุ่ล/เมนู — artwork สินค้าต้องเด่นกว่าตัวละครเสมอ:

| สถานการณ์                | ตัวละคร               | ที่ใช้อยู่                                                                                      |
| ------------------------ | --------------------- | ----------------------------------------------------------------------------------------------- |
| ค้นหาแล้วว่าง/ไม่เจอ     | จับสัมผัส (sniff)     | `mascot-sniff` ใน /search และหน้าค้นหา                                                          |
| ตะกร้าว่าง               | โค้งคำนับ/โบกมือ      | `mascot-wave` (EmptyCart + checkout ตะกร้าว่าง)                                                 |
| ชำระเงินสำเร็จ           | ฉลอง (ยกแขน+คอนเฟตตี) | `HamsterCelebrating` บนหน้ายืนยันเมื่อ `completed` + keyframe `mascot-celebrate` เด้งครั้งเดียว |
| 404                      | หลับ                  | `HamsterSleeping` ใน not-found.tsx                                                              |
| error แก้ได้ (retry ได้) | กังวล                 | `HamsterWorried` ในหน้า /search ตอน DB ล่ม                                                      |
| error ร้ายแรง            | หลับ                  | `HamsterSleeping` ใน error.tsx                                                                  |
| คำแนะนำ onboarding       | ผู้ช่วย               | ใช้ข้อความแนะนำสั้นพร้อมไอคอน ยังไม่ใส่ตัวละคร                                                  |

กติกา motion ของมาสคอต: 150–300ms ต่อ reaction (เด้งฉลอง 900ms ครั้งเดียวเป็น
ข้อยกเว้นเชิงพิธีกรรม) — และทุก animation ถูกปิดโดย guard
`prefers-reduced-motion` ทั้งไซต์อัตโนมัติ

## 8. ประวัติการแก้

- **v2.3 (2569-11-25)** — ปรับความเข้มของ clay และลายจุดตามรีวิวภาพ (ค่า token ไม่เปลี่ยนชื่อ/ไม่เปลี่ยนระดับ elevation):
  (1) inset ไฮไลต์ขาวของ `shadow-clay-*` ลดจาก 0.9–1.0 เป็น **0.45–0.6** — การ์ดเคยเงาสว่างจนดูเป็นพลาสติก;
  (2) `.clay-card` เลิกเขียนสูตรเงาซ้ำเอง ใช้ `var(--shadow-clay-sm)` (สาเหตุที่การ์ดสถิติยังเงาหนักหลัง token ถูกลดรอบก่อน);
  (3) `--texture-dot` คงค่าเดิมตาม nk-00 §7.1 แต่ hero ใช้ `PolkaBackdrop` ที่ **opacity 50%** — ลายจุดเคยแข่งกับหัวข้อ;
  (4) dark: `--bg-surface` `#46321c` → **`#4c3722`** ให้พื้นการ์ดแยกจาก base จริง และ chip ของ `TrustBadges`
  มีคู่ dark (`bg-*-500/20` + `text-*-200/300`) แทนพื้นเกือบขาว ซึ่งอ่านเป็นวงแหวนขาวเรืองแสงบน clay-950
- **v2.2 (2569-11-22)** — เพิ่มชุด token พื้น footer อบอุ่นน้ำตาลเข้ม
  (`bg-footer`/`fg-footer`/`fg-footer-muted`/`border-footer`, ผูกเป็น `bg-footer`,
  `text-footer`, `text-footer-muted`, `border-footer`) และชุดลายจุด
  (`--texture-dot` + geometry 2px radius / 12px gap, ค่า alpha คำนวณจาก
  composite 1.14–1.20:1); อนุมัติข้อยกเว้น `shadow-clay` สำหรับแผงหมวดหมู่
  และ `AppTile` — ตาม `docs/spec/nk-00-foundation.md` §4 / §7.1
- **v2.1 (2569-09-26)** — เพิ่มบทบาทมาสคอตตามสถานการณ์, elevation 3 ระดับ
  (subtle/raised/modal), checkout แบนลง, สัดส่วน 70/20/10
- **v2 (2569-09-26)** — ยกเลิกทิศทาง ink-navy/amber dark-first จากเอกสาร v1;
  ขึ้นทะเบียนระบบ clay ที่ใช้จริงเป็น source of truth (audit UX #11: drift)
- tokens.css v1.0.0 ยังคงเป็นไฟล์ค่าจริง — เอกสารนี้อธิบายและควบคุมมัน
