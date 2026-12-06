/**
 * Narrow category cards — the protected live-text column (owner correction,
 * 2026-12-06).
 *
 * Codex found the Tools product count painted over by the mascot at 320 and
 * 360 px. Three separate faults, pinned here:
 *
 *  1. The decoration was sized by HEIGHT only (`width: auto`), so on a 143 px
 *     card the character grew through the copy column. The phone card now
 *     reserves an illustration column (`--nk-cat-art-col`) and the copy column
 *     ends where it begins — the contract lives in one place and is not keyed
 *     to a slug, so a future or renamed fallback group inherits it.
 *  2. The calendar was drawn twice: once inside the paint-only composition
 *     (`cat-02-productivity-*-art-only`) and once as a separate motif layer.
 *     The motif layer is gone from that group, so nothing downloads or paints
 *     a second calendar.
 *  3. On a phone the landscape composition was squeezed into a narrow card.
 *     The group now ships both cuts and the portrait one is used below 768 px.
 *
 * The rendered-markup half of this file also proves the general case: short and
 * long Thai names, one- and two-digit counts and an unknown slug all render as
 * live text in the copy column, with every decorative layer `aria-hidden` and
 * positioned before it.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CategoryShowcase } from '../src/components/home/CategoryShowcase';

const read = (rel: string): string => readFileSync(path.join(process.cwd(), rel), 'utf8');

function render(items: Parameters<typeof CategoryShowcase>[0]['items']): string {
  return renderToStaticMarkup(createElement(CategoryShowcase, { items }));
}

/** One card's markup, so an assertion cannot match a sibling. */
function card(html: string, href: string): string {
  const start = html.indexOf(`href="${href}"`);
  expect(start, `card ${href} not rendered`).toBeGreaterThan(-1);
  const open = html.lastIndexOf('<a ', start);
  const end = html.indexOf('</a>', start);
  return html.slice(open, end);
}

/** Short Thai name, single-digit count, the paint-only group. */
const SHORT = [
  { id: 'c-tools', slug: 'tools', name: 'เครื่องมือ', icon: 'Wrench', productCount: 2 },
];

/** Long Thai name, two-digit count — must wrap, never shrink or truncate. */
const LONG = [
  {
    id: 'c-tools2',
    slug: 'tools-utility',
    name: 'เครื่องมือและยูทิลิตี้สำหรับงานสำนักงาน',
    icon: 'Wrench',
    productCount: 12,
  },
];

/**
 * A band where an UNKNOWN category type is dealt the paint-only composition.
 * The deal gives confident matches their own environment first, so with
 * streaming and music taken the third, unrecognised slug lands on paint — which
 * is exactly the future-fallback case this contract has to protect.
 */
const FALLBACK_BAND = [
  { id: 'c-video', slug: 'video', name: 'ดูหนัง', icon: 'film', productCount: 9 },
  { id: 'c-music', slug: 'music', name: 'เพลงและมิวสิก', icon: 'music', productCount: 4 },
  { id: 'c-unknown', slug: 'zzz-new-group', name: 'หมวดหมู่ใหม่', icon: null, productCount: 7 },
  { id: 'c-cn', slug: 'chinese-apps', name: 'แอปจีนยอดนิยม', icon: 'star', productCount: 3 },
];

describe('paint-only category card (rendered markup)', () => {
  const html = render(SHORT);
  const tools = card(html, '/category/tools');

  it('draws the calendar once — no duplicated motif layer', () => {
    expect(tools, 'the paint card ships a separate motif layer again').not.toContain(
      'cat-02-productivity-motif',
    );
    // The single calendar lives inside the composition asset itself.
    expect(tools).toContain('cat-02-productivity-mobile-art-only');
    expect(html.match(/cat-02-productivity-motif/g) ?? [], 'one calendar, one layer').toHaveLength(
      0,
    );
  });

  it('ships both composition cuts and lets CSS pick one', () => {
    expect(tools).toContain('nk-cat-art--wide');
    expect(tools).toContain('nk-cat-art--phone');
    expect(tools).toContain('cat-02-productivity-desktop-art-only');
  });

  it('keeps the catalogue’s own wrench glyph as the badge', () => {
    expect(tools).toContain('lucide-wrench');
    expect(tools).toContain('nk-cat-chip-icon');
  });

  it('renders the live rows as text, after every decorative layer', () => {
    const copy = tools.indexOf('nk-cat-copy');
    expect(copy).toBeGreaterThan(-1);
    for (const img of tools.match(/<img[^>]*>/g) ?? []) {
      expect(img, 'a decorative layer is not hidden from assistive tech').toContain(
        'aria-hidden="true"',
      );
      expect(tools.indexOf(img), 'decoration must be declared before the live copy').toBeLessThan(
        copy,
      );
    }
    expect(tools).toContain('>เครื่องมือ<');
    expect(tools).toContain('มากกว่า 2 รายการ');
  });

  it('never truncates a long Thai name or a two-digit count', () => {
    const long = card(render(LONG), '/category/tools-utility');
    expect(long).toContain('เครื่องมือและยูทิลิตี้สำหรับงานสำนักงาน');
    expect(long).toContain('มากกว่า 12 รายการ');
    // Nothing in the markup hides overflow with an ellipsis or a fixed height.
    expect(long).not.toMatch(/text-ellipsis|line-clamp|truncate/);
  });

  it('protects an unknown category type with the same contract', () => {
    // Not hardcoded to Tools: the band deals this slug the paint-only group, and
    // it must arrive with the same protected column, both cuts and no motif.
    const band = render(FALLBACK_BAND);
    const unknown = card(band, '/category/zzz-new-group');
    expect(unknown).toContain('nk-cat-art--phone');
    expect(unknown).toContain('nk-cat-art--wide');
    expect(unknown).toContain('cat-02-productivity-mobile-art-only');
    expect(unknown).not.toContain('cat-02-productivity-motif');
    expect(unknown).toContain('nk-cat-count');
    expect(unknown).toContain('มากกว่า 7 รายการ');
    expect(unknown).toContain('aria-hidden="true"');
  });
});

describe('narrow paint-card CSS contract', () => {
  const css = read('src/app/globals.css');
  /** The phone block only: from the phone-only layer rule to the desktop rule. */
  const from = css.indexOf('.nk-cat-art--phone {');
  const to = css.indexOf('@media (max-width: 767px) {', from);
  const phoneBlock = css.slice(to, css.indexOf('/* View All follows', to));

  it('declares one illustration column and sizes both layers from it', () => {
    expect(phoneBlock, 'the phone block is missing').toContain('@media (max-width: 767px)');
    expect(phoneBlock).toMatch(/\.nk-cat-paint \{\s*--nk-cat-art-col: \d+%;/);
    expect(phoneBlock).toMatch(
      /\.nk-cat-paint \.nk-cat-copy \{\s*width: calc\(100% - var\(--nk-cat-art-col\)\);/,
    );
    expect(phoneBlock).toMatch(
      /\.nk-cat-paint \.nk-cat-art \{[\s\S]*?width: var\(--nk-cat-art-col\);[\s\S]*?max-height: 100%;/,
    );
  });

  it('grants no room for decoration outside that column', () => {
    // A height-sized character (`height: 96%` with `width: auto`) is exactly
    // what grew over the copy: the paint card may not use it on a phone.
    const artRule = phoneBlock.slice(phoneBlock.indexOf('.nk-cat-paint .nk-cat-art {'));
    expect(artRule).not.toMatch(/width: auto/);
    expect(artRule).toContain('object-position: bottom right');
  });

  it('lets the count wrap instead of shrinking the type or clipping it', () => {
    expect(phoneBlock).toMatch(
      /\.nk-type \.nk-cat-paint \.nk-cat-count \{[\s\S]*?white-space: normal;/,
    );
    expect(phoneBlock).not.toContain('nowrap');
    // The type scale is the accepted one: no font-size may be declared here.
    expect(phoneBlock).not.toContain('font-size');
  });

  it('allows natural Thai wrapping for the live name', () => {
    expect(phoneBlock).toMatch(/\.nk-cat-paint \.nk-cat-name \{\s*overflow-wrap: anywhere;/);
  });

  it('keeps the phone composition off tablet and desktop', () => {
    expect(css).toMatch(/\.nk-cat-art--phone \{\s*display: none;/);
    expect(phoneBlock).toContain('.nk-cat-paint .nk-cat-art--phone {');
    expect(phoneBlock).toContain('display: block;');
  });
});
