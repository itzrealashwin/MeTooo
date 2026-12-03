# Metooo — AI Engineering & UI Consistency Instructions

This repository uses a centralized UI Reference System (`docs/ui-reference/`) to keep every Metooo frontend module visually unified and mobile-first.

## Mandatory Frontend UI Rules

1. **Follow the UI Guidelines:** Every new screen, page, dialog, or component must follow `docs/ui-reference/UI_GUIDELINES.md`.
2. **Inspect Before Creating:** Always inspect `apps/frontend/src/components/` and `docs/ui-reference/COMPONENT_CATALOG.md` before creating any new component.
3. **Reuse Components & Tokens:** Always reuse established components (`AppShell`, `Card`, `Badge`, `ErrorBoundary`, `cn`) and centralized design tokens (`apps/frontend/src/styles/index.css` and `apps/frontend/src/config/design-tokens.ts`).
4. **Never Invent a Visual Style:** Do not independently invent a new visual identity, light-mode theme, or alternative aesthetic.
5. **No Ad-Hoc Styling Values:** Do not introduce random colors, fonts, shadows, gradients, or border radii outside `docs/ui-reference/DESIGN_TOKENS.md`.
6. **Avoid Generic AI Dashboards:** Do not build multi-column admin dashboards, marketing sidebars, or bloated stat-card grids. Metooo is a focused mobile-first (`max-w-md`) Pune Metro utility.
7. **Consistent Page Framing & Rhythm:** Maintain consistent `AppShell` headers, `space-y-4` card stacks, `space-y-3` row lists, and `p-4` card padding (`docs/ui-reference/SCREEN_PATTERNS.md`).
8. **Consistent Responsive Behavior:** Design mobile-first inside the `max-w-md` centered column using `min-h-dvh` and touch-friendly tap targets.
9. **No Duplicate Components:** Never create duplicate cards, badges, buttons, or shells inside `apps/frontend/src/features/*/`.
10. **Protect Global Tokens:** Do not modify `apps/frontend/src/styles/index.css` or `apps/frontend/src/config/design-tokens.ts` without an explicit product or design requirement.
11. **Accessibility & Keyboard Focus:** Use semantic HTML controls (`<button>`, `<a>`, `<label>`), preserve keyboard navigation, visible focus states, disabled states, and `aria-label`/`title` attributes on icon-only controls.
12. **Preserve Business Logic:** Never alter API hooks, validation schemas, or domain logic unnecessarily when adjusting UI structure.
13. **Visual Belonging:** Every new module must look and feel like it belongs to the exact same Metooo application.

---

## Pre-Implementation Checklist (Mandatory Before Coding UI)

- [ ] Read `docs/ui-reference/UI_GUIDELINES.md` and `docs/ui-reference/DESIGN_TOKENS.md`.
- [ ] Check `docs/ui-reference/COMPONENT_CATALOG.md` and inspect `apps/frontend/src/components/` for existing reusable components.
- [ ] Review `apps/frontend/src/features/home/HomePage.tsx` (Master Reference) and `docs/ui-reference/SCREEN_PATTERNS.md` for layout structure.
- [ ] Confirm any new shared UI primitive belongs in `apps/frontend/src/components/ui/` rather than a feature folder.

## Post-Implementation UI Consistency Checklist (Mandatory Before Finishing)

- [ ] New screens render inside `AppShell` (`max-w-md`, `bg-slate-950`, `min-h-dvh`).
- [ ] Only established colors (`slate`, `violet`, `sky`, `emerald`, `amber`, `rose`), typography scale, radii (`rounded-2xl` / `rounded-xl` / `rounded-lg` / `rounded-full`), and `lucide-react` icon sizes (`14px`–`24px`) are used.
- [ ] Loading, empty, and error states match `HomePage.tsx` and `ErrorBoundary.tsx`.
- [ ] Interactive controls are keyboard accessible with clear disabled/focus states.
- [ ] `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` pass cleanly.
