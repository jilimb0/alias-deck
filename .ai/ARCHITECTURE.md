# Architecture: AliasDeck

## 1. Identity & Domain
AliasDeck — Custom-dictionary Alias party game PWA and Telegram Mini App for bar lectures, classrooms, and team events.
- **Status:** active
- **Core Domain:** `deck`, `card`, `game_round`, `team`

## 2. Stack & Runtime
- **Runtime:** TypeScript (`strict: true`), React 19, Vite 8, Vitest, Biome, pure CSS with `--tg-theme-*` adaptive variables.
- **Directories:** `src/domain`, `src/tma`, `src`

## 3. Structural Invariants
- All deck sharing uses URL-safe base64 hash encoding (`#deck=...`) with zero mandatory backend storage (`ADR-0001`).
- Offline deterministic lecture/notes extraction (`extractDeckFromText`) works without any API key; optional BYOK LLM calls enforce an 8s `AbortController` timeout and fall back to local extraction (`ADR-0001`).
- Zero external font/CDN leaks and zero `window` access without `typeof window !== 'undefined'` guards.

## 4. Active ADRs
- **[ADR-0001](.ai/adr/0001-local-first-tma-and-ai-deck-generation.md)** (`src/**`): Local-first custom decks, URL-hash sharing, offline lecture extractor, and optional BYOK LLM generation with 8s timeout.
