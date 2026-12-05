# Typography comparison — Build 722 → correction candidate

Computed styles read in Chromium at 1440×900, both themes, consent seeded.
Raw audits: `tmp/audit/typography-before.json` (Build 722, port 4200) and
`tmp/audit/typography-after.json` (correction candidate, port 4300).

## Families in use

| Surface | Before (722) | After (candidate) |
| --- | --- | --- |
| `/` | NK Anuphan, NK Playpen Thai | NK Anuphan, NK Playpen Thai |
| `/search` | NK Anuphan | NK Anuphan |
| `/account/login` | Noto Sans Thai Looped | NK Anuphan |
| `/account/codes` | Noto Sans Thai Looped | NK Anuphan |

The approved pairing is Playpen Sans Thai (expressive, 600–700) plus Anuphan
(functional, 400–700). No third family appears anywhere in the storefront.

## Weights in use

| Surface | Before | After |
| --- | --- | --- |
| `/` | 400 / 500 / 600 / 700 / 800 | 400 / 500 / 600 / 700 / 800 |
| `/search` | 400 / 500 / 600 / 700 | 400 / 500 / 600 / 700 |
| `/account/login` | 400 / 500 / 700 | 400 / 500 / 700 |
| `/account/codes` | 400 / 500 / 700 | 400 / 500 / 700 |

800 sat outside the loaded range of both faces, so it could only be faked —
and `font-synthesis: none` painted it as 700 while the declaration named a weight
no file contains. Every 800 is now 700.

## Live text roles (light theme, 1440)

| Element | Sample | Before (722) | After (candidate) |
| --- | --- | --- | --- |
| `p` on `/` | จ่ายง่าย ได้โค้ด   และอีกมาก | NK Playpen Thai · 24px · w700 · lh 37.2px · ls 0.16px | NK Playpen Thai · 24px · w700 · lh 37.2px · ls 0.16px |
| `p` on `/` | เริ่ม ฿ 25 · ส่งโค้ดถึงอีเมล | NK Anuphan · 12px · w500 · lh 16.2px · ls 0.16px | NK Anuphan · 12px · w500 · lh 16.2px · ls 0.16px |
| `a` on `/` | ช้อปเลย | NK Playpen Thai · 17px · w700 · lh 24.65px · ls 0.16px | NK Playpen Thai · 17px · w700 · lh 24.65px · ls 0.16px |
| `span` on `/` | รับประกัน 7 วัน | NK Anuphan · 12px · w600 · lh 15.6px · ls 0.16px | NK Anuphan · 12px · w600 · lh 15.6px · ls 0.16px |
| `span` on `/` | สตรีมมิ่ง | NK Playpen Thai · 19px · w800 · lh 23.75px · ls 0.16px | NK Playpen Thai · 19px · w800 · lh 23.75px · ls 0.16px |
| `h1` on `/account/login` | เข้าสู่ระบบ | Noto Sans Thai Looped · 24px · w700 · lh 31.2px · ls -0.48px | NK Anuphan · 24px · w700 · lh 31.2px · ls -0.48px |
| `button` on `/account/login` | กลับ | Noto Sans Thai Looped · 14px · w400 · lh 21px · ls 0.14px | NK Anuphan · 14px · w400 · lh 21px · ls 0.14px |
| `h1` on `/account/codes` | เข้าสู่ระบบ | Noto Sans Thai Looped · 24px · w700 · lh 31.2px · ls -0.48px | NK Anuphan · 24px · w700 · lh 31.2px · ls -0.48px |

## Baked lettering vs live text

These surfaces are approved artwork, not HTML text, and were not touched:

- Hero headline (GT-01 desktop / mobile paintings)
- Category, featured and FAQ section lettering (GT-03 / GT-04 / GT-09)
- Promo ribbon (GT-08) and farewell lettering (GT-10)
- Shopping-step titles and their card artwork

Each keeps an `sr-only` HTML heading, so the document outline and every screen-reader
label still come from live text.
