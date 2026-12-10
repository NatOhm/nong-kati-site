'use client';

import { Fragment, useLayoutEffect, useState } from 'react';

/**
 * The homepage body, in the order the current layout draws it.
 *
 * Desktop Correction 01 put the approved desktop sequence in the DOM and used
 * CSS `order` to restore the published phone sequence. Visual ordering does not
 * move focus, so below 1024 px Tab walked down the desktop sequence while the
 * page looked reordered (Build 745 acceptance). This component swaps the real
 * DOM nodes at that breakpoint instead:
 *
 * · the sections arrive as already-rendered children of the server page, so
 *   there is still exactly one instance of each, one fetch, and no second
 *   network request;
 * · the switch uses `matchMedia` in a layout effect, before the browser paints,
 *   so a phone never flashes the desktop sequence after hydration;
 * · the pre-hydration (and no-JavaScript) layout is still carried by the CSS
 *   `order` fallback in storefront-desktop.css, keyed on the `data-nk-flow`
 *   attribute written here.
 *
 * Keys are roles, not indexes, so switching the order moves nodes instead of
 * remounting them.
 */

const MOBILE_FLOW = '(max-width: 1023px)';

export interface HomeFlowProps {
  /** Data-outage alert; always first, whatever the breakpoint. */
  alert?: React.ReactNode;
  featured?: React.ReactNode;
  categories?: React.ReactNode;
  steps?: React.ReactNode;
  promo?: React.ReactNode;
  stats?: React.ReactNode;
  farewell?: React.ReactNode;
}

export function HomeFlow({
  alert,
  featured,
  categories,
  steps,
  promo,
  stats,
  farewell,
}: HomeFlowProps): React.JSX.Element {
  // The server cannot know the viewport, so it renders the desktop sequence;
  // the layout effect corrects it before the first paint on a phone.
  const [mobile, setMobile] = useState(false);

  useLayoutEffect(() => {
    const query = window.matchMedia(MOBILE_FLOW);
    const sync = (): void => {
      document.documentElement.dataset['nkFlow'] = query.matches ? 'mobile' : 'desktop';
      setMobile(query.matches);
    };
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  const ordered: Array<[string, React.ReactNode]> = mobile
    ? [
        ['steps', steps],
        ['categories', categories],
        ['featured', featured],
      ]
    : [
        ['featured', featured],
        ['categories', categories],
        ['steps', steps],
      ];

  return (
    <div className="nk-home-flow">
      {alert}
      {ordered.map(([role, node]) => (
        <Fragment key={role}>{node}</Fragment>
      ))}
      {promo}
      {stats}
      {farewell}
    </div>
  );
}
