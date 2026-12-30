import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type AliasDeck,
  type DeckLanguage,
  decodeDeckFromShareHash,
  encodeDeckToShareHash,
  STARTER_DECKS,
} from "./domain/deck.js";
import { generateDeckWithOptionalAi } from "./domain/deck-generator.js";
import {
  type AliasGameState,
  advanceTurn,
  computeRoundDelta,
  createGameState,
  finishRound,
  recordCardOutcome,
  resolveLastWordSteal,
  startRound,
  toggleRoundReviewItem,
} from "./domain/game-engine.js";
import { extractTextFromPdfBytes } from "./domain/pdf-extract.js";
import { generateQrSvg } from "./domain/qr-svg.js";
import { initTelegramMiniApp, triggerHaptic } from "./tma/telegram.js";

const STORAGE_KEY = "alias_deck_custom_decks_v1";

type Tab = "play" | "studio";

function loadSavedDecks(): AliasDeck[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AliasDeck[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function App() {
  const [customDecks, setCustomDecks] = useState<AliasDeck[]>(loadSavedDecks);
  const allDecks = useMemo(() => [...customDecks, ...STARTER_DECKS], [customDecks]);

  const [selectedDeckId, setSelectedDeckId] = useState<string>(STARTER_DECKS[0]?.id ?? "");
  const [tab, setTab] = useState<Tab>("play");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Game setup
  const [teamInput, setTeamInput] = useState("Історики, Бармени");
  const [targetScore, setTargetScore] = useState(20);
  const [roundDurationSec, setRoundDurationSec] = useState(60);
  const [skipPenalty, setSkipPenalty] = useState(true);
  const [gameState, setGameState] = useState<AliasGameState | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(60);

  // Studio form
  const [newTitle, setNewTitle] = useState("");
  const [newLanguage, setNewLanguage] = useState<DeckLanguage>("uk");
  const [rawNotes, setRawNotes] = useState("");
  const [aiEndpoint, setAiEndpoint] = useState("");
  const [aiKey, setAiKey] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [qrShare, setQrShare] = useState<{ title: string; url: string; svg: string } | null>(null);

  const selectedDeck = useMemo(
    () => allDecks.find((d) => d.id === selectedDeckId) ?? allDecks[0],
    [allDecks, selectedDeckId],
  );

  // TMA init & shared deck import from URL hash
  useEffect(() => {
    initTelegramMiniApp();
    if (typeof window === "undefined") return;
    const imported = decodeDeckFromShareHash(window.location.hash);
    if (imported) {
      setCustomDecks((prev) => {
        if (prev.some((d) => d.id === imported.id)) return prev;
        const next = [imported, ...prev];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return next;
      });
      setSelectedDeckId(imported.id);
      setStatusMsg(`Imported shared deck "${imported.title}" (${imported.cards.length} cards).`);
    }
  }, []);

  // Round countdown timer
  useEffect(() => {
    if (!gameState || gameState.phase !== "playing") return;
    if (secondsLeft <= 0) {
      setGameState((prev) => (prev ? finishRound(prev) : prev));
      return;
    }
    const timer = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [gameState, secondsLeft]);

  const handleCardAction = useCallback((outcome: "guessed" | "skipped") => {
    triggerHaptic(outcome === "guessed" ? "success" : "light");
    setGameState((prev) => (prev ? recordCardOutcome(prev, outcome) : prev));
  }, []);

  // Keyboard shortcuts during active play
  useEffect(() => {
    if (!gameState || gameState.phase !== "playing") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        handleCardAction("guessed");
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        handleCardAction("skipped");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gameState, handleCardAction]);

  const handleStartGame = () => {
    setErrorMsg(null);
    if (!selectedDeck || selectedDeck.cards.length < 3) {
      setErrorMsg("Please select or create a deck with at least 3 cards.");
      return;
    }
    const names = teamInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length < 2) {
      setErrorMsg("Enter at least 2 team names separated by commas.");
      return;
    }
    setGameState(
      createGameState({
        deck: selectedDeck,
        teamNames: names,
        targetScore,
        roundDurationSec,
        skipPenalty,
      }),
    );
  };

  const handleBeginRound = () => {
    if (!gameState) return;
    setSecondsLeft(gameState.roundDurationSec);
    setGameState(startRound(gameState));
  };

  const handleGenerateDeck = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!rawNotes.trim()) {
      setErrorMsg("Paste lecture notes, terms, or a word list first.");
      return;
    }

    setIsGenerating(true);
    try {
      const result = await generateDeckWithOptionalAi({
        title: newTitle.trim() || "Custom Lecture Deck",
        language: newLanguage,
        rawText: rawNotes,
        endpoint: aiEndpoint.trim() || undefined,
        apiKey: aiKey.trim() || undefined,
      });

      if (result.deck.cards.length === 0) {
        setErrorMsg('Could not extract any cards. Add one term per line or "Term: hint".');
        return;
      }

      setCustomDecks((prev) => {
        const next = [result.deck, ...prev];
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        }
        return next;
      });
      setSelectedDeckId(result.deck.id);
      setRawNotes("");
      setNewTitle("");
      setTab("play");
      setStatusMsg(
        `Created "${result.deck.title}" with ${result.deck.cards.length} cards (${result.source}).`,
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const text = file.name.toLowerCase().endsWith(".pdf")
        ? await extractTextFromPdfBytes(new Uint8Array(await file.arrayBuffer()))
        : await file.text();
      setRawNotes(text);
      if (!newTitle) {
        setNewTitle(file.name.replace(/\.[^.]+$/, ""));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to read file.");
    }
  };

  const handleShareDeck = async (deck: AliasDeck) => {
    const hash = encodeDeckToShareHash(deck);
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${window.location.pathname}${hash}`
        : hash;
    try {
      const svg = generateQrSvg(shareUrl);
      setQrShare({ title: deck.title, url: shareUrl, svg });
    } catch {
      setQrShare(null);
    }
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setStatusMsg(`Copied share link for "${deck.title}"!`);
        return;
      } catch {
        // Fallback below
      }
    }
    setStatusMsg(`Share hash ready: ${hash.slice(0, 42)}…`);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>AliasDeck</h1>
          <p className="subtitle">Custom dictionaries for bar lectures, classes &amp; parties</p>
        </div>
        <nav className="tabs" aria-label="Main navigation">
          <button
            type="button"
            className={`btn ${tab === "play" ? "btn-primary" : ""}`}
            onClick={() => setTab("play")}
          >
            Play
          </button>
          <button
            type="button"
            className={`btn ${tab === "studio" ? "btn-primary" : ""}`}
            onClick={() => setTab("studio")}
          >
            Deck Studio
          </button>
        </nav>
      </header>

      {statusMsg && (
        <div className="banner-info" role="status">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="banner-error" role="alert">
          {errorMsg}
        </div>
      )}

      {tab === "studio" ? (
        <section className="card-panel" aria-label="Deck Studio">
          <h2>Create Custom Dictionary</h2>
          <form onSubmit={handleGenerateDeck} className="deck-list">
            <label>
              <span className="subtitle">Deck Title</span>
              <input
                className="input"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Гетьманщина XVII ст. (Лекція #3)"
              />
            </label>

            <div className="row-between">
              <label style={{ flex: 1 }}>
                <span className="subtitle">Language</span>
                <select
                  className="select"
                  value={newLanguage}
                  onChange={(e) => setNewLanguage(e.target.value as DeckLanguage)}
                >
                  <option value="uk">Українська (UK)</option>
                  <option value="ru">Русский (RU)</option>
                  <option value="en">English (EN)</option>
                </select>
              </label>

              <label style={{ flex: 1 }}>
                <span className="subtitle">Import .pdf / .txt / .md</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  className="input"
                  onChange={handleFileUpload}
                />
              </label>
            </div>

            <label>
              <span className="subtitle">
                Paste lecture notes, bullet points, or "Term: hint" lines
              </span>
              <textarea
                className="textarea"
                value={rawNotes}
                onChange={(e) => setRawNotes(e.target.value)}
                placeholder={"Богдан Хмельницький: лідер 1648 року\nКозацький реєстр\nЧорна рада"}
              />
            </label>

            <details>
              <summary className="subtitle" style={{ cursor: "pointer" }}>
                Optional: BYOK AI Endpoint (for prose summarization)
              </summary>
              <div className="deck-list" style={{ marginTop: "0.5rem" }}>
                <input
                  className="input"
                  value={aiEndpoint}
                  onChange={(e) => setAiEndpoint(e.target.value)}
                  placeholder="https://api.openai.com/v1/chat/completions"
                />
                <input
                  className="input"
                  type="password"
                  value={aiKey}
                  onChange={(e) => setAiKey(e.target.value)}
                  placeholder="Bearer API key (never persisted)"
                />
              </div>
            </details>

            <button type="submit" className="btn btn-primary" disabled={isGenerating}>
              {isGenerating ? "Generating deck…" : "Generate & Save Deck"}
            </button>
          </form>
        </section>
      ) : !gameState ? (
        <>
          <section className="card-panel" aria-label="Choose a deck">
            <div className="row-between">
              <h2>Choose Dictionary</h2>
              <button type="button" className="btn" onClick={() => setTab("studio")}>
                + New Deck
              </button>
            </div>

            <div className="deck-list">
              {qrShare && (
                <div className="play-card" style={{ minHeight: "auto" }}>
                  <strong>Scan QR to Import: {qrShare.title}</strong>
                  <div
                    style={{ width: 180, height: 180 }}
                    // biome-ignore lint/security/noDangerouslySetInnerHtml: deterministic local SVG matrix
                    dangerouslySetInnerHTML={{ __html: qrShare.svg }}
                  />
                  <button type="button" className="btn" onClick={() => setQrShare(null)}>
                    Close QR
                  </button>
                </div>
              )}
              {allDecks.map((deck) => (
                <div
                  key={deck.id}
                  className={`deck-item ${selectedDeck?.id === deck.id ? "active" : ""}`}
                >
                  <div>
                    <strong>{deck.title}</strong>
                    <p className="subtitle">
                      {deck.cards.length} cards · {deck.language.toUpperCase()}
                    </p>
                  </div>
                  <div className="tabs">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => handleShareDeck(deck)}
                      aria-label={`Share ${deck.title}`}
                    >
                      Share
                    </button>
                    <button
                      type="button"
                      className={`btn ${selectedDeck?.id === deck.id ? "btn-primary" : ""}`}
                      onClick={() => setSelectedDeckId(deck.id)}
                    >
                      {selectedDeck?.id === deck.id ? "Selected" : "Select"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="card-panel" aria-label="Match settings">
            <h2>Match Setup</h2>
            <label>
              <span className="subtitle">Teams (comma separated)</span>
              <input
                className="input"
                value={teamInput}
                onChange={(e) => setTeamInput(e.target.value)}
              />
            </label>
            <div className="row-between">
              <label style={{ flex: 1 }}>
                <span className="subtitle">Target Score</span>
                <input
                  type="number"
                  min={3}
                  max={100}
                  className="input"
                  value={targetScore}
                  onChange={(e) => setTargetScore(Number(e.target.value) || 20)}
                />
              </label>
              <label style={{ flex: 1 }}>
                <span className="subtitle">Round (sec)</span>
                <select
                  className="select"
                  value={roundDurationSec}
                  onChange={(e) => setRoundDurationSec(Number(e.target.value))}
                >
                  <option value={30}>30s</option>
                  <option value={60}>60s</option>
                  <option value={90}>90s</option>
                </select>
              </label>
            </div>
            <label className="row-between" style={{ justifyContent: "flex-start" }}>
              <input
                type="checkbox"
                checked={skipPenalty}
                onChange={(e) => setSkipPenalty(e.target.checked)}
              />
              <span>Skip penalty (-1 point per skipped card)</span>
            </label>
            <button type="button" className="btn btn-primary" onClick={handleStartGame}>
              Start Match
            </button>
          </section>
        </>
      ) : (
        <section className="card-panel" aria-label="Active match">
          <div className="row-between">
            <div className="scoreboard">
              {gameState.teams.map((team, idx) => (
                <span
                  key={team.name}
                  className={`team-pill ${idx === gameState.currentTeamIndex ? "current" : ""}`}
                >
                  {team.name}: <strong>{team.score}</strong> / {gameState.targetScore}
                </span>
              ))}
            </div>
            <button type="button" className="btn" onClick={() => setGameState(null)}>
              Exit Match
            </button>
          </div>

          {gameState.phase === "ready" && (
            <div className="play-card">
              <p className="subtitle">Round {gameState.roundNumber}</p>
              <h2 className="play-word">{gameState.teams[gameState.currentTeamIndex]?.name}</h2>
              <p className="play-hint">
                Deck: {gameState.deck.title} ({gameState.roundDurationSec}s)
              </p>
              <button type="button" className="btn btn-primary" onClick={handleBeginRound}>
                Start Round
              </button>
            </div>
          )}

          {gameState.phase === "playing" && gameState.currentCard && (
            <>
              <div className="row-between">
                <span className="subtitle">
                  Explain to {gameState.teams[gameState.currentTeamIndex]?.name}
                </span>
                <span className="timer-badge" aria-live="off">
                  {secondsLeft}s
                </span>
              </div>
              <div className="play-card">
                <h2 className="play-word">{gameState.currentCard.word}</h2>
                {gameState.currentCard.hint && (
                  <p className="play-hint">{gameState.currentCard.hint}</p>
                )}
              </div>
              <div className="play-actions">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => handleCardAction("skipped")}
                >
                  ← Skip
                </button>
                <button
                  type="button"
                  className="btn btn-success"
                  onClick={() => handleCardAction("guessed")}
                >
                  Guessed →
                </button>
              </div>
            </>
          )}

          {gameState.phase === "review" && (
            <div className="deck-list">
              <div className="row-between">
                <h3>Round Review</h3>
                <strong>
                  Net:{" "}
                  {computeRoundDelta(gameState.roundLog, gameState.skipPenalty) >= 0 ? "+" : ""}
                  {computeRoundDelta(gameState.roundLog, gameState.skipPenalty)}
                </strong>
              </div>
              {gameState.lastStealCard && (
                <div className="banner-info">
                  <p>
                    <strong>Last-Word Steal:</strong> Who guessed &ldquo;
                    {gameState.lastStealCard.word}&rdquo;?
                  </p>
                  <div className="tabs" style={{ marginTop: "0.5rem", flexWrap: "wrap" }}>
                    {gameState.teams.map((team, idx) => (
                      <button
                        key={team.name}
                        type="button"
                        className="btn"
                        onClick={() => setGameState(resolveLastWordSteal(gameState, idx))}
                      >
                        +1 {team.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setGameState(resolveLastWordSteal(gameState, null))}
                    >
                      Nobody
                    </button>
                  </div>
                </div>
              )}
              {gameState.roundLog.length === 0 ? (
                <p className="subtitle">No cards played this round.</p>
              ) : (
                gameState.roundLog.map((entry, idx) => (
                  <button
                    key={entry.card.word}
                    type="button"
                    className="deck-item"
                    onClick={() => setGameState(toggleRoundReviewItem(gameState, idx))}
                  >
                    <span>{entry.card.word}</span>
                    <span>{entry.outcome === "guessed" ? "✅ +1" : "⏭ Skip"}</span>
                  </button>
                ))
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setGameState(advanceTurn(gameState))}
              >
                Confirm &amp; Next Team
              </button>
            </div>
          )}

          {gameState.phase === "finished" && gameState.winnerIndex !== null && (
            <div className="play-card">
              <p className="subtitle">🏆 Winner</p>
              <h2 className="play-word">{gameState.teams[gameState.winnerIndex]?.name}</h2>
              <p className="play-hint">
                Final score: {gameState.teams[gameState.winnerIndex]?.score} points
              </p>
              <button type="button" className="btn btn-primary" onClick={() => setGameState(null)}>
                Play Again
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
