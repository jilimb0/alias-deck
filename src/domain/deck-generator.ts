import type { AliasCard, AliasDeck, DeckLanguage } from "./deck.js";

export interface ExtractDeckOptions {
  title: string;
  language?: DeckLanguage;
  difficulty?: 1 | 2 | 3;
  maxCards?: number;
}

const DEFAULT_MAX_CARDS = 60;
const AI_TIMEOUT_MS = 8000;

function cleanLine(raw: string): string {
  return raw
    .replace(/^\s*[-*•\d.)]+\s+/, "")
    .replace(/^#+\s*/, "")
    .trim();
}

/**
 * Deterministically converts pasted lecture notes, bullet lists, or prose into an Alias deck offline.
 */
export function extractDeckFromText(rawText: string, options: ExtractDeckOptions): AliasDeck {
  const { title, language = "uk", difficulty = 2, maxCards = DEFAULT_MAX_CARDS } = options;
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  const seen = new Set<string>();
  const cards: AliasCard[] = [];

  for (const line of lines) {
    const cleaned = cleanLine(line);
    if (!cleaned) continue;

    // Split "Term: explanation" or "Term — explanation"
    const sepMatch = cleaned.match(/^([^:—–-]{2,60}?)\s*[:—–-]\s+(.{3,100})$/);
    if (sepMatch?.[1]) {
      const word = sepMatch[1].trim();
      const hint = sepMatch[2]?.trim();
      const key = word.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cards.push(hint ? { word, hint } : { word });
      }
      continue;
    }

    // If line is short enough, treat whole line as a term
    if (cleaned.length <= 55 && cleaned.split(/\s+/).length <= 6) {
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cards.push({ word: cleaned });
      }
      continue;
    }

    // Otherwise extract capitalized multi-word phrases or CamelCase terms from prose
    const phrases = cleaned.match(
      /[A-ZА-ЯІЇЄҐ][A-Za-zА-Яа-яІЇЄҐіїєґ']+(?:\s+[A-ZА-ЯІЇЄҐ][A-Za-zА-Яа-яІЇЄҐіїєґ']+){0,2}/gu,
    );
    if (phrases) {
      for (const phrase of phrases) {
        const key = phrase.toLowerCase();
        if (phrase.length >= 4 && !seen.has(key)) {
          seen.add(key);
          cards.push({ word: phrase });
        }
      }
    }
  }

  return {
    id: `custom-${Date.now()}`,
    title: title.trim() || "Custom Deck",
    language,
    difficulty,
    cards: cards.slice(0, maxCards),
  };
}

export interface AiGenerateDeckInput extends ExtractDeckOptions {
  rawText: string;
  apiKey?: string;
  endpoint?: string;
  model?: string;
}

export interface AiGenerateDeckResult {
  deck: AliasDeck;
  source: "ai" | "local" | "local-fallback";
  warning?: string;
}

/**
 * Generates an Alias deck using an optional BYOK OpenAI-compatible endpoint with an 8s timeout,
 * falling back cleanly to deterministic local extraction when offline or unconfigured.
 */
export async function generateDeckWithOptionalAi(
  input: AiGenerateDeckInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AiGenerateDeckResult> {
  const localDeck = extractDeckFromText(input.rawText, input);

  if (!input.apiKey || !input.endpoint) {
    return { deck: localDeck, source: "local" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    const response = await fetchImpl(input.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model || "gpt-4o-mini",
        temperature: 0.4,
        messages: [
          {
            role: "system",
            content:
              'Extract 20-35 crisp Alias game terms with short 3-6 word hints as JSON: {"cards":[{"word":"...","hint":"..."}]}.',
          },
          { role: "user", content: input.rawText.slice(0, 6000) },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content ?? "";
    const parsed = JSON.parse(content) as { cards?: AliasCard[] };
    const validCards = (parsed.cards ?? []).filter(
      (c) => typeof c.word === "string" && c.word.trim().length > 0,
    );

    if (validCards.length === 0) {
      throw new Error("AI returned zero cards");
    }

    return {
      deck: {
        ...localDeck,
        cards: validCards.map((c) => ({
          word: c.word.trim(),
          ...(c.hint ? { hint: c.hint.trim() } : {}),
        })),
      },
      source: "ai",
    };
  } catch (err) {
    return {
      deck: localDeck,
      source: "local-fallback",
      warning: err instanceof Error ? err.message : "AI generation failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
