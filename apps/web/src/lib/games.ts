import { gameArt, type GameGenre } from '@argus/config';
import { foldForComparison } from '@argus/i18n';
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

const squeeze = (text: string) => foldForComparison(text).replaceAll(' ', '');

/** Yazılan metin oyunun adına, kısa değerine ("cs2") ya da baş harflerine ("lol") uyuyor mu? */
export function matchesGame(game: Pick<GameTile, 'value' | 'name'>, query: string): boolean {
  const wanted = squeeze(query);
  if (!wanted) return true;
  if (squeeze(game.name).includes(wanted) || squeeze(game.value).includes(wanted)) return true;
  const initials = foldForComparison(game.name)
    .split(' ')
    .map((word) => word.charAt(0))
    .join('');
  return wanted.length > 1 && initials.startsWith(wanted);
}

/** Dijital türlerin simgeleri (`components/world/glyph`). */
const TYPE_ICONS: Readonly<Record<string, string>> = {
  epin: 'key',
  topUp: 'bolt',
  gameAccount: 'user',
  randomAccounts: 'dice',
  items: 'sword',
  gameCurrency: 'coins',
  cdKey: 'disc',
  giftCards: 'gift',
  subscriptions: 'repeat',
  boosting: 'rocket',
  socialMedia: 'heart',
  software: 'code',
  freelance: 'pen',
  adSales: 'megaphone',
  other: 'grid',
};

export function digitalTypeIcon(key: string): string {
  const name = key.slice(key.lastIndexOf('.') + 1);
  return Object.hasOwn(TYPE_ICONS, name) ? TYPE_ICONS[name]! : 'grid';
}

/** Enter'a basınca açılacak oyun: tam ad, sonra adın başlangıcı, sonra uyan ilk oyun. */
export function bestGame(
  games: readonly Pick<GameTile, 'value' | 'name'>[],
  query: string,
): string | null {
  const wanted = squeeze(query);
  if (!wanted) return null;
  const found = games.filter((game) => matchesGame(game, query));
  const keys = (game: (typeof found)[number]) => [squeeze(game.name), squeeze(game.value)];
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
