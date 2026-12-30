# AliasDeck — Roadmap

> **Linear Project:** `AliasDeck` (`P-MAK-19`)  
> **Strategy Alignment:** Zero-backend Viral B2C / EdTech bridge alongside `FeedFlip` (см. `project-audit/MASTER_IMPROVEMENT_PLAN_2027.md`).

## Phase 1 — Core PWA & TMA MVP (Done — 2026-12-30)
- [x] Custom deck builder, 3 starter decks, and URL-safe `#deck=...` codec (`src/domain/deck.ts`)
- [x] Offline lecture-notes keyword extractor + client-side PDF text extractor + optional BYOK AI fallback (`src/domain/deck-generator.ts`, `src/domain/pdf-extract.ts`)
- [x] Team game engine with round timer, skip penalty, review step, and last-word steal rule (`src/domain/game-engine.ts`)
- [x] Zero-dependency QR SVG generator and Telegram Mini App WebApp integration (`src/domain/qr-svg.ts`, `src/tma/telegram.ts`)
- [x] Strict validation & tests (`pnpm validate`: 5/5 test files, 14/14 tests; `BROWSERSLIST="defaults" pnpm build`)

## Phase 2 — Zero-Backend Static Launch (`MAK-126`)
- [ ] Create remote GitHub repository and push `b139c8f` + `ROADMAP.md`
- [ ] Deploy static Vite bundle to Cloudflare Pages / Netlify
- [ ] Register Telegram Mini App in `@BotFather`
- [ ] Verify QR deck sharing (`#deck=...`) and PDF upload on iOS & Android

## Phase 3 — Organic GTM & Validation (`MAK-127`)
- [ ] Run 1 live session (history lecture or bar game) using QR deck sharing
- [ ] Record a 30s vertical demo clip and publish in 3–5 educator/event Telegram channels
- [ ] Evaluate organic deck-open signal before adding any backend, accounts, or monetization
