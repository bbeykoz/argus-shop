import { gameArt } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { CATALOG, type SeedCategory } from './catalog.data.js';
import { GAME_SERVERS, GAMES } from './games.data.js';

const digital = CATALOG.find((root) => root.key === 'digital')!;
const child = (key: string): SeedCategory =>
  digital.children!.find((c) => c.key === `digital.${key}`)!;
const attribute = (category: SeedCategory, key: string) =>
  category.attributes?.find((a) => a.key === key);
const values = GAMES.map((game) => game.value);

describe('oyun listesi (giydirme e1)', () => {
  it('bugünkü oyun ve platform değerleri durur', () => {
    expect(values).toEqual(
      expect.arrayContaining([
        ...['valorant', 'league-of-legends', 'pubg-mobile', 'cs2', 'metin2', 'mobile-legends'],
        ...['roblox', 'steam', 'google-play', 'apple', 'playstation', 'xbox', 'netflix'],
        ...['spotify', 'other'],
      ]),
    );
  });

  it('referanslardaki oyun ve platformların hepsi var; değerler tekil ve adrese uygun', () => {
    expect(values).toEqual(
      expect.arrayContaining([
        ...['metin2-pvp', 'knight-online', 'zula', 'point-blank', 'silkroad', 'travian'],
        ...['apex-legends', 'brawl-stars', 'efootball', 'fc-27', 'gta-6', 'forza-horizon-6'],
        ...['call-of-duty', 'rust', 'arc-raiders', 'car-parking-multiplayer', 'fivem', 'pk-xd'],
        ...['discord', 'instagram', 'tiktok', 'youtube', 'x-twitter', 'facebook'],
        ...['microsoft', 'epic-games', 'razer', 'chatgpt', 'claude'],
      ]),
    );
    expect(new Set(values).size).toBe(values.length);
    expect(values.filter((v) => !/^[a-z0-9][a-z0-9-]{0,99}$/.test(v))).toEqual([]);
    expect(values.at(-1)).toBe('other');
  });

  it('her oyunun afişinde kendi türünün sahnesi var; genel sahne yalnızca “Diğer” için', () => {
    expect(values.filter((value) => gameArt(value).genre === 'other')).toEqual(['other']);
  });

  it('Metin2 PvP altında 14 sunucu; değer oyununkiyle başlar', () => {
    const servers = GAME_SERVERS.filter((s) => s.parent === 'metin2-pvp');
    expect(servers).toHaveLength(15);
    expect(GAME_SERVERS.every((s) => values.includes(s.parent!))).toBe(true);
    expect(GAME_SERVERS.every((s) => s.value.startsWith(`${s.parent!}-`))).toBe(true);
  });

  it('oyun kökte zorunlu ve süzülür; sunucu isteğe bağlı', () => {
    expect(attribute(digital, 'game')).toMatchObject({ required: true, filterable: true });
    expect(attribute(digital, 'gameServer')).toMatchObject({
      dependsOn: 'game',
      filterable: true,
    });
    expect(attribute(digital, 'gameServer')!.required ?? false).toBe(false);
    for (const category of digital.children!) {
      expect(attribute(category, 'platform'), category.key).toBeUndefined();
      // Kendi listesi olan tür yok: yalnızca zorunluluğu kaldıran türler alanı yeniden tanımlar.
      const own = attribute(category, 'game');
      if (own) expect(own, category.key).toMatchObject({ optionsFrom: 'digital' });
    }
  });
});

describe('CS2 skin aşınması (ADR-0150)', () => {
  const items = child('items');

  it('dış görünüm yalnızca CS2 altında; değer ondan sonra sorulur', () => {
    const exterior = attribute(items, 'skinExterior')!;
    expect(exterior).toMatchObject({ dependsOn: 'game', filterable: true });
    expect(exterior.options).toHaveLength(5);
    expect(exterior.options!.every((o) => o.parent === 'cs2')).toBe(true);
    expect(exterior.options![2]!.label.en).toBe('Field-Tested (FT)');
    expect(attribute(items, 'skinFloat')).toMatchObject({
      type: 'NUMBER',
      dependsOn: 'skinExterior',
      min: 0,
      max: 1,
    });
  });
});

describe('dijital türler (giydirme e1)', () => {
  it('on beş tür, sıralı', () => {
    expect(digital.children!.map((c) => c.key.slice('digital.'.length))).toEqual([
      'epin',
      'topUp',
      'gameAccount',
      'randomAccounts',
      'items',
      'gameCurrency',
      'cdKey',
      'giftCards',
      'subscriptions',
      'boosting',
      'socialMedia',
      'software',
      'freelance',
      'adSales',
      'other',
    ]);
    expect(digital.children!.filter((c) => c.disabled || c.markets)).toEqual([]);
  });

  it('hizmet türleri elle teslim edilir; freelancer, yazılım ve diğerinde oyun isteğe bağlı', () => {
    for (const key of ['topUp', 'boosting', 'socialMedia', 'freelance', 'adSales']) {
      const delivery = attribute(child(key), 'deliveryType');
      expect(
        delivery?.options?.map((o) => o.value),
        key,
      ).toEqual(['manual']);
    }
    // Kendi teslim alanı yok: anında ya da elle.
    expect(attribute(child('randomAccounts'), 'deliveryType')).toBeUndefined();
    for (const key of ['freelance', 'software', 'other']) {
      expect(attribute(child(key), 'game')?.required, key).toBe(false);
    }
  });

  it('hesap ayrıntıları isteğe bağlı: yayındaki ilan düzenlenirken hata vermez', () => {
    const account = child('gameAccount');
    for (const key of [
      'accountRegion',
      'firstMail',
      'mailTransfer',
      'nameChange',
      'phoneVerified',
    ]) {
      expect(attribute(account, key), key).toBeDefined();
      expect(attribute(account, key)!.required ?? false).toBe(false);
    }
  });
});
