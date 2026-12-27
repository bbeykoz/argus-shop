import { gameArt, type GameGenre } from '@argus/config';
import { foldForComparison, matchesGame, squeezeName } from '@argus/i18n';
import type { Locale } from '@argus/types';

/** Başlığın sığdığı genişlik ve en büyük harf, afiş genişliğinin yüzdesi (`cqw`). */
export const TITLE_WIDTH = 84;
const MAX_SIZE = 17;
const MAX_LINES = 3;
/** Kalın büyük harflerin ortalama genişliği (em). */
const LETTER = 0.74;

/** Kelimelerin verilen harf boyuyla kapladığı satır sayısı. */
function lineCount(words: readonly string[], size: number): number {
  const room = TITLE_WIDTH / (size * LETTER);
  let lines = 1;
  let used = 0;
  for (const word of words) {
    if (used > 0 && used + 1 + word.length > room) {
      lines += 1;
      used = word.length;
    } else {
      used += (used > 0 ? 1 : 0) + word.length;
    }
  }
  return lines;
}

/**
 * Afişteki ad ve harf boyu: en uzun kelime sığar, ad üç satırı aşmaz. Oyun adları marka yazımıyla
 * büyür (Türkçe sayfada DISCORD, DİSCORD değil); “Diğer” sayfanın diliyle.
 */
export function posterTitle(
  value: string,
  name: string,
  locale: Locale,
): { readonly text: string; readonly size: number } {
  const text = name.toLocaleUpperCase(value === 'other' ? locale : 'en');
  const words = text.split(/[\s-]+/).filter(Boolean);
  const longest = Math.max(1, ...words.map((word) => word.length));
  let size = Math.min(MAX_SIZE, TITLE_WIDTH / (longest * LETTER));
  while (size > 5 && lineCount(words, size) > MAX_LINES) size -= 0.5;
  return { text, size: Math.floor(size * 100) / 100 };
}

/** Aynı türün oyunları aynı sahneyi farklı kadraj ve yönle gösterir. */
const FRAMES = [
  'scale(1.02)',
  'scale(1.16) translate(-5%, 3%)',
  'scale(1.12) translate(5%, 1%)',
  'scale(1.26) translate(0, 5%)',
  'scale(-1.04, 1.04)',
  'scale(-1.18, 1.18) translate(-6%, 3%)',
  'scale(-1.1, 1.1) translate(4%, 0)',
  'scale(-1.24, 1.24) translate(2%, 6%)',
] as const;

function seedOf(value: string): number {
  let seed = 7;
  for (let i = 0; i < value.length; i += 1)
    seed = Math.imul(seed ^ value.charCodeAt(i), 0x5bd1e995);
  return (seed ^ (seed >>> 15)) >>> 0;
}

export function posterStyle(value: string): {
  readonly genre: GameGenre;
  readonly vars: Readonly<Record<`--gp-${string}`, string>>;
} {
  const { genre, hue } = gameArt(value);
  const seed = seedOf(value);
  return {
    genre,
    vars: {
      '--gp-hue': String(hue),
      // Işık rengi ana renkten 34–64 derece uzakta: aynı türde bile iki afiş aynı görünmez.
      '--gp-hue-2': String((hue + 34 + (seed % 31)) % 360),
      '--gp-frame': FRAMES[(seed >>> 5) % FRAMES.length]!,
    },
  };
}

/** `GET /v1/games` satırı. */
export interface GameTile {
  readonly value: string;
  readonly name: string;
  readonly imageUrl: string | null;
  readonly iconUrl: string | null;
  /** Yayındaki ilan sayısı; bilinmiyorsa `null`. */
  readonly count: number | null;
  readonly categories: readonly string[];
  readonly isNew: boolean;
  readonly isPopular: boolean;
}

const OTHER = 'other';

/** Rengin tonu (0–359): dijital kategori sayfasının ortam ışığı kategorinin renginden gelir. */
export function hueOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (range === 0) return 0;
  const sixth = max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return Math.round(sixth * 60 + 360) % 360;
}

function letterOf(name: string): string {
  const first = foldForComparison(name).charAt(0);
  return /[A-Z]/.test(first) ? first : '#';
}

/** Sayfanın düzeni: üstte popülerler, duvarda bütün oyunlar alfabetik, harf çubuğu. */
export function arrangeGames(items: readonly GameTile[]): {
  readonly popular: readonly GameTile[];
  readonly all: readonly GameTile[];
  readonly letters: readonly { readonly letter: string; readonly value: string }[];
} {
  const named = items
    .filter((game) => game.value !== OTHER)
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const first = new Map<string, string>();
  for (const game of named) {
    const letter = letterOf(game.name);
    if (!first.has(letter)) first.set(letter, game.value);
  }
  return {
    popular: items
      .filter((game) => game.isPopular)
      .toSorted((a, b) => (b.count ?? 0) - (a.count ?? 0)),
    all: [...named, ...items.filter((game) => game.value === OTHER)],
    letters: [...first].map(([letter, value]) => ({ letter, value })),
  };
}

/**
 * Dijital kategori sayfasının afişleri (görsel 2): bu türde ilanı olan oyunlar, çok ilanlı olan önce.
 * Türün oyunu azsa yerini popüler oyunlar doldurur; kök sayfada (`category` boş) popülerler gelir.
 */
export function categoryGames(
  items: readonly GameTile[],
  category: string | null,
  max: number,
): readonly GameTile[] {
  const named = items
    .filter((game) => game.value !== OTHER)
    .toSorted((a, b) => (b.count ?? 0) - (a.count ?? 0));
  const own = named.filter((game) => category !== null && game.categories.includes(category));
  const popular = named.filter((game) => game.isPopular && !own.includes(game));
  return [...own, ...popular].slice(0, max);
}

/** Enter'a basınca açılacak oyun: tam ad, sonra adın başlangıcı, sonra uyan ilk oyun. */
export function bestGame(
  games: readonly Pick<GameTile, 'value' | 'name'>[],
  query: string,
): string | null {
  const wanted = squeezeName(query);
  if (!wanted) return null;
  const found = games.filter((game) => matchesGame(game, query));
  const keys = (game: (typeof found)[number]) => [squeezeName(game.name), squeezeName(game.value)];
  const best =
    found.find((game) => keys(game).includes(wanted)) ??
    found.find((game) => keys(game).some((key) => key.startsWith(wanted))) ??
    found[0];
  return best?.value ?? null;
}

/** Duvarın durumu: süzgece uyan yoksa `none`; oyun listesi hiç gelmediyse `unavailable`. */
export function wallState(total: number, found: number): 'tiles' | 'none' | 'unavailable' {
  if (total === 0) return 'unavailable';
  return found > 0 ? 'tiles' : 'none';
}
