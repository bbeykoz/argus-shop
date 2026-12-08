import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { memoryRouter } from '../../test/memory-db.js';
import { rejection } from '../../test/kyc-helpers.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { PlacesController } from './places.controller.js';
import { PlacesService, placeId } from './places.service.js';

const HEADER = 'code,parent,level,name,nameLatin,lat,lng';
const CSV = [
  HEADER,
  'SOF,,1,София (столица),Sofia (stolitsa),42.69,23.32',
  'PDV,,1,Пловдив,Plovdiv,42.14,24.74',
  'SOF46,SOF,2,Столична,Stolichna,,',
  '68134,SOF46,3,София,Sofia,42.69,23.32',
  '00357,SOF46,3,Бистрица,Bistritsa,,',
].join('\n');

async function setup(csv = CSV) {
  const { dbs, router } = memoryRouter();
  const service = new PlacesService(router as unknown as DatabaseRouter);
  const dir = await mkdtemp(join(tmpdir(), 'argus-places-'));
  const file = join(dir, 'places.csv');
  await writeFile(file, csv);
  return { dbs, service, file };
}

describe('PlacesService', () => {
  it('CSV yükler, tekrarında yalnızca eksikleri ekler', async () => {
    const { service, file, dbs } = await setup();
    await expect(service.import('BG', file)).resolves.toEqual({ total: 5, created: 5 });
    await expect(service.import('BG', file)).resolves.toEqual({ total: 5, created: 0 });
    expect(await dbs.BG.place.findUnique({ where: { code: 'SOF46' } })).toMatchObject({
      id: placeId('BG', 'SOF46'),
      parentId: placeId('BG', 'SOF'),
      level: 2,
      lat: null,
    });
    expect(await dbs.TR.place.count()).toBe(0);
  });

  it('bulgarcada Kiril, diğer dillerde Latin ad; dile göre sıralı', async () => {
    const { service, file } = await setup();
    await service.import('BG', file);
    expect((await service.children('BG', 'bg')).map((p) => p.name)).toEqual([
      'Пловдив',
      'София (столица)',
    ]);
    expect((await service.children('BG', 'en')).map((p) => p.name)).toEqual([
      'Plovdiv',
      'Sofia (stolitsa)',
    ]);
    const villages = await service.children('BG', 'tr', placeId('BG', 'SOF46'));
    expect(villages.map((p) => [p.code, p.name, p.level])).toEqual([
      ['00357', 'Bistritsa', 3],
      ['68134', 'Sofia', 3],
    ]);
    expect((await rejection(service.children('BG', 'tr', placeId('BG', 'X')))).key).toBe(
      'listing.errors.placeNotFound',
    );
  });

  it('zincir ve yaklaşık konum (yoksa üst birimin merkezi)', async () => {
    const { service, file } = await setup();
    await service.import('BG', file);
    const village = placeId('BG', '00357');
    expect((await service.chain('BG', 'bg', village)).map((p) => p.name)).toEqual([
      'София (столица)',
      'Столична',
      'Бистрица',
    ]);
    expect(await service.coordinates('BG', village)).toEqual({ lat: 42.69, lng: 23.32 });
    // Seçicide birimin kendi merkezi (yoksa boş) döner.
    const [province] = await service.chain('BG', 'en', village);
    expect(province).toMatchObject({ lat: 42.69, lng: 23.32 });
    expect((await service.chain('BG', 'en', village)).at(-1)).toMatchObject({ lat: null });
    expect(await service.coordinates('BG', placeId('BG', 'X'))).toBeNull();
    expect((await rejection(service.chain('BG', 'bg', placeId('BG', 'X')))).key).toBe(
      'listing.errors.placeNotFound',
    );
  });

  it('alt birimler ve kısa ad', async () => {
    const { service, file } = await setup();
    await service.import('BG', file);
    const sofia = placeId('BG', 'SOF');
    expect(await service.descendants('BG', sofia)).toEqual([
      sofia,
      placeId('BG', 'SOF46'),
      placeId('BG', '68134'),
      placeId('BG', '00357'),
    ]);
    expect(await service.descendants('BG', placeId('BG', 'X'))).toBeNull();
    expect(await service.shortName('BG', 'bg', placeId('BG', '00357'))).toEqual([
      'Бистрица',
      'Столична',
    ]);
    expect(await service.shortName('BG', 'en', sofia)).toEqual(['Sofia (stolitsa)']);
  });

  it('bozuk dosyayı satır numarasıyla reddeder', async () => {
    const bad = await setup('code,parent\nA,');
    await expect(bad.service.import('TR', bad.file)).rejects.toThrow();
    const row = await setup(`${HEADER}\n34,,4,İstanbul,Istanbul,,`);
    await expect(row.service.import('TR', row.file)).rejects.toMatchObject({ line: 2 });
  });

  it('veritabanı hatası önbellekte kalmaz', async () => {
    const { service, dbs } = await setup();
    const findMany = dbs.TR.place.findMany;
    dbs.TR.place.findMany = async () => {
      throw new Error('db down');
    };
    await expect(service.children('TR', 'tr')).rejects.toThrow('db down');
    dbs.TR.place.findMany = findMany;
    await expect(service.children('TR', 'tr')).resolves.toEqual([]);
  });

  it('paketle gelen veri tutarlı: tekil kod, üst birim önce, düzeyler doğru', async () => {
    // Bellek içi tablo büyük veri için yavaş; burada yalnızca gelen satırlar toplanır.
    const rows: { id: string; code: string; parentId: string | null; level: number }[] = [];
    const db = {
      place: {
        createMany: async ({ data }: { data: typeof rows }) => {
          rows.push(...data);
          return { count: data.length };
        },
      },
    };
    const service = new PlacesService({ db: () => db } as unknown as DatabaseRouter);
    const counts: Record<string, number[]> = {};
    for (const market of ['TR', 'BG'] as const) {
      rows.length = 0;
      const result = await service.import(market);
      expect(result.created).toBe(result.total);
      expect(new Set(rows.map((r) => r.code)).size).toBe(rows.length);
      const seen = new Map<string, number>();
      for (const row of rows) {
        const parent = row.parentId === null ? undefined : seen.get(row.parentId);
        expect(row.parentId === null ? row.level : parent).toBe(
          row.parentId === null ? 1 : row.level - 1,
        );
        seen.set(row.id, row.level);
      }
      counts[market] = [1, 2, 3].map((level) => rows.filter((r) => r.level === level).length);
    }
    expect(counts.TR).toEqual([81, 973, 0]);
    expect(counts.BG).toEqual([28, 265, 5293]);
  });
});

describe('PlacesController', () => {
  it('geçersiz üst kimlik veritabanına gitmeden 404', async () => {
    const service = { children: vi.fn(async () => []) };
    const controller = new PlacesController(service as unknown as PlacesService);
    const ctx = { market: 'BG', locale: 'bg' } as const;
    await controller.children(ctx, undefined);
    await controller.children(ctx, placeId('BG', 'SOF'));
    expect(service.children).toHaveBeenNthCalledWith(1, 'BG', 'bg', undefined);
    expect(service.children).toHaveBeenNthCalledWith(2, 'BG', 'bg', placeId('BG', 'SOF'));
    expect(() => controller.children(ctx, 'x')).toThrow('listing.errors.placeNotFound');
    expect(() => controller.children(ctx, ['a'] as unknown as string)).toThrow();
    expect(service.children).toHaveBeenCalledTimes(2);
  });

  it('birimin kökten yolu; geçersiz kimlik 404', async () => {
    const service = { chain: vi.fn(async () => []) };
    const controller = new PlacesController(service as unknown as PlacesService);
    const ctx = { market: 'TR', locale: 'tr' } as const;
    await controller.chain(ctx, placeId('TR', '34'));
    expect(service.chain).toHaveBeenCalledWith('TR', 'tr', placeId('TR', '34'));
    expect(() => controller.chain(ctx, 'x')).toThrow('listing.errors.placeNotFound');
    expect(service.chain).toHaveBeenCalledTimes(1);
  });
});
