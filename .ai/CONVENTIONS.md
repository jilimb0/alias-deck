# Conventions: AliasDeck

- Pure domain logic (`src/domain/*.ts`) must have zero React/DOM dependencies and 100% Vitest coverage.
- Keep components accessible (WAI-ARIA roles, keyboard shortcuts `ArrowRight`/`ArrowLeft`, `prefers-reduced-motion`).
- Use Biome for linting/formatting (`pnpm lint`).
