import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CategoryShowcase } from '../src/components/home/CategoryShowcase';

const CATEGORIES = [
  { id: 'c-tools', slug: 'tools', name: 'เครื่องมือและยูทิลิตี้สำหรับงานสำนักงาน', productCount: 12 },
  { id: 'c-video', slug: 'video', name: 'แอปสตรีมมิ่ง', productCount: 2 },
  { id: 'c-cn', slug: 'chinese-apps', name: 'ซีรีส์จีน', productCount: 7 },
];

function render(items: Parameters<typeof CategoryShowcase>[0]['items']): string {
  return renderToStaticMarkup(createElement(CategoryShowcase, { items }));
}

function card(html: string, href: string): string {
  const start = html.indexOf(`href="${href}"`);
  expect(start).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf('<a ', start), html.indexOf('</a>', start));
}

describe('storefront category banners', () => {
  const html = render(CATEGORIES);

  it('shows a distinct approved composition for each known category', () => {
    expect(card(html, '/category/tools')).toContain('mascot-shopping-v2');
    const streaming = card(html, '/category/video');
    expect(streaming).toContain('mascot-celebrate-v5');
    expect(streaming).toContain('he-03-popcorn-bucket');
    expect(card(html, '/category/chinese-apps')).toContain('cat-05-chinese-apps-desktop-corner');
  });

  it('keeps live Thai titles and counts free of art and truncation', () => {
    const tools = card(html, '/category/tools');
    const copy = tools.slice(tools.indexOf('nk-cat-copy'));
    expect(copy).toContain(CATEGORIES[0]?.name);
    expect(copy).toContain('12 รายการ');
    expect(copy).not.toMatch(/<img|text-ellipsis|line-clamp|truncate/);
    expect(tools).toMatch(/nk-category-banner-art" aria-hidden="true"/);
  });

  it('spans the last row on phones for any odd category count', () => {
    expect(html.match(/nk-category-banner--wide/g)).toHaveLength(1);
    expect(card(html, '/category/chinese-apps')).toContain('col-span-2 md:col-span-1');
    const unknown = { id: 'unknown', slug: 'zzz-new-group', name: 'หมวดหมู่ใหม่', productCount: 4 };
    const four = render([...CATEGORIES, unknown]);
    expect(four).not.toContain('nk-category-banner--wide');
    const unknownCard = card(four, '/category/zzz-new-group');
    expect(unknownCard).toContain('4 รายการ');
    expect(unknownCard).not.toContain('nk-category-banner-art');
  });

  it('replaces only the category illustration when a banner is configured', () => {
    const [tools, ...others] = CATEGORIES;
    const replaced = render([{ ...tools!, bannerImage: '/api/v1/images/fixture-webp' }, ...others]);
    const first = card(replaced, '/category/tools');
    expect(first).toContain('src="/api/v1/images/fixture-webp"');
    expect(first).not.toContain('mascot-shopping-v2');
    expect(first).toContain('12 รายการ');
    expect(card(replaced, '/category/video')).toContain('mascot-celebrate-v5');
  });

  it('constrains artwork and copy to separate cells with naturally wrapping text', () => {
    const css = readFileSync(path.join(process.cwd(), 'src/styles/storefront-content.css'), 'utf8');
    expect(css).toMatch(/grid-template: "copy art".*minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.nk-category-banner-art \{\s*grid-area: art/);
    expect(css).toMatch(/\.nk-category-banner-copy \{\s*grid-area: copy/);
    expect(css).toMatch(/\.nk-category-banner-mascot \{[^}]*max-width: 100%/);
    expect(css).toMatch(/\.nk-category-banner \.nk-cat-count \{[^}]*white-space: normal/);
  });
});
