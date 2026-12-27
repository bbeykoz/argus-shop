import { describe, expect, it } from 'vitest';
import {
  arrangeGames,
  bestGame,
  categoryGames,
  hueOf,
  posterStyle,
  posterTitle,
  TITLE_WIDTH,
  wallState,
  type GameTile,
} from './games';

describe('posterTitle (giydirme e1)', () => {
  it('oyun adı marka yazımıyla büyür, “Diğer” sayfanın diliyle', () => {
    expect(posterTitle('discord', 'Discord', 'tr').text).toBe('DISCORD');
    expect(posterTitle('other', 'Diğer', 'tr').text).toBe('DİĞER');
    expect(posterTitle('other', 'Друга', 'bg').text).toBe('ДРУГА');
  });

  it('en uzun kelime afişin içinde kalır, üç dilde de', () => {
    for (const [value, name, locale] of [
      ['valorant', 'Valorant', 'tr'],
      ['pubg', 'PUBG: Battlegrounds', 'tr'],
      ['world-of-warcraft', 'World of Warcraft', 'en'],
      ['car-parking-multiplayer', 'Car Parking Multiplayer', 'bg'],
      ['uzun', 'Wwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'tr'],
      ['other', 'Другапродължителна', 'bg'],
    ] as const) {
      const { text, size } = posterTitle(value, name, locale);
      const longest = Math.max(...text.split(/[\s-]+/).map((word) => word.length));
      expect(size * longest * 0.74, name).toBeLessThanOrEqual(TITLE_WIDTH + 0.01);
    }
  });

  it('kısa ad büyük, çok kelimeli ad üç satırı aşmaz', () => {
    expect(posterTitle('rust', 'Rust', 'tr').size).toBe(17);
    const { size } = posterTitle('x', 'Bir İki Üç Dört Beş Altı Yedi Sekiz Dokuz', 'tr');
    expect(size).toBeLessThan(12);
  });
});

describe('posterStyle', () => {
  it('sahne ve renkler değerden gelir; aynı türün oyunları farklı kadrajdadır', () => {
    const one = posterStyle('valorant');
    expect(one).toEqual(posterStyle('valorant'));
    expect(one.genre).toBe('shooter');
    expect(one.vars['--gp-hue']).toBe('352');
    const frames = new Set(
      ['valorant', 'cs2', 'rust', 'zula', 'pubg', 'fortnite', 'overwatch', 'wolfteam'].map(
        (game) => posterStyle(game).vars['--gp-frame'],
      ),
    );
    expect(frames.size).toBeGreaterThanOrEqual(5);
  });
});

const tile = (value: string, name: string, extra: Partial<GameTile> = {}): GameTile => ({
  value,
  name,
  imageUrl: null,
  iconUrl: null,
  count: 0,
  categories: [],
  isNew: false,
  isPopular: false,
  ...extra,
});

describe('arrangeGames', () => {
  const items = [
    tile('valorant', 'Valorant', { isPopular: true, count: 3 }),
    tile('metin2', 'Metin2', { isPopular: true, count: 9 }),
    tile('albion-online', 'Albion Online'),
    tile('ark', 'ARK: Survival'),
    tile('7-days', '7 Days to Die', { isNew: true }),
    tile('other', 'Diğer', { count: 50 }),
  ];

  it('popülerler ilan sayısına göre; duvarda hepsi alfabetik, “Diğer” sonda', () => {
    const { popular, all } = arrangeGames(items);
    expect(popular.map((g) => g.value)).toEqual(['metin2', 'valorant']);
    expect(all.map((g) => g.value)).toEqual([
      '7-days',
      'albion-online',
      'ark',
      'metin2',
      'valorant',
      'other',
    ]);
  });

  it('harf çubuğu yalnızca oyunu olan harfler; ilk oyuna iner', () => {
    expect(arrangeGames(items).letters).toEqual([
      { letter: '#', value: '7-days' },
      { letter: 'A', value: 'albion-online' },
      { letter: 'M', value: 'metin2' },
      { letter: 'V', value: 'valorant' },
    ]);
  });
});

describe('bestGame', () => {
  const games = [
    { value: 'escape-from-tarkov', name: 'Escape from Tarkov' },
    { value: 'cs2', name: 'Counter-Strike 2' },
    { value: 'metin2-pvp', name: 'Metin2 PvP' },
    { value: 'metin2', name: 'Metin2' },
  ];
  it('Enter en yakın oyuna gider: tam ad, sonra başlangıç, sonra içinde geçen', () => {
    expect(bestGame(games, 'metin2')).toBe('metin2');
    expect(bestGame(games, 'cs')).toBe('cs2');
    expect(bestGame(games, 'tarkov')).toBe('escape-from-tarkov');
    expect(bestGame(games, 'zula')).toBeNull();
    expect(bestGame(games, '  ')).toBeNull();
  });
});

describe('wallState (giydirme e1)', () => {
  it('liste alınamadıysa aramada bulunamadı denmez', () => {
    expect(wallState(0, 0)).toBe('unavailable');
    expect(wallState(110, 0)).toBe('none');
    expect(wallState(110, 3)).toBe('tiles');
  });
});

describe('categoryGames (görsel 2)', () => {
  const items = [
    tile('rust', 'Rust', { count: 9, categories: ['Item'], isPopular: true }),
    tile('valorant', 'Valorant', { count: 5, categories: ['E-pin', 'Item'] }),
    tile('steam', 'Steam', { count: 7, categories: ['E-pin'], isPopular: true }),
    tile('zula', 'Zula', { count: 1 }),
    tile('other', 'Diğer', { count: 90, categories: ['E-pin'], isPopular: true }),
  ];
  const values = (category: string | null, max = 9) =>
    categoryGames(items, category, max).map((game) => game.value);

  it('önce türün oyunları (çok ilanlı önce), sonra popülerler; “Diğer” yok', () => {
    expect(values('E-pin')).toEqual(['steam', 'valorant', 'rust']);
    expect(values('E-pin', 2)).toEqual(['steam', 'valorant']);
  });

  it('kökte ve oyunu olmayan türde yalnızca popülerler', () => {
    expect(values(null)).toEqual(['rust', 'steam']);
    expect(values('Yazılım')).toEqual(['rust', 'steam']);
  });
});

describe('hueOf', () => {
  it('rengin tonunu verir', () => {
    expect(hueOf('#ff0000')).toBe(0);
    expect(hueOf('#00ff00')).toBe(120);
    expect(hueOf('#0000ff')).toBe(240);
    expect(hueOf('#ff00ff')).toBe(300);
    expect(hueOf('#777777')).toBe(0);
  });
});
