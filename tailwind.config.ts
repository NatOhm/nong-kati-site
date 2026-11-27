// tailwind.config.ts
// Source of truth: 04-design-system.md §13. Do not hand-edit token values here —
// amend 04-design-system.md first, then mirror the change into this file.
import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  // Touch devices have no hover-out: without this, a tap leaves the hover fill
  // stuck on cards, nav items and buttons until something else is tapped
  // (Android Chrome keeps :hover after a tap; iOS does it while scrolling).
  future: { hoverOnlyWhenSupported: true },
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      /* `bg-error` / `border-error` were referenced by the alert components but
         had no utility — the alerts painted no background at all, so the pale
         dark-mode error text sat on the cream card (1.86:1 measured on the
         iPhone profile). Bind both to their semantic tokens. */
      backgroundColor: {
        error: 'var(--bg-error)',
        // Footer surface (docs/design-system.md §2). Declared per-utility
        // rather than under `colors.footer`, because a colors entry's DEFAULT
        // is shared by bg-/text-/border-: a DEFAULT of `--bg-footer` would
        // make `text-footer` paint the background colour as text.
        footer: 'var(--bg-footer)',
      },
      borderColor: {
        error: 'var(--border-error)',
        footer: 'var(--border-footer)',
      },
      textColor: {
        footer: 'var(--fg-footer)',
        'footer-muted': 'var(--fg-footer-muted)',
        // Wordmark/emphasis tone inside the footer (R9): terracotta by day,
        // gold by night. Both are ≥6:1 on their own footer surface.
        'footer-brand': 'var(--fg-footer-brand)',
      },
      colors: {
        clay: {
          50: '#FAFAF9',
          100: '#FDF8EE',
          200: '#F5EBD8',
          300: '#EADCC3',
          400: '#D9C4A5',
          500: '#C2A57F',
          600: '#A98B63',
          700: '#8C6D46',
          800: '#6B4F2E',
          900: '#4E3820',
          950: '#3A2A18',
        },
        peach: {
          // Driven by CSS vars so the admin accent choice recolors the whole
          // site at runtime; `rgb(var(--accent-ramp-N) / <alpha>)` keeps alpha
          // tints (bg-peach-500/20 etc.) working. Fallback = default ramp.
          50: 'rgb(var(--accent-ramp-50, 255 247 237) / <alpha-value>)',
          100: 'rgb(var(--accent-ramp-100, 255 237 213) / <alpha-value>)',
          200: 'rgb(var(--accent-ramp-200, 254 215 170) / <alpha-value>)',
          300: 'rgb(var(--accent-ramp-300, 253 186 116) / <alpha-value>)',
          400: 'rgb(var(--accent-ramp-400, 251 146 60) / <alpha-value>)',
          500: 'rgb(var(--accent-ramp-500, 249 115 22) / <alpha-value>)',
          600: 'rgb(var(--accent-ramp-600, 234 88 12) / <alpha-value>)',
          700: 'rgb(var(--accent-ramp-700, 194 65 12) / <alpha-value>)',
          800: 'rgb(var(--accent-ramp-800, 154 52 18) / <alpha-value>)',
          900: 'rgb(var(--accent-ramp-900, 124 45 18) / <alpha-value>)',
        },
        fawn: {
          DEFAULT: '#D97706',
          50: '#FFFBEB',
          100: '#FEF3C7',
          200: '#FDE68A',
          300: '#FCD34D',
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
          700: '#B45309',
          800: '#92400E',
          900: '#78350F',
        },
        blush: {
          DEFAULT: '#FECDD3',
          50: '#FFF1F2',
          100: '#FFE4E6',
          200: '#FECDD3',
          300: '#FDA4AF',
          400: '#FB7185',
          500: '#F43F5E',
        },
        mint: {
          DEFAULT: '#ECFDF5',
          200: '#D1FAE5',
          500: '#10B981',
          700: '#047857',
        },
        sky: {
          DEFAULT: '#F0F9FF',
          200: '#E0F2FE',
          500: '#38BDF8',
          700: '#0369A1',
        },
        oat: {
          DEFAULT: '#FEF3C7',
          200: '#FDE68A',
          600: '#D97706',
        },
        coral: {
          50: '#FDF1F2',
          100: '#FADCDE',
          200: '#F8C3C6',
          300: '#F3A3A8',
          400: '#F08A91',
          500: '#EB737B',
          600: '#D95560',
          700: '#B8404B',
          800: '#8F2E38',
          900: '#6B222B',
        },

        /* Semantic aliases — bind to CSS vars from tokens.css so a theme change
           is a one-file edit in tokens.css. Prefer these over raw step classes. */
        surface: {
          // `rgb(<channels> / <alpha-value>)` so opacity modifiers work
          // (`bg-surface/80`, `bg-surface-base/95`). A bare `var(--x)` makes
          // Tailwind drop them silently — the class compiles to nothing. The
          // channel triples live in tokens.css per theme; the light value is
          // the inline fallback.
          base: 'rgb(var(--bg-base-rgb, 255 247 237) / <alpha-value>)',
          DEFAULT: 'rgb(var(--bg-surface-rgb, 250 250 249) / <alpha-value>)',
          nav: 'var(--bg-nav)',
          elevated: 'var(--bg-elevated)',
          sunken: 'var(--bg-sunken)',
          overlay: 'var(--bg-overlay)',
          brand: 'var(--bg-brand)',
          'brand-hover': 'var(--bg-brand-hover)',
          'brand-subtle': 'var(--bg-brand-subtle)',
        },
        fg: {
          DEFAULT: 'var(--fg-primary)',
          secondary: 'var(--fg-secondary)',
          muted: 'var(--fg-muted)',
          placeholder: 'var(--fg-placeholder)',
          inverse: 'var(--fg-inverse)',
          brand: 'var(--fg-brand)',
          'brand-strong': 'var(--fg-brand-strong)',
          success: 'var(--fg-success)',
          error: 'rgb(var(--fg-error-rgb, 184 64 75) / <alpha-value>)',
          warning: 'var(--fg-warning)',
          info: 'var(--fg-info)',
        },
        line: {
          subtle: 'rgb(var(--border-subtle-rgb, 245 235 216) / <alpha-value>)',
          DEFAULT: 'var(--border-default)',
          strong: 'var(--border-strong)',
          brand: 'rgb(var(--border-brand-rgb, 253 186 116) / <alpha-value>)',
          error: 'var(--border-error)',
        },
        ink: {
          950: '#2C1E12',
          900: '#382718',
          850: '#4A3320',
          800: '#6e5138',
          700: '#7D5F42',
          600: '#936B49',
          400: '#C9A276',
          300: '#E3C39C',
          200: '#F3DDBF',
          100: '#FBEBD3',
          50: '#FFF5E1',
        },
        amber: {
          950: '#3D2410',
          900: '#4A3320',
          700: '#B8652C',
          500: '#D97F3E',
          400: '#F5B07E',
          300: '#F8C09A',
          200: '#FECFAD',
          100: '#FFE9D4',
        },
        jade: {
          900: '#052213',
          700: '#0A5C30',
          500: '#16A257',
          400: '#22C76E',
          200: '#86EBB4',
        },
        crimson: {
          900: '#220408',
          700: '#6B0A18',
          500: '#C41230',
          400: '#E8203C',
          200: '#F8A0AB',
        },
        sapphire: {
          900: '#050E22',
          700: '#0A236B',
          400: '#2C6EF0',
          200: '#9CBCF8',
        },
        topaz: {
          900: '#1A1000',
          400: '#E8A020',
          200: '#F8D890',
        },
      },
      fontFamily: {
        display: ['var(--font-mitr)', 'Quicksand', 'sans-serif'],
        ui: ['var(--font-noto-sans-thai-looped)', 'Nunito', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'Fira Code', 'Courier New', 'monospace'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1.5', letterSpacing: '+0.02em' }],
        sm: ['0.875rem', { lineHeight: '1.5', letterSpacing: '+0.01em' }],
        base: ['1rem', { lineHeight: '1.6', letterSpacing: '0' }],
        lg: ['1.125rem', { lineHeight: '1.5', letterSpacing: '-0.01em' }],
        xl: ['1.25rem', { lineHeight: '1.4', letterSpacing: '-0.02em' }],
        '2xl': ['1.5rem', { lineHeight: '1.3', letterSpacing: '-0.02em' }],
        '3xl': ['1.875rem', { lineHeight: '1.25', letterSpacing: '-0.03em' }],
        '4xl': ['2.25rem', { lineHeight: '1.2', letterSpacing: '-0.03em' }],
        '5xl': ['3rem', { lineHeight: '1.1', letterSpacing: '-0.04em' }],
        '6xl': ['3.75rem', { lineHeight: '1.05', letterSpacing: '-0.04em' }],
      },
      spacing: {
        px: '1px',
        '0.5': '0.125rem',
        '1': '0.25rem',
        '1.5': '0.375rem',
        '2': '0.5rem',
        '2.5': '0.625rem',
        '3': '0.75rem',
        '4': '1rem',
        '5': '1.25rem',
        '6': '1.5rem',
        '8': '2rem',
        '10': '2.5rem',
        '12': '3rem',
        '16': '4rem',
        '20': '5rem',
        '24': '6rem',
        '32': '8rem',
      },
      borderRadius: {
        none: '0',
        xs: '6px',
        sm: '10px',
        md: '16px',
        lg: '22px',
        xl: '28px',
        '2xl': '32px',
        '3xl': '36px',
        full: '9999px',
      },
      boxShadow: {
        /* Clay elevation reads tokens.css, not literals. The utilities used to
           carry frozen light-mode recipes whose top-left inset was
           `rgba(255,255,255,0.95)`; in the dark theme that painted a bright
           #CDC6C1 rim along the top/left of every raised surface (measured on
           the category tiles and the ordering strip) while `.clay-card`, which
           already read the token, stayed matte. One owner for the recipe: the
           `--shadow-*` vars, which carry the light and dark variants. */
        'clay-xs': 'var(--shadow-clay-xs)',
        'clay-sm': 'var(--shadow-clay-sm)',
        clay: 'var(--shadow-clay)',
        'clay-lg': 'var(--shadow-clay-lg)',
        'clay-press': 'var(--shadow-clay-press)',
        // The pressed-field depth the search bars, thumbnails and count pills
        // already asked for. The CSS var carries the light/dark variant, so
        // the utility follows the theme (tokens.css owns both values).
        'inset-sm': 'var(--shadow-inset-sm)',
        'clay-brand': 'var(--shadow-clay-brand)',
        xs: '1px 2px 3px rgba(58,42,24,0.35)',
        sm: '2px 3px 6px rgba(58,42,24,0.4), 1px 1px 2px rgba(58,42,24,0.3)',
        md: '2px 5px 10px rgba(58,42,24,0.45), 1px 2px 4px rgba(58,42,24,0.35)',
        lg: '3px 9px 26px rgba(58,42,24,0.5), 2px 4px 9px rgba(58,42,24,0.4)',
        xl: '4px 16px 42px rgba(58,42,24,0.55), 3px 8px 17px rgba(58,42,24,0.45)',
        'brand-glow':
          '0 0 0 1px rgba(249,115,22,0.25), 0 4px 16px rgba(249,115,22,0.35), 0 8px 32px rgba(249,115,22,0.18)',
        'brand-glow-hover':
          '0 0 0 1px rgba(249,115,22,0.35), 0 4px 20px rgba(249,115,22,0.5), 0 12px 40px rgba(249,115,22,0.28)',
        'code-glow':
          '0 0 0 1px rgba(249,115,22,0.30), 0 2px 12px rgba(249,115,22,0.22), inset 0 1px 0 rgba(255,255,255,0.5)',
        'focus-ring': '0 0 0 2px var(--bg-base), 0 0 0 4px rgba(249,115,22,0.6)',
      },
      transitionDuration: {
        instant: 'var(--duration-instant, 80ms)',
        fast: 'var(--duration-fast, 150ms)',
        default: 'var(--duration-default, 200ms)',
        moderate: 'var(--duration-moderate, 300ms)',
        slow: 'var(--duration-slow, 400ms)',
        deliberate: 'var(--duration-deliberate, 600ms)',
        interactive: 'var(--duration-interactive, 550ms)',
      },
      transitionTimingFunction: {
        'out-quart': 'cubic-bezier(0.25, 1, 0.5, 1)',
        'in-quart': 'cubic-bezier(0.5, 0, 0.75, 0)',
        'ease-out': 'cubic-bezier(0, 0, 0.2, 1)',
        spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
      screens: {
        xs: '320px',
        sm: '480px',
        md: '768px',
        lg: '1024px',
        xl: '1280px',
        '2xl': '1536px',
      },
      maxWidth: {
        content: '1280px',
        prose: '680px',
      },
      animation: {
        'glow-pulse': 'glow-pulse 3s cubic-bezier(0.4,0,0.2,1) infinite',
        shimmer: 'shimmer 1.5s linear infinite',
        // Route/page entry is NOT defined here. It lives only in globals.css
        // `.page-enter` (honors --animate-page-duration, keeps no retained
        // transform). A second `animate-page-enter` utility used to shadow it
        // with a different duration — one owner is the rule.
        'modal-enter': 'modal-enter 300ms cubic-bezier(0.25,1,0.5,1)',
        'modal-exit': 'modal-exit 250ms cubic-bezier(0.4, 0, 1, 1) both',
        'toast-enter': 'toast-enter 300ms cubic-bezier(0.25,1,0.5,1)',
        'toast-exit': 'toast-exit 250ms cubic-bezier(0.4, 0, 1, 1) both',
        'copy-bounce': 'copy-bounce 300ms cubic-bezier(0.34,1.56,0.64,1)',
        'squish-press': 'squish-press 450ms cubic-bezier(0.34,1.56,0.64,1)',
        'grass-sway': 'grass-sway 5s ease-in-out infinite',
        'hamster-peek': 'hamster-peek 3.5s cubic-bezier(0.34,1.56,0.64,1) infinite',
        'clay-bounce': 'clay-bounce 1.1s cubic-bezier(0.34,1.56,0.64,1) infinite',
        // No `both`: the end keyframe IS the element's natural state, and a
        // retained transform/opacity here would leave a containing block on
        // whatever it is applied to.
        'seed-pop': 'seed-pop 550ms cubic-bezier(0.34,1.56,0.64,1)',
      },
      keyframes: {
        'glow-pulse': {
          '0%, 100%': {
            boxShadow:
              '0 0 0 1px rgba(249,115,22,0.15), 0 4px 16px rgba(249,115,22,0.25), 0 8px 32px rgba(249,115,22,0.12)',
          },
          '50%': {
            boxShadow:
              '0 0 0 1px rgba(249,115,22,0.25), 0 4px 20px rgba(249,115,22,0.4), 0 12px 40px rgba(249,115,22,0.2)',
          },
        },
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
        'modal-enter': {
          from: { opacity: '0', transform: 'scale(0.95) translateY(8px)' },
          to: { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        'modal-exit': {
          from: { opacity: '1', transform: 'scale(1) translateY(0)' },
          to: { opacity: '0', transform: 'scale(0.95) translateY(8px)' },
        },
        'toast-enter': {
          from: { opacity: '0', transform: 'translateY(100%) scale(0.95)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'toast-exit': {
          from: { opacity: '1', transform: 'translateY(0) scale(1)' },
          to: { opacity: '0', transform: 'translateY(100%) scale(0.95)' },
        },
        'copy-bounce': {
          '0%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.15)' },
          '70%': { transform: 'scale(0.95)' },
          '100%': { transform: 'scale(1)' },
        },
        'squish-press': {
          '0%': { transform: 'scale(1)' },
          '35%': { transform: 'scale(0.94, 0.9)' },
          '70%': { transform: 'scale(1.03, 1.05)' },
          '100%': { transform: 'scale(1)' },
        },
        'grass-sway': {
          '0%, 100%': { transform: 'rotate(-2deg)' },
          '50%': { transform: 'rotate(2.5deg)' },
        },
        'hamster-peek': {
          '0%, 15%': { transform: 'translateY(14px) rotate(0deg)' },
          '35%, 55%': { transform: 'translateY(0px) rotate(-4deg)' },
          '75%, 100%': { transform: 'translateY(14px) rotate(0deg)' },
        },
        'clay-bounce': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        'seed-pop': {
          '0%': { opacity: '0', transform: 'scale(0)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
