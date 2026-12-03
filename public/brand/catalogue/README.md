# Catalogue service marks

Verified product artwork used by the product cards. Two packages, both reviewed
by Codex and integrated unchanged: `Nong-Kati-Catalogue-Artwork`
(2026-12-03, five square marks) and `Nong-Kati-Catalogue-Artwork-Supplement`
(2026-12-03, five publisher cards). Nothing here was redrawn, recoloured,
tilted, cropped or re-encoded.

## Square marks (first package)

Square, whole-tile exports; rendered `object-contain` because each file carries
its own transparent padding.

| File | Service key | Package source | Status |
| --- | --- | --- | --- |
| `netflix-90.webp` | `netflix` | `web/product/netflix-90.webp` | Existing project fixture |
| `spotify-90.webp` | `spotify` | `web/product/spotify-90.webp` | Existing project fixture |
| `youtube-82.webp` | `youtube` | `web/product/youtube-82.webp` | Existing project fixture |
| `iqiyi-86.webp` | `iqiyi` | `web/product/iqiyi-86.webp` | Existing project fixture |
| `disney-plus-hotstar-256.webp` | `disney-plus-hotstar` | `web/product/disney-plus-hotstar-256.webp` | Sourced from the AIS business guide (PDF page 2, embedded image xref 22) |

The four fixtures came from `tmp/product-frames-review/icons.json` (lossless
WebP at native resolution).

## Publisher cards (supplement)

16:9 upright cards, 512 × 288, transparent outer gutter with the square app icon
centred on the canvas. They fill the card's wide media slot with the normal
`object-cover` treatment — they are **not** square marks and must not be given
`object-contain` (see `isCatalogueMark()` in `src/lib/catalogueArtwork.ts`).
Copied byte-identically from the package's `web/` folder; the 768 × 432 masters
and the publisher originals stayed in the package.

| File | Service key | Publisher / source | SHA-256 |
| --- | --- | --- | --- |
| `prime-video-card-512.webp` | `prime-video` | AMZN Mobile LLC, [Thailand App Store artwork](https://apps.apple.com/th/app/amazon-prime-video/id545519333) | `58b68077…0ca332a` |
| `wetv-card-512.webp` | `wetv` | IMAGE FUTURE INVESTMENT (HK) LIMITED, [Thailand App Store artwork](https://apps.apple.com/th/app/wetv-asian-local-dramas/id1441531611) | `5f2a87cf…7fe63776db` |
| `bilibili-card-512.webp` | `bilibili` | [BiliBili Brand Library](https://www.bilibili.tv/en/about) — `TV icon/app-icon-1000.png` | `7bbf8bb4…3cafa38` |
| `youku-card-512.webp` | `youku` | JET BRILLIANT LIMITED, [Thailand App Store artwork](https://apps.apple.com/th/app/youku-drama-shorts-show-anime/id1619761040) | `74242ccf…a88a9c3ea6` |
| `viu-card-512.webp` | `viu` | PCCW OTT (Hong Kong) Limited, [Thailand App Store artwork](https://apps.apple.com/th/app/viu/id1036095179) | `58b26d86…30ccbc7a5` |

Full digests, original file names and the source URLs are in the package's
`asset-manifest.csv` and `provenance/service-sources.json`.

**Rights:** the supplement establishes *identity and origin*, not the shop's own
commercial display rights. Amazon's trademark rules scope their permission to
authorised uses, so these five stay a preview integration until the owner
confirms clearance. The existing five marks carry the same pending owner
confirmation.

## Not integrated

`hbo-go` and `apple-music` keep the approved category illustration:

- **HBO GO** — Thai HBO GO subscriptions moved to Max on 19 November 2024
  (Warner Bros. Discovery); the historical AIS mark is a campaign composite and
  no clean authorised standalone source was verified, so the legacy SKU must not
  borrow HBO Max artwork.
- **Apple Music** — Apple's marketing guidelines distinguish permitted
  icon/badge uses from reseller card artwork, and no separate permission was
  provided.

The local seasonal product photos in `public/products/` also show Prime Video,
WeTV, Bilibili and Youku marks, but they are holiday scenes: no logo was
extracted from them.
