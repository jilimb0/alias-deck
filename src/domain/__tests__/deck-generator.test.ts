import { describe, expect, it, vi } from "vitest";
import { extractDeckFromText, generateDeckWithOptionalAi } from "../deck-generator.js";

describe("extractDeckFromText (offline deterministic)", () => {
  it("extracts deduplicated terms and hints from lecture notes and bullet lists", () => {
    const lectureNotes = `
      # Гетьманщина XVII століття
      - Богдан Хмельницький: лідер визвольної війни 1648 року
      - Козацький реєстр — перепис привілейованого козацтва
      - Переяславська рада: угода 1654 року
      - Богдан Хмельницький: повторний запис
      * Зборівський договір
      * Чорна рада
    `;

    const deck = extractDeckFromText(lectureNotes, {
      title: "Лекція з історії",
      language: "uk",
    });

    expect(deck.title).toBe("Лекція з історії");
    expect(deck.cards.length).toBeGreaterThanOrEqual(5);
    const words = deck.cards.map((c) => c.word);
    expect(words).toContain("Богдан Хмельницький");
    expect(words.filter((w) => w === "Богдан Хмельницький")).toHaveLength(1);
    const khmelnytsky = deck.cards.find((c) => c.word === "Богдан Хмельницький");
    expect(khmelnytsky?.hint).toMatch(/1648/);
  });

  it("extracts key noun/title terms from plain prose paragraphs", () => {
    const prose =
      "Event Loop processes microtasks before macrotasks. WebAssembly runs near-native bytecode inside browsers. Service Workers intercept network requests for offline caching.";
    const deck = extractDeckFromText(prose, { title: "Web Runtime", language: "en" });
    expect(deck.cards.length).toBeGreaterThanOrEqual(3);
  });
});

describe("generateDeckWithOptionalAi", () => {
  it("falls back to local extraction when no API key is provided", async () => {
    const result = await generateDeckWithOptionalAi({
      rawText: "React Hooks\nRedux Toolkit\nVirtual DOM\nServer Components",
      title: "React Deck",
      language: "en",
    });

    expect(result.source).toBe("local");
    expect(result.deck.cards.length).toBe(4);
  });

  it("falls back gracefully to local extraction if AI endpoint fails or times out", async () => {
    const failingFetch = vi.fn().mockRejectedValue(new Error("Network error"));
    const result = await generateDeckWithOptionalAi(
      {
        rawText: "Photosynthesis\nMitochondria\nRibosome\nChloroplast",
        title: "Biology",
        language: "en",
        apiKey: "sk-test-key",
        endpoint: "https://example.com/v1/chat/completions",
      },
      failingFetch as unknown as typeof fetch,
    );

    expect(failingFetch).toHaveBeenCalledTimes(1);
    expect(result.source).toBe("local-fallback");
    expect(result.deck.cards.length).toBe(4);
  });
});
