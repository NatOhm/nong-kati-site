// A/B proof for the wave-to-footer join: with the new full-bleed cocoa
// continuation and with it switched off, at the same widths and zooms.
//
// Usage: node docs/review/desktop-correction-01/tools/seam-ab.mjs [baseUrl]
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:3100';
const out = path.resolve(import.meta.dirname, '../closure');
fs.mkdirSync(out, { recursive: true });

const rows = [];
const browser = await chromium.launch();

async function measure(page, zoom, cssWidth, label) {
  const seamTop = await page.evaluate(() => {
    const f = document.querySelector('.nk-v2-footer');
    return Math.round(f.getBoundingClientRect().top);
  });
  const view = await page.screenshot({ animations: 'disabled' });
  const cropTop = Math.max(0, seamTop - 120);
  const buf = await sharp(view)
    .extract({
      left: 0,
      top: Math.round(cropTop * zoom),
      width: Math.round(cssWidth * zoom),
      height: Math.round(150 * zoom),
    })
    .png()
    .toBuffer();
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  const at = (x, y) => {
    const i = (Math.round(y * zoom) * info.width + Math.min(info.width - 1, Math.round(x * zoom))) * ch;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const top = seamTop - cropTop;
  const probes = [24, Math.round(cssWidth * 0.04), Math.round(cssWidth * 0.08), Math.round(cssWidth * 0.96), Math.round(cssWidth * 0.98)];
  const seam = probes.map((x) => {
    const above = at(x, top - 2);
    const below = at(x, top + 2);
    return { x, above, below, delta: Math.max(...above.map((v, i) => Math.abs(v - below[i]))) };
  });
  await sharp(buf).jpeg({ quality: 88 }).toFile(path.join(out, `seam-${label}.jpg`));
  return { label, seam, worst: Math.max(...seam.map((s) => s.delta)) };
}

for (const theme of ['light', 'dark']) {
  for (const [physical, zoom] of [[2560, 0.8], [1920, 0.8], [1440, 1]]) {
    const cssWidth = Math.round(physical / zoom);
    const ctx = await browser.newContext({
      viewport: { width: cssWidth, height: Math.round(1080 / zoom) },
      deviceScaleFactor: zoom,
      colorScheme: theme,
    });
    await ctx.addInitScript((t) => { try { localStorage.setItem('nk-theme', t); localStorage.setItem('nk-motion', 'off'); } catch {} }, theme);
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await page.evaluate((y) => window.scrollTo(0, Math.max(0, y)), 1e6);
    await page.evaluate(() => { const f = document.querySelector('.nk-v2-footer'); window.scrollTo(0, f.getBoundingClientRect().top + scrollY - 120); });
    await page.waitForTimeout(250);
    const after = await measure(page, zoom, cssWidth, `${theme}-${physical}-${Math.round(zoom * 100)}-after`);
    // Same page, the continuation removed: this is the Build 745 rendering.
    await page.addStyleTag({ content: '.nk-farewell::before { content: none !important; }' });
    await page.waitForTimeout(150);
    const before = await measure(page, zoom, cssWidth, `${theme}-${physical}-${Math.round(zoom * 100)}-before`);
    rows.push({ theme, physical, zoom, cssWidth, before: before.worst, after: after.worst });
    console.log(`${theme} ${physical}@${Math.round(zoom * 100)}%: seam delta before ${before.worst} → after ${after.worst}`);
    await ctx.close();
  }
}

await browser.close();
fs.writeFileSync(path.join(out, 'seam-ab.json'), JSON.stringify(rows, null, 2));
