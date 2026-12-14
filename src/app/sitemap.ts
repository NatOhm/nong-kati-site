import { MetadataRoute } from 'next';

import { getAllCategorySlugs, getAllProductSlugs } from '@/lib/data';
import { publicOrigin } from '@/lib/siteConfig';

export const dynamic = 'force-dynamic';

const BASE_URL = publicOrigin();

/**
 * 14-seo.md §7 — Dynamic sitemap.xml.
 * Lists all category and product pages with appropriate changeFrequency and priority.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  // Static pages. `/search` is deliberately NOT listed (Package C, 2026-12-14):
  // the route answers with `robots: { index: false }` — a filtered, faceted
  // result page must not be indexed — so submitting it in the sitemap asked
  // Google to crawl a page the same app forbids it to index. The homepage is
  // the one static entry a customer can land on.
  const staticPages: MetadataRoute.Sitemap = [
    {
      url: BASE_URL,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1,
    },
  ];

  // Category pages
  let categorySlugs: string[] = [];
  let productSlugs: string[] = [];
  try {
    categorySlugs = await getAllCategorySlugs();
    productSlugs = await getAllProductSlugs();
  } catch {
    // DB unavailable — return only static pages
  }
  // Category pages — only the live ones (getAllCategorySlugs filters isActive),
  // so the sitemap and the storefront navigation offer the same set of landings.
  const categoryPages: MetadataRoute.Sitemap = categorySlugs.map((slug) => ({
    url: `${BASE_URL}/category/${slug}`,
    lastModified: now,
    changeFrequency: 'daily' as const,
    priority: 0.8,
  }));

  const productPages: MetadataRoute.Sitemap = productSlugs.map((slug) => ({
    // Slugs may be Thai; a sitemap <loc> needs a valid URL, not raw UTF-8.
    url: `${BASE_URL}/product/${encodeURIComponent(slug)}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.9,
  }));

  return [...staticPages, ...categoryPages, ...productPages];
}
