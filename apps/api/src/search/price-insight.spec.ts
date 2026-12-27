import type { PriceScope } from '@argus/config';
import {
  buildPeerQuery,
  comparedValue,
  peerValues,
  quantile,
  roundRough,
  type PricedDocument,
} from './price-insight.js';

const CAR: PricedDocument = {
  id: 'own',
  categoryId: 'cars',
  currency: 'TRY',
  priceMinor: 90_000_000,
  sellerId: 's0',
  placePath: ['ist', 'kad'],
  attrs: { k_brand: 'renault', k_series: 'clio', n_year: 2020, n_km: 100_000 },
};
const SERIES: PriceScope = {
  id: 'series',
  same: ['brand', 'series'],
  near: [
    { key: 'year', by: 2 },
    { key: 'km', by: 0.5, ratio: true },
  ],
};
const peer = (
  priceMinor: number | null,
  sellerId = 's1',
  area?: number,
): Pick<PricedDocument, 'priceMinor' | 'sellerId' | 'attrs'> => ({
  priceMinor,
  sellerId,
  attrs: area === undefined ? {} : { n_area: area },
});

describe('benzer ilan sorgusu', () => {
  it('aynı marka ve seri, yakın yıl ve kilometre; ilanın kendisi hariç', () => {
    const { query } = buildPeerQuery(CAR, SERIES)!;
    expect(query!.bool!.filter).toEqual(
      expect.arrayContaining([
        { term: { categoryId: 'cars' } },
        { term: { currency: 'TRY' } },
        { term: { 'attrs.k_brand': 'renault' } },
        { term: { 'attrs.k_series': 'clio' } },
        { range: { 'attrs.n_year': { gte: 2018, lte: 2022 } } },
        { range: { 'attrs.n_km': { gte: 50_000, lte: 150_000 } } },
      ]),
    );
    expect(query!.bool!.must_not).toEqual([{ term: { id: 'own' } }]);
  });

  it('yer: ilçe ya da il; ilanda gereken alan yoksa kapsam atlanır', () => {
    const at = (place: 'district' | 'city', placePath = CAR.placePath) =>
      buildPeerQuery({ ...CAR, placePath }, { id: place, same: [], near: [], place });
    expect(at('district')!.query!.bool!.filter).toContainEqual({ term: { placePath: 'kad' } });
    expect(at('city')!.query!.bool!.filter).toContainEqual({ term: { placePath: 'ist' } });
    expect(at('district', ['ist'])).toBeNull();
    expect(buildPeerQuery({ ...CAR, attrs: { k_brand: 'renault' } }, SERIES)).toBeNull();
    expect(
      buildPeerQuery({ ...CAR, attrs: { k_brand: 'renault', k_series: 'clio' } }, SERIES),
    ).toBeNull();
  });
});

describe('özet', () => {
  it('metrekare fiyatı alanla; alanı ya da fiyatı olmayan sayılmaz', () => {
    expect(comparedValue(peer(1_000, 's', 50), 'AREA')).toBe(20);
    expect(comparedValue(peer(1_000), 'TOTAL')).toBe(1_000);
    expect(comparedValue(peer(1_000), 'AREA')).toBeNull();
    expect(comparedValue(peer(null), 'TOTAL')).toBeNull();
  });

  it('bir satıcının yalnızca en yeni ilanları sayılır', () => {
    const peers = [peer(30, 'shop'), peer(10, 'shop'), peer(99, 'shop'), peer(20, 'other')];
    expect(peerValues(peers, 'TOTAL', 2)).toEqual([10, 20, 30]);
  });

  it('ortanca ve çeyrekler; üç basamağa yuvarlama', () => {
    expect(quantile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(quantile([10, 20, 30], 0.25)).toBe(15);
    expect(quantile([7], 0.75)).toBe(7);
    expect(roundRough(123_456_789)).toBe(123_000_000);
    expect(roundRough(56)).toBe(56);
  });
});
