/**
 * Oyun afişinin sahnesi ve rengi (giydirme e1, ADR-0106). Afiş kendi çizimimizdir: oyunun türü
 * sahneyi, değeri rengi belirler; lisanslı görsel gerekmez. Yönetim panelinden yüklenen afiş bu
 * çizimin yerine geçer. Bu dosya web'de ve API testlerinde ortaktır.
 */
export const GAME_GENRES = [
  'shooter',
  'mmo',
  'moba',
  'racing',
  'sports',
  'sandbox',
  'social',
  'streaming',
  'wallet',
  'software',
  'other',
] as const;
export type GameGenre = (typeof GAME_GENRES)[number];

export interface GameArt {
  readonly genre: GameGenre;
  /** 0–359: afişin ana rengi. */
  readonly hue: number;
}

const BY_GENRE: Readonly<Record<Exclude<GameGenre, 'other'>, readonly string[]>> = {
  shooter: [
    'valorant',
    'cs2',
    'pubg-mobile',
    'pubg',
    'apex-legends',
    'arc-raiders',
    'battlefield',
    'call-of-duty',
    'call-of-duty-mobile',
    'crossfire',
    'dead-by-daylight',
    'delta-force',
    'escape-from-tarkov',
    'fortnite',
    'free-fire',
    'marvel-rivals',
    'overwatch',
    'point-blank',
    'rainbow-six-siege',
    'rust',
    'standoff-2',
    'wolfteam',
    'zula',
  ],
  mmo: [
    'metin2',
    'metin2-pvp',
    'knight-online',
    'albion-online',
    'black-desert',
    'diablo-4',
    'final-fantasy-xiv',
    'genshin-impact',
    'honkai-star-rail',
    'lost-ark',
    'old-school-runescape',
    'path-of-exile-2',
    'rise-online',
    'silkroad',
    'throne-and-liberty',
    'world-of-warcraft',
  ],
  moba: [
    'league-of-legends',
    'mobile-legends',
    'brawl-stars',
    'clash-of-clans',
    'clash-royale',
    'dota-2',
    'honor-of-kings',
    'rise-of-kingdoms',
    'teamfight-tactics',
    'travian',
    'wild-rift',
  ],
  racing: [
    'asphalt',
    'car-parking-multiplayer',
    'euro-truck-simulator-2',
    'fivem',
    'forza-horizon-6',
    'gran-turismo-7',
    'gta-5',
    'gta-6',
    'rocket-league',
  ],
  sports: [
    'efootball',
    'fc-27',
    'fc-mobile',
    'football-manager',
    'head-ball-2',
    'nba-2k',
    'top-eleven',
  ],
  sandbox: [
    'roblox',
    'among-us',
    'ark',
    'growtopia',
    'hay-day',
    'minecraft',
    'pk-xd',
    'red-dead-redemption-2',
    'the-sims-4',
  ],
  social: [
    'discord',
    'instagram',
    'bigo-live',
    'facebook',
    'snapchat',
    'telegram',
    'threads',
    'tiktok',
    'whatsapp',
    'x-twitter',
  ],
  streaming: [
    'amazon-prime',
    'disney-plus',
    'hbo-max',
    'kick',
    'netflix',
    'spotify',
    'twitch',
    'youtube',
  ],
  wallet: [
    'steam',
    'apple',
    'battle-net',
    'ea-app',
    'epic-games',
    'google-play',
    'nintendo',
    'playstation',
    'razer',
    'ubisoft',
    'xbox',
  ],
  software: ['adobe', 'canva', 'chatgpt', 'claude', 'microsoft'],
};

const GENRES: ReadonlyMap<string, GameGenre> = new Map(
  Object.entries(BY_GENRE).flatMap(([genre, values]) =>
    values.map((value) => [value, genre as GameGenre] as const),
  ),
);

/** Yan yana duran çok aranan oyunların renkleri birbirinden ayrılsın diye elle seçildi. */
const HUES: ReadonlyMap<string, number> = new Map([
  ['valorant', 352],
  ['metin2', 18],
  ['metin2-pvp', 268],
  ['league-of-legends', 196],
  ['roblox', 142],
  ['steam', 212],
  ['pubg-mobile', 36],
  ['cs2', 24],
  ['knight-online', 226],
  ['discord', 236],
  ['instagram', 322],
  ['mobile-legends', 256],
]);

/** FNV-1a: aynı değer her sunucuda ve tarayıcıda aynı rengi verir. */
function hashHue(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0) % 360;
}

/** Değer ya da onun başlangıcı olan oyun: `metin2-pvp-ahir2` sunucusu Metin2 PvP sahnesini alır. */
function genreOf(value: string): GameGenre {
  for (let part = value; part; part = part.slice(0, Math.max(part.lastIndexOf('-'), 0))) {
    const genre = GENRES.get(part);
    if (genre) return genre;
  }
  return 'other';
}

export function gameArt(value: string): GameArt {
  return { genre: genreOf(value), hue: HUES.get(value) ?? hashHue(value) };
}

/** Hesap satılan türler: hesap satışı yasak oyunda (`digital.accountBannedGames`) gösterilmez. */
export const ACCOUNT_SALE_TYPES: readonly string[] = [
  'digital.gameAccount',
  'digital.randomAccounts',
];
