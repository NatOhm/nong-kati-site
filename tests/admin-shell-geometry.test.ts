/**
 * Admin shell geometry gate (B02, closed 2026-11-27).
 *
 * The shell's six numbers — 222 expanded / 66 collapsed / 256 drawer / 65 bar
 * and brand headers / 27 desktop padding / 16 mobile padding — have exactly one
 * owner: the `[data-admin]` block in src/styles/tokens.css. Before this gate
 * the rail carried `w-64`, the bar `h-14` and `main` `p-6` as literals in three
 * components, and two unused tokens (`--sidebar-width`, `--nav-height`) offered
 * a second, silent answer. A literal re-introduced in any shell component would
 * desynchronise the rail from the bar with no failing test, so the scan below
 * is the ratchet.
 *
 * Static by design: no browser, no computed styles. The rendered counterpart
 * is the admin visual baseline (docs/review/).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string): string => readFileSync(path.join(ROOT, p), 'utf8');

const TOKENS = read('src/styles/tokens.css');

/** Geometry token name → the one legal value. */
/** Values are the approved V2 prototype's own geometry (see tokens.css). */
const GEOMETRY: Record<string, string> = {
  '--admin-rail-w': '222px',
  '--admin-rail-w-collapsed': '66px',
  '--admin-drawer-w': '256px',
  '--admin-bar-h': '65px',
  '--admin-gutter': '27px',
  '--admin-gutter-mobile': '16px',
};

/**
 * Every file that paints admin chrome. Admin 3.0 Phase 01 moved the rendered
 * shell to components/admin3/*; the classic modules stay in the tree (and in
 * this scan) because they are the rollback path and must not grow literals
 * either.
 */
const SHELL_FILES = [
  'src/components/layout/AdminShell.tsx',
  'src/components/layout/AdminSidebar.tsx',
  'src/components/layout/AdminTopBar.tsx',
  'src/components/admin3/Admin3Shell.tsx',
  'src/components/admin3/Admin3Sidebar.tsx',
  'src/components/admin3/Admin3TopBar.tsx',
];

/** Literals that used to carry the geometry, now forbidden in the shell. */
const FORBIDDEN_LITERALS = [/w-64(?![\w-])/, /(?<![\w-])w-16(?![\w-])/, /(?<![\w-])h-14(?![\w-])/];

describe('admin shell geometry', () => {
  const adminBlock = /\[data-admin\]\s*\{([\s\S]*?)\n\}/.exec(TOKENS)?.[1] ?? '';

  it('declares the admin scope', () => {
    expect(adminBlock).not.toBe('');
  });

  it.each(Object.entries(GEOMETRY))('pins %s to %s in the admin scope', (name, value) => {
    expect(adminBlock).toMatch(new RegExp(`${name}:\\s*${value};`));
  });

  it('keeps an independent accent ramp in the admin scope', () => {
    // tailwind.config.ts paints every peach-* utility from --accent-ramp-N, and
    // ThemeVars writes those from the shop's Appearance settings on :root.
    expect(adminBlock).toMatch(/--accent-ramp-500:\s*249 115 22;/);
    expect(adminBlock).toMatch(/--accent-ramp-100:\s*255 237 213;/);
  });

  it('pins motion durations so the shop speed preset cannot reach admin chrome', () => {
    expect(adminBlock).toMatch(/--duration-interactive:\s*180ms;/);
    expect(adminBlock).toMatch(/--animate-page-duration:\s*240ms;/);
  });

  it.each(SHELL_FILES)('carries no geometry literal in %s', (file) => {
    const src = read(file);
    for (const literal of FORBIDDEN_LITERALS) {
      expect(src).not.toMatch(literal);
    }
  });

  it('declares the Professional Soft Clay semantic palette (B01)', () => {
    // Canvas / surface / sidebar are the approved V2 prototype targets
    // (#F8F5EF / #FFFDFA / #F2EBE0); the role layer exists so admin screens
    // never paint storefront neutrals.
    expect(adminBlock).toMatch(/--bg-base:\s*#f8f5ef;/i);
    expect(adminBlock).toMatch(/--bg-surface:\s*#fffdfa;/i);
    expect(adminBlock).toMatch(/--bg-nav:\s*#f2ebe0;/i);
    expect(adminBlock).toMatch(/--fg-primary:\s*#30251f;/i);
    expect(adminBlock).toMatch(/--border-subtle:\s*#e8dfd3;/i);
  });

  it('re-declares the five alpha-channel triplets in the admin scope', () => {
    // `bg-surface/80`, `bg-surface-base/95`, `border-line-subtle`,
    // `border-line-brand` and `text-fg-error` only honour a scoped override
    // through these channel variables (tailwind.config.ts).
    expect(adminBlock).toMatch(/--bg-base-rgb:\s*248 245 239;/);
    expect(adminBlock).toMatch(/--bg-surface-rgb:\s*255 253 250;/);
    expect(adminBlock).toMatch(/--border-subtle-rgb:\s*232 223 211;/);
    expect(adminBlock).toMatch(/--border-brand-rgb:\s*253 186 116;/);
    expect(adminBlock).toMatch(/--fg-error-rgb:\s*184 64 75;/);
  });

  it('declares a dark admin palette on the theme-bearing ancestor', () => {
    const dark =
      /\[data-theme='dark'\]\s*\[data-admin\]\s*\{([\s\S]*?)\n\}/.exec(TOKENS)?.[1] ?? '';
    expect(dark).toMatch(/--bg-base:\s*#2b211d;/i);
    expect(dark).toMatch(/--bg-surface:\s*#342923;/i);
    expect(dark).toMatch(/--bg-nav:\s*#30251f;/i);
    expect(dark).toMatch(/--bg-base-rgb:\s*43 33 29;/);
    expect(dark).toMatch(/--bg-surface-rgb:\s*52 41 35;/);
  });

  it('keeps one owner for admin fg roles (no .admin-shell override)', () => {
    const globals = read('src/app/globals.css');
    expect(globals).not.toMatch(/\[data-theme='light'\]\s*\.admin-shell\s*\{/);
  });

  it('reads every shell number through its token', () => {
    const shell = read('src/components/admin3/Admin3Shell.tsx');
    const sidebar = read('src/components/admin3/Admin3Sidebar.tsx');
    const topbar = read('src/components/admin3/Admin3TopBar.tsx');

    expect(shell).toContain('var(--admin-gutter-mobile)');
    expect(shell).toContain('var(--admin-gutter)');
    expect(sidebar).toContain('var(--admin-rail-w)');
    expect(sidebar).toContain('var(--admin-rail-w-collapsed)');
    expect(sidebar).toContain('var(--admin-drawer-w)');
    expect(sidebar).toContain('var(--admin-bar-h)');
    expect(topbar).toContain('var(--admin-bar-h)');
    // The approved sidebar step (#f2ebe0) must be the rail's own surface, not
    // the canvas it sits on — otherwise the palette declares a colour nothing
    // paints (B01).
    expect(sidebar).toContain('bg-surface-nav');
  });
});
