import { cache } from 'react';

import { prisma } from '@/lib/db';
import { parseStorefrontContent, STOREFRONT_CONTENT_KEY } from '@/lib/storefrontContent';

export const readStorefrontContent = cache(async () => {
  const row = await prisma.siteSetting.findUnique({ where: { key: STOREFRONT_CONTENT_KEY } });
  return { content: parseStorefrontContent(row?.value), revision: row?.updatedAt.toISOString() ?? null };
});
