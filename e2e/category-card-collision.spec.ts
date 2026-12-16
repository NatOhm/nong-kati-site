import { expect, test } from '@playwright/test';

/**
 * Narrow category cards — no decorative artwork may paint over live text.
 *
 * Owner correction, 2026-12-06: Codex reported the Tools product count under
 * the mascot at 320 and 360 px. The measured proof is the artwork's own alpha
 * channel, not `scrollWidth` and not a bounding-box intersection: a decorative
 * layer is allowed to share space with the copy as long as no OPAQUE pixel
 * lands on a glyph (Codex accepted the 1024 px layout-box intersection for
 * exactly that reason). A box-only assertion would fail on the accepted desktop
 * card and pass the broken phone card — both wrong.
 *
 * So every run resolves each `<img>`'s painted box from its decoded pixels,
 * maps it through `object-fit: contain`, intersects it with the glyph
 * rectangles of the category name and product count, and requires zero overlap.
 *
 * Runs on the desktop Chromium project only: it sets its own viewports, and the
 * two phone projects already exercise the same CSS at their fixed widths.
 */
const WIDTHS = [320, 360, 390, 430, 768, 1440];
const THEMES = ['light', 'dark'] as const;

interface CardReport {
  name: string;
  href: string | null;
  nameOverlap: number;
  countOverlap: number;
  nameClipped: boolean;
  countClipped: boolean;
  countInsideCard: boolean;
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`category card art/text collision — ${width}px ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((t) => {
        window.localStorage.setItem('nk-theme', t);
        window.sessionStorage.setItem('nk-announcement-popup-seen', '1');
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await page.goto('/');
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await page.locator('.nk-cat-card').first().waitFor({ state: 'attached' });
      await page.addStyleTag({
        content: '*,*::before,*::after{animation:none!important;transition:none!important}',
      });
      // Bounded decode wait. A `loading="lazy"` layer hidden by the responsive
      // swap never fires load or error, so it must not be awaited at all.
      await page.evaluate(async () => {
        const pending = [...document.querySelectorAll('img')]
          .filter((img) => img.getBoundingClientRect().width > 0)
          .map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((resolve) => {
                  img.addEventListener('load', resolve, { once: true });
                  img.addEventListener('error', resolve, { once: true });
                }),
          );
        await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, 3000))]);
        await new Promise((resolve) => setTimeout(resolve, 200));
      });

      const report = await page.evaluate(async (): Promise<CardReport[]> => {
        type Painted = {
          w: number;
          h: number;
          box: null | { x0: number; y0: number; x1: number; y1: number };
        };
        const cache = new Map<string, Painted>();
        async function painted(src: string) {
          const hit = cache.get(src);
          if (hit) return hit;
          const res = await fetch(src);
          const bmp = await createImageBitmap(await res.blob());
          const canvas = new OffscreenCanvas(bmp.width, bmp.height);
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(bmp, 0, 0);
          const { data } = ctx.getImageData(0, 0, bmp.width, bmp.height);
          let x0 = Infinity;
          let y0 = Infinity;
          let x1 = -1;
          let y1 = -1;
          for (let y = 0; y < bmp.height; y++) {
            for (let x = 0; x < bmp.width; x++) {
              if ((data[(y * bmp.width + x) * 4 + 3] ?? 0) > 8) {
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
              }
            }
          }
          const out = { w: bmp.width, h: bmp.height, box: x1 < 0 ? null : { x0, y0, x1, y1 } };
          bmp.close();
          cache.set(src, out);
          return out;
        }

        function glyphRects(el: Element | null): DOMRect[] {
          if (!el) return [];
          const rects: DOMRect[] = [];
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node: Node | null;
          while ((node = walker.nextNode())) {
            if (!node.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            rects.push(...Array.from(range.getClientRects()));
          }
          return rects;
        }

        const overlap = (a: DOMRect, b: DOMRect): number => {
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          return w > 0.5 && h > 0.5 ? w * h : 0;
        };

        const out: CardReport[] = [];
        for (const card of Array.from(document.querySelectorAll('.nk-cat-card'))) {
          const cardBox = card.getBoundingClientRect();
          const layers: DOMRect[] = [];
          for (const img of Array.from(card.querySelectorAll('img'))) {
            const b = img.getBoundingClientRect();
            if (b.width < 1 || b.height < 1) continue;
            const art = await painted(img.currentSrc || img.src);
            if (!art.box) continue;
            const scale = Math.min(b.width / art.w, b.height / art.h);
            const dw = art.w * scale;
            const dh = art.h * scale;
            const position = getComputedStyle(img).objectPosition.split(' ');
            const factors = position.map((part) => part.endsWith('%') ? parseFloat(part) / 100 : 0.5);
            const offX = b.left + (b.width - dw) * (factors[0] ?? 0.5);
            const offY = b.top + (b.height - dh) * (factors[1] ?? 0.5);
            layers.push(
              new DOMRect(
                offX + art.box.x0 * scale,
                offY + art.box.y0 * scale,
                (art.box.x1 - art.box.x0 + 1) * scale,
                (art.box.y1 - art.box.y0 + 1) * scale,
              ),
            );
          }
          const nameEl = card.querySelector('.nk-cat-name');
          const countEl = card.querySelector('.nk-cat-count');
          const worst = (el: Element | null): number => {
            const rects = glyphRects(el);
            let max = 0;
            for (const layer of layers) {
              for (const rect of rects) max = Math.max(max, overlap(layer, rect));
            }
            return Math.round(max * 100) / 100;
          };
          const clipped = (el: Element | null): boolean =>
            el !== null && el.scrollWidth > el.clientWidth + 1;
          const countBox = countEl?.getBoundingClientRect();
          out.push({
            name: nameEl?.textContent ?? '',
            href: card.getAttribute('href'),
            nameOverlap: worst(nameEl),
            countOverlap: worst(countEl),
            nameClipped: clipped(nameEl),
            countClipped: clipped(countEl),
            countInsideCard: countBox
              ? countBox.bottom <= cardBox.bottom + 0.5 && countBox.right <= cardBox.right + 0.5
              : true,
          });
        }
        return out;
      });

      expect(report.length, 'no category cards rendered on the homepage').toBeGreaterThan(0);
      for (const row of report) {
        expect(
          row.nameOverlap,
          `${row.name} (${row.href}): opaque artwork covers the category name at ${width}px ${theme}`,
        ).toBe(0);
        expect(
          row.countOverlap,
          `${row.name} (${row.href}): opaque artwork covers the product count at ${width}px ${theme}`,
        ).toBe(0);
        expect(row.nameClipped, `${row.name}: the live name is clipped`).toBe(false);
        expect(row.countClipped, `${row.name}: the live product count is clipped`).toBe(false);
        expect(row.countInsideCard, `${row.name}: the product count escapes the card`).toBe(true);
      }

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `the page scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    });
  }
}
