# Metooo UI Reference System

This directory is the single source of truth for **Metooo**'s visual identity, layout structure, design tokens, and reusable React UI components.

## Master UI Reference

- **Primary Reference Screen:** `apps/frontend/src/features/home/HomePage.tsx`
- **Application Shell:** `apps/frontend/src/components/layout/AppShell.tsx`
- **Fallback / Error Shell:** `apps/frontend/src/components/layout/ErrorBoundary.tsx`
- **Token Sources:**
  - CSS & Tailwind v4 `@theme`: `apps/frontend/src/styles/index.css`
  - TypeScript Token Mirror: `apps/frontend/src/config/design-tokens.ts`

> **Screenshot Note:** No static screenshot image (`master-reference.png`) has been captured yet. Always inspect the live code in `HomePage.tsx` and `AppShell.tsx` (or run `npm run dev:frontend` at `http://localhost:5173`) as the visual reference.

## Documents in This Suite

| Document                                       | Purpose                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------- |
| [UI_GUIDELINES.md](./UI_GUIDELINES.md)         | Master design direction, layout rules, responsive behavior, and Do's / Don'ts |
| [DESIGN_TOKENS.md](./DESIGN_TOKENS.md)         | Exact HEX colors, typography scale, spacing, radii, shadows, and icon sizes   |
| [COMPONENT_CATALOG.md](./COMPONENT_CATALOG.md) | Audit of existing reusable components and rules for adding future primitives  |
| [SCREEN_PATTERNS.md](./SCREEN_PATTERNS.md)     | Page structure, card composition, status rows, loading, and error patterns    |

## Core Rule

Every future module, page, dialog, or component in `apps/frontend` must follow [UI_GUIDELINES.md](./UI_GUIDELINES.md) and reuse the components and tokens defined here. Never invent a parallel visual identity.
