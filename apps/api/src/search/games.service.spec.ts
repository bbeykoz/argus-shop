import { applyMarketOverrides, getMarketConfig } from '@argus/config';
import type { estypes } from '@elastic/elasticsearch';
import { describe, expect, it, vi } from 'vitest';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { MemoryStorage } from '../../test/memory-storage.js';
import { stableId } from '../catalog/seed/stable-id.js';
import type { StorageService } from '../storage/storage.service.js';
import { GamesService } from './games.service.js';
import type { SearchIndexService } from './search-index.service.js';

const DIGITAL = stableId('category:digital');
const GAME = stableId('attribute:digital:game');
const EPIN = stableId('category:digital.epin');
const ACCOUNT = stableId('category:digital.gameAccount');
const option = (value: string) => stableId(`option:${GAME}:${value}`);
const DAY = 24 * 60 * 60 * 1000;

type Bucket = {
  key: string;
  doc_count: number;
  categories: { buckets: { key: string; doc_count: number }[] };
};
const bucket = (key: string, count: number, ...categories: [string, number][]): Bucket => ({
  key,
  doc_count: count,
  categories: { buckets: categories.map(([id, n]) => ({ key: id, doc_count: n })) },
});

async function setup(buckets: Bucket[] | Error = []) {
  const ctx = await seededCatalog();
  const search = vi.fn(async (_request: estypes.SearchRequest) => {
    if (buckets instanceof Error) throw buckets;
    return { hits: { hits: [] }, aggregations: { games: { buckets } } };
  });
  const index = {
    client: { search },
    alias: (market: string) => `listings-${market}`,
  } as unknown as SearchIndexService;
  const games = new GamesService(
    index,
    ctx.catalog,
    new MemoryStorage() as unknown as StorageService,
  );
  return { ...ctx, games, search };
}

describe('GamesService (giydirme e1)', () => {
  it('bütün oyunlar gelir; sayı ve türler dizinden, ilanı olmayan oyun sıfırla', async () => {
    const { games, search } = await setup([
      bucket('metin2', 12, [EPIN, 9], [ACCOUNT, 3]),
      bucket('valorant', 40, [ACCOUNT, 40]),
    ]);
    const list = await games.list('TR', 'tr');
    expect(list.length).toBeGreaterThan(100);
    expect(list.find((g) => g.value === 'metin2')).toEqual({
      value: 'metin2',
      name: 'Metin2',
      imageUrl: null,
      iconUrl: null,
      count: 12,
      categories: ['E-pin', 'Oyun Hesabı'],
      isNew: false,
      isPopular: true,
      accountsBanned: false,
    });
    expect(list.find((g) => g.value === 'zula')).toMatchObject({ count: 0, categories: [] });

    // Aramanın kendi sorgusu: yayındaki ilanlar, dijital bölümün alt ağacı.
    const request = search.mock.calls[0]![0];
    expect(request).toMatchObject({ index: 'listings-TR', size: 0 });
    expect(JSON.stringify(request.query)).toContain(DIGITAL);
    expect(request.aggs!.games).toMatchObject({ terms: { field: 'attrs.k_game' } });
    expect((request.aggs!.games as { terms: { size: number } }).terms.size).toBeGreaterThanOrEqual(
      list.length,
    );
  });

  it('popüler: ilan sayısına göre ilk on iki; eşitlikte liste sırası, “Diğer” hiç', async () => {
    const { games } = await setup([
      bucket('other', 900),
      bucket('zula', 50),
      bucket('ark', 40),
      bucket('valorant', 1),
    ]);
    const popular = (await games.list('TR', 'tr')).filter((g) => g.isPopular).map((g) => g.value);
    expect(popular).toHaveLength(12);
    expect(popular).toEqual(expect.arrayContaining(['zula', 'ark', 'valorant', 'metin2']));
    expect(popular).not.toContain('other');
  });

  it('popüler: ilanı olmayan yeni oyun, ilanı olmayan katalog oyunlarının önüne geçmez', async () => {
    const { games, dbs, catalog } = await setup();
    await dbs.TR.attributeOption.update({
      where: { id: option('zula') },
      data: { sortOrder: -1, addedAt: new Date() },
    });
    catalog.invalidate('TR');
    const list = await games.list('TR', 'tr');
    expect(list[0]).toMatchObject({ value: 'zula', isNew: true, isPopular: false });
    expect(list.find((g) => g.value === 'valorant')!.isPopular).toBe(true);
  });

  it('yeni: panelden son 30 günde eklenen; afiş yüklüyse adresleri gelir', async () => {
    const { games, dbs } = await setup();
    const set = (value: string, data: Record<string, unknown>) =>
      dbs.TR.attributeOption.update({ where: { id: option(value) }, data });
    await set('zula', { addedAt: new Date(Date.now() - 29 * DAY), imageKey: 'public/catalog/a' });
    await set('ark', { addedAt: new Date(Date.now() - 31 * DAY) });
    const list = await games.list('TR', 'tr');
    expect(list.filter((g) => g.isNew).map((g) => g.value)).toEqual(['zula']);
    expect(list.find((g) => g.value === 'zula')).toMatchObject({
      imageUrl: 'http://media.test/public/catalog/a/poster.webp',
      iconUrl: 'http://media.test/public/catalog/a/icon.webp',
    });
  });

  it('arşivlenen oyun gelmez; “Diğer” sayfanın dilinde', async () => {
    const { games, dbs, catalog } = await setup();
    await dbs.BG.attributeOption.update({
      where: { id: option('zula') },
      data: { archivedAt: new Date() },
    });
    catalog.invalidate('BG');
    const list = await games.list('BG', 'bg');
    expect(list.some((g) => g.value === 'zula')).toBe(false);
    expect(list.at(-1)).toMatchObject({ value: 'other', name: 'Друга' });
  });

  it('dijital bölüm markette kapalıysa liste boş, arama sorulmaz', async () => {
    const { games, dbs, catalog, search } = await setup();
    await dbs.TR.category.update({ where: { id: DIGITAL }, data: { enabled: false } });
    catalog.invalidate('TR');
    expect(await games.list('TR', 'tr')).toEqual([]);
    expect(search).not.toHaveBeenCalled();
  });

  it('hesap satışı yasak oyun işaretlenir (panelden değişen market ayarı)', async () => {
    const { games } = await setup();
    applyMarketOverrides('TR', { digital: { accountBannedGames: ['valorant'] } });
    try {
      expect(getMarketConfig('TR').digital.accountBannedGames).toEqual(['valorant']);
      const banned = (await games.list('TR', 'tr')).filter((g) => g.accountsBanned);
      expect(banned.map((g) => g.value)).toEqual(['valorant']);
    } finally {
      applyMarketOverrides('TR', {});
    }
  });

  it('arama motoru yanıt vermezse oyunlar yine gelir, sayı bilinmez', async () => {
    const { games } = await setup(new Error('es down'));
    const list = await games.list('TR', 'tr');
    expect(list.find((g) => g.value === 'valorant')).toMatchObject({
      count: null,
      isPopular: true,
    });
  });
});
