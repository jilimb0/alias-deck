import type { AliasCard, AliasDeck } from "./deck.js";

export type RoundOutcome = "guessed" | "skipped";
export type GamePhase = "ready" | "playing" | "review" | "finished";

export interface TeamState {
  name: string;
  score: number;
}

export interface RoundLogEntry {
  card: AliasCard;
  outcome: RoundOutcome;
}

export interface AliasGameConfig {
  deck: AliasDeck;
  teamNames: string[];
  targetScore: number;
  roundDurationSec: number;
  skipPenalty: boolean;
}

export interface AliasGameState {
  deck: AliasDeck;
  teams: TeamState[];
  currentTeamIndex: number;
  targetScore: number;
  roundDurationSec: number;
  skipPenalty: boolean;
  phase: GamePhase;
  drawPile: AliasCard[];
  discardPile: AliasCard[];
  currentCard: AliasCard | null;
  roundLog: RoundLogEntry[];
  lastStealCard: AliasCard | null;
  roundNumber: number;
  winnerIndex: number | null;
}

export function shuffleCards(cards: readonly AliasCard[]): AliasCard[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    const swap = copy[j];
    if (tmp && swap) {
      copy[i] = swap;
      copy[j] = tmp;
    }
  }
  return copy;
}

function drawNextCard(
  drawPile: AliasCard[],
  discardPile: AliasCard[],
  fallbackDeck: readonly AliasCard[],
): { card: AliasCard | null; drawPile: AliasCard[]; discardPile: AliasCard[] } {
  let pile = [...drawPile];
  let discard = [...discardPile];

  if (pile.length === 0) {
    pile = shuffleCards(discard.length > 0 ? discard : fallbackDeck);
    discard = [];
  }

  const card = pile.shift() ?? null;
  return { card, drawPile: pile, discardPile: discard };
}

export function createGameState(config: AliasGameConfig): AliasGameState {
  const cleanNames = config.teamNames.map((n) => n.trim()).filter(Boolean);
  const teams: TeamState[] = (cleanNames.length >= 2 ? cleanNames : ["Team 1", "Team 2"]).map(
    (name) => ({ name, score: 0 }),
  );

  return {
    deck: config.deck,
    teams,
    currentTeamIndex: 0,
    targetScore: Math.max(3, config.targetScore),
    roundDurationSec: Math.max(15, config.roundDurationSec),
    skipPenalty: config.skipPenalty,
    phase: "ready",
    drawPile: shuffleCards(config.deck.cards),
    discardPile: [],
    currentCard: null,
    roundLog: [],
    lastStealCard: null,
    roundNumber: 1,
    winnerIndex: null,
  };
}

export function startRound(state: AliasGameState): AliasGameState {
  const drawn = drawNextCard(state.drawPile, state.discardPile, state.deck.cards);
  return {
    ...state,
    phase: "playing",
    drawPile: drawn.drawPile,
    discardPile: drawn.discardPile,
    currentCard: drawn.card,
    roundLog: [],
    lastStealCard: null,
  };
}

export function recordCardOutcome(state: AliasGameState, outcome: RoundOutcome): AliasGameState {
  if (state.phase !== "playing" || !state.currentCard) return state;

  const updatedLog: RoundLogEntry[] = [...state.roundLog, { card: state.currentCard, outcome }];
  const updatedDiscard = [...state.discardPile, state.currentCard];
  const drawn = drawNextCard(state.drawPile, updatedDiscard, state.deck.cards);

  return {
    ...state,
    roundLog: updatedLog,
    drawPile: drawn.drawPile,
    discardPile: drawn.discardPile,
    currentCard: drawn.card,
  };
}

export function finishRound(state: AliasGameState): AliasGameState {
  if (state.phase !== "playing") return state;
  return {
    ...state,
    phase: "review",
    lastStealCard: state.currentCard,
    currentCard: null,
  };
}

export function resolveLastWordSteal(
  state: AliasGameState,
  stealTeamIndex: number | null,
): AliasGameState {
  if (state.phase !== "review" || !state.lastStealCard) return state;
  const card = state.lastStealCard;
  if (stealTeamIndex === null || stealTeamIndex < 0 || stealTeamIndex >= state.teams.length) {
    return {
      ...state,
      lastStealCard: null,
      discardPile: [...state.discardPile, card],
    };
  }
  const updatedTeams = state.teams.map((team, idx) =>
    idx === stealTeamIndex ? { ...team, score: team.score + 1 } : team,
  );
  return {
    ...state,
    teams: updatedTeams,
    lastStealCard: null,
    discardPile: [...state.discardPile, card],
  };
}

export function toggleRoundReviewItem(state: AliasGameState, index: number): AliasGameState {
  if (state.phase !== "review") return state;
  const target = state.roundLog[index];
  if (!target) return state;

  const nextOutcome: RoundOutcome = target.outcome === "guessed" ? "skipped" : "guessed";
  const nextLog = state.roundLog.map((entry, idx) =>
    idx === index ? { ...entry, outcome: nextOutcome } : entry,
  );
  return { ...state, roundLog: nextLog };
}

export function computeRoundDelta(
  roundLog: readonly RoundLogEntry[],
  skipPenalty: boolean,
): number {
  let delta = 0;
  for (const entry of roundLog) {
    if (entry.outcome === "guessed") delta += 1;
    else if (skipPenalty) delta -= 1;
  }
  return delta;
}

export function advanceTurn(state: AliasGameState): AliasGameState {
  if (state.phase !== "review") return state;

  const delta = computeRoundDelta(state.roundLog, state.skipPenalty);
  const updatedTeams = state.teams.map((team, idx) =>
    idx === state.currentTeamIndex ? { ...team, score: Math.max(0, team.score + delta) } : team,
  );

  const currentTeam = updatedTeams[state.currentTeamIndex];
  if (currentTeam && currentTeam.score >= state.targetScore) {
    return {
      ...state,
      teams: updatedTeams,
      phase: "finished",
      winnerIndex: state.currentTeamIndex,
    };
  }

  const nextTeamIndex = (state.currentTeamIndex + 1) % updatedTeams.length;
  return {
    ...state,
    teams: updatedTeams,
    currentTeamIndex: nextTeamIndex,
    roundNumber: state.roundNumber + (nextTeamIndex === 0 ? 1 : 0),
    roundLog: [],
    lastStealCard: null,
    phase: "ready",
  };
}
