/**
 * Admin 3.0 visual harness — development only.
 *
 * Phase 01 needs to show the new shell at desktop and tablet widths without
 * connecting to production, a database or a real admin account. This page
 * renders the shell with synthetic fixtures so the screenshots are honest
 * (they are the components, not a design file) and contain no customer data.
 *
 * It is NOT an admin capability: `notFound()` in a production build, no entry
 * in the admin menu, no API call, and it sits outside `/management` so the
 * admin layouts and gates do not apply to it.
 */

import { notFound } from 'next/navigation';

import { Admin3Preview } from './preview';

export default function Admin3PreviewPage(): React.JSX.Element {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Admin3Preview />;
}
