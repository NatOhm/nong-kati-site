import { notFound } from 'next/navigation';

/**
 * Developer component demo is a development-only aid. In production the
 * routes under /dev return 404; the demo stays available in local/dev builds.
 */
export default function DevLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  if (process.env.NODE_ENV === 'production') notFound();
  return <>{children}</>;
}
