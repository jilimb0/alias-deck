# ADR-0001: Local-First TMA & AI Deck Generation

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies-To:** `src/**`

## Context
Lecturers, teachers, and bar-quiz hosts need to create custom Alias dictionaries from their own notes and share them instantly with a room without forcing players to install a native app or create accounts.

## Decision
1. **Local-First Storage & URL-Hash Sharing:** Custom decks live in `localStorage` and serialize into URL-safe base64 `#deck=...` share links so any player or Telegram Mini App user can import a deck in one tap with zero backend.
2. **Deterministic Offline Extractor + Optional BYOK LLM:** `extractDeckFromText` extracts terms from pasted lecture notes or `.txt`/`.md` files deterministically offline. Optional BYOK OpenAI-compatible generation uses an 8s `AbortController` timeout and falls back gracefully to local extraction.

## Rejected Alternatives
- **Mandatory cloud database:** Adds auth friction and hosting cost for a party/classroom utility.
