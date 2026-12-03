# Metooo Component Catalog

This catalog documents every reusable component currently in `apps/frontend/src` and defines the contract for adding missing UI primitives as functional modules are built.

## 1. Existing Reusable Components

| Component / Utility | Source Path                                             | Purpose & API                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AppShell`          | `apps/frontend/src/components/layout/AppShell.tsx`      | Mobile-first `max-w-md` layout wrapper with branded header (logo, subtitle, Purple/Aqua line dots), `<main>`, and footer. Props: `{ children: ReactNode }`.                               |
| `ErrorBoundary`     | `apps/frontend/src/components/layout/ErrorBoundary.tsx` | React class error boundary catching render exceptions and rendering a centered dark-slate recovery card with `AlertTriangle` icon and `Try again` CTA. Props: `{ children: ReactNode }`.  |
| `Card`              | `apps/frontend/src/components/ui/Card.tsx`              | Primary surface container (`rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-sm backdrop-blur`). Props: `{ children: ReactNode; className?: string }`.                      |
| `Badge`             | `apps/frontend/src/components/ui/Badge.tsx`             | Status pill (`rounded-full border px-2.5 py-0.5 text-xs font-medium`). Variants: `'neutral'                                                                                               | 'success'       | 'warning' | 'danger'`. Props: `{ variant?: BadgeVariant; children: ReactNode; className?: string }`. |
| `Button`            | `apps/frontend/src/components/ui/Button.tsx`            | Accessible interactive button (`primary` violet CTA and `secondary` slate compact button). Props: `ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary'                        | 'secondary' }`. |
| `Input`             | `apps/frontend/src/components/ui/Input.tsx`             | Dark-slate form input (`bg-slate-950/60`, `rounded-xl`, `border-slate-800` or `border-rose-700/70` error state). Props: `InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }`. |
| `cn`                | `apps/frontend/src/lib/utils/cn.ts`                     | Conditional class-name joiner filtering falsy values.                                                                                                                                     |

## 2. Established Inline Interactive Patterns

Where a dedicated primitive has not yet been extracted (intentionally kept minimal in the foundation phase), reuse these exact visual recipes or promote them once into `apps/frontend/src/components/ui/`:

- **Primary CTA Button** (established in `ErrorBoundary.tsx`):
  `inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500`
- **Compact Secondary Button** (established in `HomePage.tsx`):
  `inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50`
- **Inset Status / Data Row** (established in `HomePage.tsx`):
  `flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3`
- **Inline Error Alert** (established in `HomePage.tsx`):
  `rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-300`

## 3. Component Audit (Not Yet Implemented)

The following UI primitives do **not** exist yet and must only be created in `apps/frontend/src/components/ui/` when required by an upcoming functional module—never duplicated inside `src/features/*/`:

- **Tabs / Tables / Pagination / Breadcrumbs:** Build mobile-first (`max-w-md` friendly—prefer stacked cards/list rows over wide horizontal tables on mobile) using `slate-900/80` surfaces and `violet-600` active states.
- **Dialogs / Drawers / Tooltips:** Use `bg-slate-900 border border-slate-800 rounded-2xl shadow-lg` matching `ErrorBoundary`.
- **Loading & Empty States:** Use `Badge` neutral state (`Checking`) or subtle `animate-spin` `lucide-react` icons (`RefreshCw`/`Loader2`) for loading, and centered `Card` copy with `text-slate-400` for empty states.
