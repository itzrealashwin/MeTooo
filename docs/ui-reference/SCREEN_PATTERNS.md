# Metooo Screen Patterns

All screens in Metooo follow the structural conventions established in the Master Reference (`apps/frontend/src/features/home/HomePage.tsx` inside `apps/frontend/src/components/layout/AppShell.tsx`).

## 1. Standard Feature Page Composition

```text
AppShell (bg-slate-950, centered max-w-md, px-4 py-6)
├── Header (brand logo + title + Pune Metro line dots)
├── Main (<main className="flex-1">)
│   └── Feature View (space-y-4)
│       ├── Hero / Context Card (optional violet-to-sky subtle gradient + icon chip + h1)
│       └── Action / Status Card(s) (Card + section header h2 + inset rows + footer metadata)
└── Footer (border-t border-slate-800/80, text-xs text-slate-500)
```

## 2. Hero / Context Card Pattern

Used at the top of a screen to orient the commuter (from `HomePage.tsx`):

- Container: `<Card className="border-violet-800/50 bg-gradient-to-br from-violet-950/60 via-slate-900 to-sky-950/40">`
- Icon chip: `flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300` with a `h-5 w-5` Lucide icon.
- Heading: `<h1 className="text-base font-semibold text-white">`
- Description: `<p className="mt-1 text-sm leading-relaxed text-slate-300">`

## 3. Section Card with Action Header

- Header row: `mb-4 flex items-center justify-between`
  - Left: `h-4 w-4 text-sky-400` Lucide icon + `<h2 className="text-sm font-semibold text-slate-100">`
  - Right: Compact secondary action button (`Refresh`, `Filter`, etc.)
- Content rows: `space-y-3` containing inset rows (`rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3`) with icon (`h-4 w-4 text-slate-400`), two-line label (`text-sm font-medium text-slate-200` + `text-xs text-slate-400`), and trailing `Badge`.

## 4. State Patterns (Loading, Error, Recovery)

- **Inline Loading State:** Keep layout geometry stable and show `<Badge variant="neutral">Checking</Badge>` (or animate action icon with `animate-spin` while `disabled`).
- **Inline API Error Banner:** Render below the affected rows using `mt-3 rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-300`.
- **Full-Screen Unhandled Crash Fallback:** Handled automatically at the root by `ErrorBoundary` (`apps/frontend/src/components/layout/ErrorBoundary.tsx`).
