# Metooo Design Tokens

All design tokens are centralized in:

- **CSS & Tailwind v4 `@theme`:** `apps/frontend/src/styles/index.css`
- **TypeScript Constants:** `apps/frontend/src/config/design-tokens.ts`

## 1. Color Palette (Verified HEX Values)

### Surfaces & Backgrounds

| Token / Usage                  | Tailwind Class    | Value                                     |
| ------------------------------ | ----------------- | ----------------------------------------- |
| Page Canvas                    | `bg-slate-950`    | `#020617`                                 |
| Card Surface                   | `bg-slate-900/80` | `#0f172a` (80% opacity + `backdrop-blur`) |
| Solid Surface (Error Modal)    | `bg-slate-900`    | `#0f172a`                                 |
| Nested Row Surface             | `bg-slate-950/60` | `#020617` (60% opacity)                   |
| Compact Button / Neutral Badge | `bg-slate-800`    | `#1e293b`                                 |

### Borders

| Usage                           | Tailwind Class         | Value                   |
| ------------------------------- | ---------------------- | ----------------------- |
| Default Card & Row Border       | `border-slate-800`     | `#1e293b`               |
| Compact Button / Neutral Border | `border-slate-700`     | `#334155`               |
| Brand Hero Card Border          | `border-violet-800/50` | `#5b21b6` (50% opacity) |
| Error Banner Border             | `border-rose-900/60`   | `#881337` (60% opacity) |

### Typography Colors

| Usage                        | Tailwind Class   | Value     |
| ---------------------------- | ---------------- | --------- |
| Brand / Hero Headings        | `text-white`     | `#ffffff` |
| Section Headings / Body Base | `text-slate-100` | `#f1f5f9` |
| Row Titles / Button Labels   | `text-slate-200` | `#e2e8f0` |
| Primary Body Copy / Code     | `text-slate-300` | `#cbd5e1` |
| Subtitles / Metadata / Icons | `text-slate-400` | `#94a3b8` |
| Footer Copyright / Captions  | `text-slate-500` | `#64748b` |

### Brand Accents (Pune Metro Lines)

| Line            | Usage                                                                                          | Value                    |
| --------------- | ---------------------------------------------------------------------------------------------- | ------------------------ |
| **Purple Line** | Browser `theme-color` (`index.html`), logo mark bg (`metooo-mark.svg`), `--color-brand-purple` | `#5b21b6` (`violet-800`) |
| **Purple Line** | Primary CTA (`bg-violet-600`, `--color-brand-purple-action`)                                   | `#7c3aed` (`violet-600`) |
| **Purple Line** | Indicator dot & CTA hover (`bg-violet-500`, `--color-brand-purple-accent`)                     | `#8b5cf6` (`violet-500`) |
| **Purple Line** | Hero icon foreground (`text-violet-300`)                                                       | `#c4b5fd` (`violet-300`) |
| **Aqua Line**   | Logo mark window (`metooo-mark.svg`), `--color-brand-aqua`                                     | `#0ea5e9` (`sky-500`)    |
| **Aqua Line**   | Indicator dot & section header icon (`text-sky-400`, `--color-brand-aqua-accent`)              | `#38bdf8` (`sky-400`)    |

### Semantic Status Colors

| State   | Surface                         | Text                           | Border                              |
| ------- | ------------------------------- | ------------------------------ | ----------------------------------- |
| Neutral | `bg-slate-800` (`#1e293b`)      | `text-slate-200` (`#e2e8f0`)   | `border-slate-700` (`#334155`)      |
| Success | `bg-emerald-950/80` (`#022c22`) | `text-emerald-300` (`#6ee7b7`) | `border-emerald-700/70` (`#047857`) |
| Warning | `bg-amber-950/80` (`#451a03`)   | `text-amber-300` (`#fcd34d`)   | `border-amber-700/70` (`#b45309`)   |
| Danger  | `bg-rose-950/80` (`#4c0519`)    | `text-rose-300` (`#fda4af`)    | `border-rose-700/70` (`#be123c`)    |

## 2. Typography

- **Font Family (`--font-sans`):** `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- **Scale:**
  - Brand title / Modal heading: `text-lg` (`18px` / `1.125rem`), `font-bold` or `font-semibold`
  - Page hero heading (`h1`): `text-base` (`16px` / `1rem`), `font-semibold`
  - Section heading (`h2`) & row titles: `text-sm` (`14px` / `0.875rem`), `font-semibold` / `font-medium`
  - Body text: `text-sm` (`14px` / `0.875rem`), `leading-relaxed`
  - Captions, badges, metadata, footer: `text-xs` (`12px` / `0.75rem`)

## 3. Spacing, Radii, Shadows & Icons

- **Container Max Width:** `max-w-md` (`28rem` / `448px`), horizontal padding `px-4` (`16px`), vertical padding `py-6` (`24px`).
- **Spacing Rhythm:** `space-y-4` (`16px`) between cards; `space-y-3` (`12px`) between rows inside cards; `p-4` (`16px`) default card padding; `p-6` (`24px`) standalone modal/error card padding.
- **Border Radii:**
  - Cards & fallback containers: `rounded-2xl` (`16px`)
  - List rows, icon chips, logo mark, primary CTAs: `rounded-xl` (`12px`)
  - Compact action buttons & inline alert banners: `rounded-lg` (`8px`)
  - Badges, indicator dots, status icon circles: `rounded-full`
- **Shadows:** `shadow-sm` (cards), `shadow` (logo mark), `shadow-lg` (standalone error modal).
- **Icons (`lucide-react`):**
  - `h-3.5 w-3.5` (`14px`): compact buttons
  - `h-4 w-4` (`16px`): section headers, list rows, primary buttons
  - `h-5 w-5` (`20px`): hero icon container
  - `h-6 w-6` (`24px`): standalone status/error circle
