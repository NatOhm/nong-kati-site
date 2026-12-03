# Catalogue service marks

Verified product artwork used by the product cards, integrated 2026-12-03 from
Codex's `Nong-Kati-Catalogue-Artwork` package (`product-mapping.csv`,
`asset-manifest.csv`). Square, whole-tile exports; rendered `object-contain`.

| File | Service key | Package source | Status |
| --- | --- | --- | --- |
| `netflix-90.webp` | `netflix` | `web/product/netflix-90.webp` | Existing project fixture |
| `spotify-90.webp` | `spotify` | `web/product/spotify-90.webp` | Existing project fixture |
| `youtube-82.webp` | `youtube` | `web/product/youtube-82.webp` | Existing project fixture |
| `iqiyi-86.webp` | `iqiyi` | `web/product/iqiyi-86.webp` | Existing project fixture |
| `disney-plus-hotstar-256.webp` | `disney-plus-hotstar` | `web/product/disney-plus-hotstar-256.webp` | Sourced from the AIS business guide (PDF page 2, embedded image xref 22) |

The four fixtures came from `tmp/product-frames-review/icons.json` (lossless
WebP at native resolution). Codex's handoff asks the owner to confirm
publishing rights for them, and the Disney+ Hotstar tile comes from an
authorized distributor publication — public availability does not establish
the store's own publishing rights, so both are pending owner confirmation
before go-live.

Not integrated (no verified mark, or seasonal art only): HBO GO, VIU, Apple
Music, Prime Video, WeTV, Bilibili, Youku. They keep the approved category
illustration fallback. See `src/lib/catalogueArtwork.ts`.

No image here was redrawn, recoloured, tilted or cropped.
