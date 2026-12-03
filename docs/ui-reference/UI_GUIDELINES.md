# Metooo UI Guidelines

## 1. Master Design Direction

Metooo is a **mobile-first, dark-slate utility interface** tailored for **Pune Metro** commuters using mobile browsers on the **Purple Line** and **Aqua Line**.

- **Tone & Aesthetic:** High-contrast dark canvas (`slate-950`), translucent layered slate cards (`slate-900/80` with `backdrop-blur`), crisp 1px borders (`slate-800`), and restrained Pune Metro dual-line accents (Violet/Purple + Sky/Aqua).
- **Anti-Bloat Principle:** No multi-column admin sidebars, no marketing landing bloat, no random gradients or neon glow effects. Screens must feel fast, thumb-friendly, and readable inside bright or dim metro coaches.

## 2. Page Layout & Hierarchy

All application routes render inside `AppShell` (`apps/frontend/src/components/layout/AppShell.tsx`):

1. **Outer Canvas:** `min-h-dvh bg-slate-950 text-slate-100`
2. **Centered Mobile Column:** `mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-6` (`max-w-md` = `448px` centered on tablets/desktops; edge-to-edge on phones).
3. **Header:** Compact single-row flex header (`mb-6 flex items-center justify-between`) with:
   - Left: `40x40` (`h-10 w-10`) `metooo-mark.svg` (`rounded-xl shadow`) + brand title (`Metooo`, `text-lg font-bold tracking-tight text-white`) and short subtitle (`text-xs text-slate-400`).
   - Right: Subtle contextual status or Pune Metro line indicator dots (`h-2.5 w-2.5 rounded-full bg-violet-500` and `bg-sky-400`).
4. **Main Content (`<main className="flex-1">`):** Vertical stack of `Card` sections separated by `space-y-4`.
5. **Footer:** Subtle top-bordered footer (`mt-8 border-t border-slate-800/80 pt-4 text-center text-xs text-slate-500`).

## 3. Responsive Behavior

- **Mobile-First Single Column (`< 448px` to desktop):** The `max-w-md` (`28rem`) container naturally adapts to all mobile phones and centers cleanly on tablets and desktops without shifting into multi-column desktop dashboards.
- **Touch Targets:** Interactive rows and primary buttons must remain comfortably tappable (`px-4 py-2.5` for primary CTAs, `px-3.5 py-3` for list rows, `px-2.5 py-1` for compact header card actions).
- **Viewport Height:** Always use `min-h-dvh` rather than `min-h-screen` to handle mobile browser address bar resizing properly.

## 4. Accessibility & Interactive States

- **Keyboard & Focus:** Use native `<button type="button">` / `<a href>` elements with visible focus styling; never attach `onClick` to non-semantic `<div>` elements without full keyboard/ARIA support.
- **Disabled States:** Apply `disabled:opacity-50` and `disabled` attribute while async mutations/refetches are in flight.
- **Color Contrast:** Keep primary text `text-white` / `text-slate-100` on `slate-900`/`slate-950` surfaces; never place dark text on dark surfaces or low-contrast `slate-600` for essential instructions.
- **Icons:** Use `lucide-react` exclusively (`14px`–`24px`), pairing icons with clear text labels or `aria-label`/`title` attributes.

## 5. Do's and Don'ts

### Do

- Reuse `AppShell`, `Card`, `Badge`, `ErrorBoundary`, and `cn` before writing new markup.
- Use Tailwind utilities mapped to the existing `slate`, `violet` (Purple Line), `sky` (Aqua Line), `emerald`, `amber`, and `rose` palettes.
- Keep card stacking rhythm at `space-y-4` and inner list row spacing at `space-y-3`.
- Surface clear Loading, Empty, and Error states inline or via `ErrorBoundary`.

### Don't

- Do **not** introduce light-mode white backgrounds, sidebars, or generic AI admin dashboard grids.
- Do **not** invent new font families, arbitrary HEX colors, heavy drop shadows (`shadow-2xl`), or mixed corner radii (`rounded-3xl` mixed with `rounded-sm`).
- Do **not** duplicate existing components (`Card`, `Badge`, `AppShell`) inside feature folders.
- Do **not** modify `apps/frontend/src/styles/index.css` or `apps/frontend/src/config/design-tokens.ts` without an explicit requirement.
