'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';

import {
  DEFAULT_PRODUCT_FRAME_SETTINGS,
  resolvePublicProductFrame,
  toPublicProductFrameConfig,
  type ProductFramePresetId,
  type PublicProductFrameConfig,
} from '@/lib/productFrames';

interface ProductFrameContextValue {
  config: PublicProductFrameConfig;
  /** Milliseconds since epoch, re-read on a tick and on tab focus. */
  now: number;
}

const FALLBACK_CONFIG: PublicProductFrameConfig = toPublicProductFrameConfig(
  DEFAULT_PRODUCT_FRAME_SETTINGS,
);

const ProductFrameContext = createContext<ProductFrameContextValue>({
  config: FALLBACK_CONFIG,
  now: 0,
});

/** Re-evaluate this often so an expiring campaign flips without a reload. */
const TICK_MS = 60_000;

/**
 * Storefront owner of the product-frame configuration.
 *
 * The layout reads the `productFrames` SiteSetting once per request (the app is
 * force-dynamic) and hands the *public* subset to this provider; privileged
 * settings never reach the browser.
 *
 * `initialNow` is the server's request time. Rendering the first client frame
 * with it keeps the server HTML and the hydrated tree identical — a campaign
 * boundary cannot produce a hydration mismatch. After mount the clock moves to
 * real time and refreshes every minute, plus immediately when the tab becomes
 * visible, so a storefront left open overnight cannot stay on a finished
 * campaign.
 */
export function ProductFrameProvider({
  config,
  initialNow,
  children,
}: {
  config: PublicProductFrameConfig;
  initialNow: number;
  children: React.ReactNode;
}): React.JSX.Element {
  const [now, setNow] = useState(initialNow);

  useEffect(() => {
    const tick = (): void => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, TICK_MS);
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const value = useMemo(() => ({ config, now }), [config, now]);

  return <ProductFrameContext.Provider value={value}>{children}</ProductFrameContext.Provider>;
}

/**
 * The preset this product should render with, or null for the current image
 * treatment. Cheap enough to call from every card: eligibility is a map lookup
 * and the campaign answer is a short scan of at most eight windows.
 */
export function useProductFramePreset(productId: string): ProductFramePresetId | null {
  const { config, now } = useContext(ProductFrameContext);
  return useMemo(() => resolvePublicProductFrame(productId, config, now), [productId, config, now]);
}
