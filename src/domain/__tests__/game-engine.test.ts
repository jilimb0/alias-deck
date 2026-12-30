import { describe, expect, it } from "vitest";
import type { AliasDeck } from "../deck.js";
import {
  advanceTurn,
  createGameState,
  finishRound,
  recordCardOutcome,
  resolveLastWordSteal,
  startRound,
  toggleRoundReviewItem,
} from "../game-engine.js";

const testDeck: AliasDeck = {
  id: "d1",
  title: "Test Deck",
  language: "en",
  difficulty: 1,
  cards: [
    { word: "Alpha" },
    { word: "Beta" },
    { word: "Gamma" },
    { word: "Delta" },
    { word: "Epsilon" },
  ],
};

describe("Alias game engine", () => {
  it("initializes teams, shuffles deck without losing cards, and runs a round", () => {
    const state = createGameState({
      deck: testDeck,
      teamNames: ["Team A", "Team B"],
      targetScore: 3,
      roundDurationSec: 60,
      skipPenalty: true,
    });

    expect(state.phase).toBe("ready");
    expect(state.teams).toHaveLength(2);
    expect(state.drawPile).toHaveLength(5);

    let active = startRound(state);
    expect(active.phase).toBe("playing");
    expect(active.currentCard).not.toBeNull();

    active = recordCardOutcome(active, "guessed"); // +1
    active = recordCardOutcome(active, "skipped"); // -1 (skipPenalty: true)
    active = recordCardOutcome(active, "guessed"); // +1

    const review = finishRound(active);
    expect(review.phase).toBe("review");
    expect(review.roundLog).toHaveLength(3);

    // Toggle the skipped card to guessed in round review
    const edited = toggleRoundReviewItem(review, 1);
    expect(edited.roundLog[1]?.outcome).toBe("guessed");

    const afterTurn = advanceTurn(edited);
    expect(afterTurn.teams[0]?.score).toBe(3);
    expect(afterTurn.phase).toBe("finished");
    expect(afterTurn.winnerIndex).toBe(0);
  });

  it("does not penalize skips when skipPenalty is false", () => {
    let state = createGameState({
      deck: testDeck,
      teamNames: ["One", "Two"],
      targetScore: 10,
      roundDurationSec: 60,
      skipPenalty: false,
    });

    state = startRound(state);
    state = recordCardOutcome(state, "guessed");
    state = recordCardOutcome(state, "skipped");
    state = finishRound(state);
    state = advanceTurn(state);

    expect(state.teams[0]?.score).toBe(1);
    expect(state.currentTeamIndex).toBe(1);
    expect(state.phase).toBe("ready");
  });

  it("supports last-word steal for any team in round review", () => {
    let state = createGameState({
      deck: testDeck,
      teamNames: ["One", "Two"],
      targetScore: 10,
      roundDurationSec: 60,
      skipPenalty: false,
    });

    state = startRound(state);
    const activeCard = state.currentCard;
    state = finishRound(state);
    expect(state.lastStealCard).toEqual(activeCard);

    state = resolveLastWordSteal(state, 1);
    expect(state.lastStealCard).toBeNull();
    expect(state.teams[1]?.score).toBe(1);
  });
});
