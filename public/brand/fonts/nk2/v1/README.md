# NK 2.0 storefront fonts — v1

Self-hosted, byte-identical copies of Codex's approved typography package
(`assets-source/brand/typography/production-v1`, 2026-12-03). Playpen Sans Thai
+ Anuphan supersede the earlier Kodchasan + Anuphan assignment. No file is
fetched from a font CDN, and neither family is loaded twice.

| File | Family / shipped axis | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `playpen-sans-thai-600-700.woff2` | Playpen Sans Thai, `wght 600–700` | 224,012 | `c20c1f75b716999327cc39f5e00bdaaf7f67bea6ae1fb48faeb8b41b29ed3261` |
| `anuphan-400-700.woff2` | Anuphan, `wght 400–700` | 64,788 | `57744c928dbb5bfdd932783f2f5d6b83c74091d71c929d3e99e79b4e25e55ea6` |

Both are SIL Open Font License 1.1; the upstream notices are vendored beside
them in `licenses/`. Upstream sources, immutable URLs, weight axes and shaping
checks are in the package's `asset-manifest.json`, `TYPOGRAPHY.md` and
`verification/shaping.json`.

Playpen Sans Thai has no U+0E3F (฿), so the display stack falls through to
Anuphan for the baht glyph; prices and transactional copy are set in Anuphan
directly.

The faces and the role classes live in `src/app/nk-typography.css`.
