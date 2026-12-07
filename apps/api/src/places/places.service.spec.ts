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
    expect(await service.coordinates('BG', placeId('BG', 'X'))).toBeNull();
    expect((await rejection(service.chain('BG', 'bg', placeId('BG', 'X')))).key).toBe(
      'listing.errors.placeNotFound',
    );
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

  it('paketle gelen veri tutarlı: her üst birim var, düzeyler doğru', async () => {
    const { service, dbs } = await setup();
    for (const market of ['TR', 'BG'] as const) {
      const result = await service.import(market);
      expect(result.created).toBe(result.total);
      const rows = (await dbs[market].place.findMany()) as {
        id: string;
        parentId: string | null;
        level: number;
      }[];
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const row of rows) {
        const parent = row.parentId ? byId.get(row.parentId) : undefined;
        expect(row.parentId === null ? row.level : parent?.level).toBe(
          row.parentId === null ? 1 : row.level - 1,
        );
      }
    }
    expect(await dbs.TR.place.count({ where: { level: 1 } })).toBe(81);
    expect(await dbs.TR.place.count({ where: { level: 2 } })).toBe(973);
    expect(await dbs.BG.place.count({ where: { level: 1 } })).toBe(28);
    expect(await dbs.BG.place.count({ where: { level: 2 } })).toBe(265);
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
});
