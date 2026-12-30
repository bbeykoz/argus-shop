import { describe, expect, it } from 'vitest';
import {
  dotPath,
  hasHistory,
  homeEstimate,
  indexApiPath,
  indexHref,
  indexRows,
  projection,
  type IndexArea,
} from './property-index';

const lira = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const stat = (median: number, count: number) => ({
  median: lira(median),
  low: lira(median * 0.8),
  high: lira(median * 1.2),
  count,
});
const area = (
  slug: string,
  position: readonly [number, number] | null,
  sale: ReturnType<typeof stat> | null,
): IndexArea => ({
  id: slug,
  name: slug,
  slug,
  lng: position?.[0] ?? null,
  lat: position?.[1] ?? null,
  sale,
  rent: null,
});

describe('emlak endeksi adresleri', () => {
  it('ülke, il ve ilçe', () => {
    expect(indexApiPath([])).toBe('/v1/property-index');
    expect(indexApiPath(['izmir'])).toBe('/v1/property-index?city=izmir');
    expect(indexApiPath(['izmir', 'konak'])).toBe('/v1/property-index?city=izmir&district=konak');
    expect(indexHref([])).toEqual({ pathname: '/property-index' });
    expect(indexHref(['izmir']).pathname).toBe('/property-index/[city]');
    expect(indexHref(['izmir', 'konak'])).toEqual({
      pathname: '/property-index/[city]/[district]',
      params: { city: 'izmir', district: 'konak' },
    });
  });
});

describe('projection', () => {
  it('kuzey yukarıda, doğu sağda; oran sınırlı, bütün noktalar kenar payının içinde', () => {
    const map = projection([
      [26, 36],
      [45, 42],
    ])!;
    // 19° × cos 39° / 6° ≈ 2,46; sınır 2,1.
    expect(map.aspect).toBe(2.1);
    const west = map.at([26, 36]);
    const east = map.at([45, 42]);
    expect(west.x).toBe(7);
    expect(east.x).toBe(93);
    expect(east.y).toBeLessThan(west.y);
    expect(west.y).toBeLessThanOrEqual(93);
    expect(map.at([35.5, 39])).toEqual({ x: 50, y: 50 });
  });

  it('tek nokta ortada, nokta yoksa harita yok; zemin noktaları çizgiye döner', () => {
    const map = projection([[29, 41]])!;
    expect(map.at([29, 41])).toEqual({ x: 50, y: 50 });
    expect(map.aspect).toBe(1.3);
    expect(dotPath([[29, 41]], map)).toBe('M65 50h0');
    expect(projection([])).toBeNull();
  });
});

describe('indexRows', () => {
  const areas = [
    area('ucuz', [40, 38], stat(1_000, 4)),
    area('pahali', [29, 41], stat(4_000, 100)),
    area('orta', [33, 40], stat(2_000, 25)),
    area('bilinmiyor', [36, 37], null),
    area('konumsuz', null, stat(3_000, 10)),
  ];
  const map = projection(
    areas.flatMap(({ lng, lat }) => (lng && lat ? [[lng, lat] as const] : [])),
  );

  it('pahalıdan ucuza; çubuk en pahalıya göre, renk sıraya göre', () => {
    const rows = indexRows(areas, 'sale', map);
    expect(rows.map((row) => [row.slug, row.share, row.shade])).toEqual([
      ['pahali', 100, 4],
      ['konumsuz', 75, 3],
      ['orta', 50, 1],
      ['ucuz', 25, 0],
    ]);
    expect(rows[1]!.mark).toBeNull();
    expect(rows[0]!.mark).toMatchObject({ size: 44, wide: 'below', narrow: 'below' });
    expect(rows[2]!.mark!.size).toBe(30);
    expect(indexRows(areas, 'rent', map)).toEqual([]);
    expect(indexRows([areas[0]!], 'sale', null)[0]).toMatchObject({ shade: 4, mark: null });
  });

  it('yan yana iki yerden ilanı çok olanın adı yazılır', () => {
    const near = [
      area('kadikoy', [29.03, 40.98], stat(9_000, 5)),
      area('uskudar', [29.035, 40.983], stat(7_000, 50)),
      area('silivri', [28.25, 41.08], stat(3_000, 8)),
    ];
    const rows = indexRows(
      near,
      'sale',
      projection(near.map(({ lng, lat }) => [lng!, lat!] as const)),
    );
    expect(Object.fromEntries(rows.map((row) => [row.slug, row.mark!.wide]))).toEqual({
      kadikoy: null,
      uskudar: 'below',
      silivri: 'below',
    });
  });

  it('altı dolu dairenin adı üste, altı ve üstü dolu olanınki yana yazılır', () => {
    const column = [
      area('bati', [28, 40.5], stat(1_000, 1)),
      area('dogu', [30, 41.5], stat(1_100, 1)),
      area('ust', [29, 41.1], stat(1_200, 100)),
      area('orta', [29, 41], stat(1_300, 95)),
      area('alt', [29, 40.9], stat(1_400, 90)),
    ];
    const rows = indexRows(
      column,
      'sale',
      projection(column.map(({ lng, lat }) => [lng!, lat!] as const)),
    );
    expect(Object.fromEntries(rows.map((row) => [row.slug, row.mark!.wide]))).toMatchObject({
      ust: 'above',
      orta: 'right',
      alt: 'below',
    });
  });
});

describe('evin değeri ve geçmiş', () => {
  it('aralık metrekareyle çarpılır, üç basamağa yuvarlanır', () => {
    expect(homeEstimate(stat(5_123_400, 10), 95)).toEqual({
      low: lira(389_000_000),
      median: lira(487_000_000),
      high: lira(584_000_000),
    });
  });

  it('dört haftadan az kayıtta grafik yok', () => {
    const week = (sale: number | null) => ({ week: '2026-12-28', sale, rent: null });
    expect(hasHistory({ history: [1, 2, 3, null].map(week) }, 'sale')).toBe(false);
    expect(hasHistory({ history: [1, 2, 3, 4].map(week) }, 'sale')).toBe(true);
    expect(hasHistory({ history: [1, 2, 3, 4].map(week) }, 'rent')).toBe(false);
  });
});
