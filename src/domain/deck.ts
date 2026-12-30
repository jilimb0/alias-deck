export type DeckLanguage = "uk" | "ru" | "en";

export interface AliasCard {
  word: string;
  hint?: string;
  taboo?: string[];
}

export interface AliasDeck {
  id: string;
  title: string;
  language: DeckLanguage;
  difficulty: 1 | 2 | 3;
  cards: AliasCard[];
}

export const STARTER_DECKS: readonly AliasDeck[] = [
  {
    id: "starter-ua-history-bar",
    title: "Історія України для барних лекцій",
    language: "uk",
    difficulty: 2,
    cards: [
      { word: "Богдан Хмельницький", hint: "Гетьман, 1648 рік" },
      { word: "Київська Русь", hint: "Середньовічна держава" },
      { word: "Магдебурзьке право", hint: "Міське самоврядування" },
      { word: "Григорій Сковорода", hint: "Мандрівний філософ" },
      { word: "Іван Мазепа", hint: "Гетьман, бароко" },
      { word: "Конституція Пилипа Орлика", hint: "1710 рік, Бендери" },
      { word: "Запорозька Січ", hint: "Козацька фортеця" },
      { word: "Княгиня Ольга", hint: "Помста деревлянам" },
      { word: "Ярослав Мудрий", hint: "Софія Київська, Руська Правда" },
      { word: "Михайло Грушевський", hint: "Голова Центральної Ради" },
      { word: "Леся Українка", hint: "Лісова пісня" },
      { word: "Універсал", hint: "Державний акт УНР" },
      { word: "Козацький реєстр", hint: "Привілейований список" },
      { word: "Чорна рада", hint: "Ніжин, 1663 рік" },
      { word: "Берестейська унія", hint: "1596 рік" },
      { word: "Акт Злуки", hint: "22 січня 1919 року" },
      { word: "Острозька академія", hint: "Перший виш Східної Європи" },
      { word: "Тарас Шевченко", hint: "Кобзар" },
    ],
  },
  {
    id: "starter-tech-eng",
    title: "Software Engineering & Startups",
    language: "en",
    difficulty: 2,
    cards: [
      { word: "Race Condition", hint: "Two threads collide" },
      { word: "Circuit Breaker", hint: "Stops cascading failures" },
      { word: "Idempotency", hint: "Safe to retry twice" },
      { word: "Technical Debt", hint: "Shortcuts with interest" },
      { word: "Event Loop", hint: "Single-threaded async queue" },
      { word: "Deadlock", hint: "Waiting on each other forever" },
      { word: "Feature Flag", hint: "Toggle in production" },
      { word: "Load Balancer", hint: "Distributes traffic" },
      { word: "Cache Invalidation", hint: "One of two hard problems" },
      { word: "Zero Downtime", hint: "Rolling deploy" },
      { word: "Cold Start", hint: "First serverless boot" },
      { word: "Scope Creep", hint: "Endless extra requirements" },
      { word: "Product-Market Fit", hint: "Users pull it from you" },
      { word: "Rate Limiter", hint: "HTTP 429 guard" },
      { word: "Monorepo", hint: "All packages together" },
    ],
  },
  {
    id: "starter-general-mix",
    title: "Загальна ерудиція / General Mix",
    language: "uk",
    difficulty: 1,
    cards: [
      { word: "Ефект метелика", hint: "Теорія хаосу" },
      { word: "Прокрастинація", hint: "Відкладання на потім" },
      { word: "Алібі", hint: "Доказ непричетності" },
      { word: "Кінематограф", hint: "Брати Люм’єр" },
      { word: "Фотосинтез", hint: "Світло і хлорофіл" },
      { word: "Силует", hint: "Контур на фоні світла" },
      { word: "Імпровізація", hint: "Без підготовки" },
      { word: "Парадокс", hint: "Суперечить інтуїції" },
      { word: "Архіпелаг", hint: "Група островів" },
      { word: "Ренесанс", hint: "Епоха Відродження" },
      { word: "Метафора", hint: "Приховане порівняння" },
      { word: "Гравітація", hint: "Тяжіння мас" },
      { word: "Дежавю", hint: "Вже бачене" },
      { word: "Харизма", hint: "Особлива привабливість" },
      { word: "Аукціон", hint: "Хто дасть більше" },
    ],
  },
];

function toUrlSafeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromUrlSafeBase64(encoded: string): Uint8Array {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeDeckToShareHash(deck: AliasDeck): string {
  const json = JSON.stringify(deck);
  const bytes = new TextEncoder().encode(json);
  return `#deck=${toUrlSafeBase64(bytes)}`;
}

export function decodeDeckFromShareHash(hash: string): AliasDeck | null {
  if (!hash || !hash.startsWith("#deck=")) return null;
  const payload = hash.slice("#deck=".length).trim();
  if (!payload) return null;

  try {
    const bytes = fromUrlSafeBase64(payload);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<AliasDeck>;
    if (
      typeof parsed.title !== "string" ||
      !Array.isArray(parsed.cards) ||
      parsed.cards.length === 0
    ) {
      return null;
    }

    const cards = parsed.cards
      .filter((c): c is AliasCard => Boolean(c && typeof c.word === "string" && c.word.trim()))
      .map((c) => ({
        word: c.word.trim(),
        ...(typeof c.hint === "string" && c.hint.trim() ? { hint: c.hint.trim() } : {}),
        ...(Array.isArray(c.taboo) && c.taboo.length > 0 ? { taboo: c.taboo } : {}),
      }));

    if (cards.length === 0) return null;

    return {
      id: typeof parsed.id === "string" && parsed.id ? parsed.id : `shared-${Date.now()}`,
      title: parsed.title.trim(),
      language: parsed.language === "ru" || parsed.language === "en" ? parsed.language : "uk",
      difficulty: parsed.difficulty === 1 || parsed.difficulty === 3 ? parsed.difficulty : 2,
      cards,
    };
  } catch {
    return null;
  }
}
