/**
 * Centralized UI Design Tokens for Metooo.
 * Mirrors the exact Tailwind CSS v4 tokens and CSS variables in `src/styles/index.css`.
 * Do not modify tokens without an explicit product or design requirement.
 */
export const METOOO_DESIGN_TOKENS = {
  colors: {
    canvas: '#020617', // slate-950
    surface: '#0f172a', // slate-900
    surfaceElevated: '#1e293b', // slate-800
    borderSubtle: '#1e293b', // slate-800
    borderStrong: '#334155', // slate-700
    textPrimary: '#ffffff',
    textBody: '#f1f5f9', // slate-100
    textSecondary: '#cbd5e1', // slate-300
    textMuted: '#94a3b8', // slate-400
    textDim: '#64748b', // slate-500
    brandPurple: {
      theme: '#5b21b6', // violet-800 (meta theme-color & logo bg)
      action: '#7c3aed', // violet-600
      accent: '#8b5cf6', // violet-500
      softText: '#c4b5fd', // violet-300
    },
    brandAqua: {
      primary: '#0ea5e9', // sky-500 (logo window)
      accent: '#38bdf8', // sky-400
    },
    semantic: {
      successText: '#6ee7b7', // emerald-300
      successBorder: '#047857', // emerald-700
      warningText: '#fcd34d', // amber-300
      warningBorder: '#b45309', // amber-700
      dangerText: '#fda4af', // rose-300
      dangerIcon: '#fb7185', // rose-400
      dangerBorder: '#be123c', // rose-700
    },
  },
  typography: {
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    scale: {
      brandTitle: '1.125rem', // text-lg (18px)
      pageHeading: '1rem', // text-base (16px)
      sectionHeading: '0.875rem', // text-sm (14px)
      body: '0.875rem', // text-sm (14px)
      caption: '0.75rem', // text-xs (12px)
    },
  },
  layout: {
    shellMaxWidth: '28rem', // max-w-md (448px)
    shellPaddingX: '1rem', // px-4 (16px)
    shellPaddingY: '1.5rem', // py-6 (24px)
    sectionGap: '1rem', // space-y-4 (16px)
    listGap: '0.75rem', // space-y-3 (12px)
  },
  radii: {
    card: '1rem', // rounded-2xl (16px)
    rowAndButton: '0.75rem', // rounded-xl (12px)
    compactActionAndAlert: '0.5rem', // rounded-lg (8px)
    pill: '9999px', // rounded-full
  },
  shadows: {
    card: '0 1px 2px 0 rgb(0 0 0 / 0.05)', // shadow-sm
    logo: '0 1px 3px 0 rgb(0 0 0 / 0.1)', // shadow
    modal: '0 10px 15px -3px rgb(0 0 0 / 0.1)', // shadow-lg
  },
  iconSizes: {
    compactButton: '0.875rem', // h-3.5 w-3.5 (14px)
    inlineRow: '1rem', // h-4 w-4 (16px)
    heroChip: '1.25rem', // h-5 w-5 (20px)
    standaloneStatus: '1.5rem', // h-6 w-6 (24px)
  },
} as const;

export type MetoooDesignTokens = typeof METOOO_DESIGN_TOKENS;
