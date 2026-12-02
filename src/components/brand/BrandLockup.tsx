'use client';

import { HomeArt } from '@/components/brand/HomeArt';
import { NavBrandMark } from '@/components/brand/NavBrandMark';
import { useMascotUrl } from '@/providers/MascotProvider';
import { cn } from '@/utils/cn';

/**
 * The approved brand lockup — GT-02 (hamster emblem + น้องกะทิ / แอพพรีเมียม)
 * rendered as the supplied artwork, with the live wordmark as the fallback.
 *
 * CR-01: the header, the mobile drawer and the footer all used to assemble a
 * lockup by hand, so the drawer still drew the old circular clay face beside a
 * `text-lg` label while the header and footer drew the approved master. They
 * now render THIS component, so the mark and the wordmark can only change in
 * one place.
 *
 * NK 2.0 (2026-12-02): the composition is GT-02, the accepted wordmark from
 * the production package. The shop owner's mascot upload still wins — when an
 * administrator has uploaded a mark, the lockup keeps that mark beside the live
 * `nav-brand-wordmark` text instead of the graphic, exactly as before.
 *
 * `variant` picks the footer export (same artwork, its own optical spacing on
 * the cocoa surface); `wordmarkClassName` keeps the footer's own brand colour
 * for the upload/text branch.
 */
export function BrandLockup({
  variant = 'header',
  markClassName,
  wordmarkClassName,
  className,
}: {
  variant?: 'header' | 'footer';
  markClassName?: string;
  wordmarkClassName?: string;
  className?: string;
}): React.JSX.Element {
  const mascotUrl = useMascotUrl();

  if (mascotUrl) {
    return (
      <span className={cn('nav-brand-lockup', className)}>
        <span className={cn('nav-brand-mark-box', markClassName)}>
          <NavBrandMark />
        </span>
        <span className={cn('nav-brand-wordmark font-bold', wordmarkClassName)}>Nong-Kati</span>
      </span>
    );
  }

  return (
    <span className={cn('nav-brand-lockup', className)}>
      <HomeArt
        asset={variant === 'footer' ? 'gt-02-brand-wordmark-footer-r2' : 'gt-02-brand-wordmark-r2'}
        priority={variant === 'header'}
        className={cn(
          'brand-wordmark-art',
          markClassName,
          variant === 'footer' && 'brand-wordmark-art--footer',
        )}
      />
    </span>
  );
}
