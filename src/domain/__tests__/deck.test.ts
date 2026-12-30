import { describe, expect, it } from "vitest";
import {
  type AliasDeck,
  decodeDeckFromShareHash,
  encodeDeckToShareHash,
  STARTER_DECKS,
} from "../deck.js";

describe("deck schema and share codec", () => {
  it("provides 3 built-in starter decks including Ukrainian History for Bar Lectures", () => {
    expect(STARTER_DECKS.length).toBeGreaterThanOrEqual(3);
    const historyDeck = STARTER_DECKS.find((d) => /history|історія/i.test(d.title));
    expect(historyDeck).toBeDefined();
    expect(historyDeck?.cards.length).toBeGreaterThanOrEqual(15);
  });

  it("encodes and decodes a custom Unicode deck to a URL-safe #deck= hash", () => {
    const deck: AliasDeck = {
      id: "custom-1",
      title: "Історія України в барі",
      language: "uk",
      difficulty: 2,
      cards: [
        { word: "Богдан Хмельницький", hint: "Гетьман 1648 року" },
        { word: "Київська Русь", taboo: ["Київ", "князь"] },
        { word: "Магдебурзьке право" },
      ],
    };

    const hash = encodeDeckToShareHash(deck);
    expect(hash.startsWith("#deck=")).toBe(true);
    expect(hash).not.toContain("+");
    expect(hash).not.toContain("/");

    const decoded = decodeDeckFromShareHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.title).toBe(deck.title);
    expect(decoded?.cards).toEqual(deck.cards);
  });

  it("returns null for malformed or empty share hashes", () => {
    expect(decodeDeckFromShareHash("")).toBeNull();
    expect(decodeDeckFromShareHash("#other=123")).toBeNull();
    expect(decodeDeckFromShareHash("#deck=not-valid-base64!!!")).toBeNull();
  });
});
