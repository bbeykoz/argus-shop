import { describe, expect, it } from 'vitest';
import {
  bestCells,
  compareColumns,
  compareStorageKey,
  COMPARE_MAX,
  readCompare,
  toggleCompare,
  type CompareItem,
} from './compare';

const KM = { key: 'km', name: 'KM', unit: 'km', better: 'lower' as const };
const YEAR = { key: 'year', name: 'Yıl', unit: null, better: 'higher' as const };
const BRAND = { key: 'brand', name: 'Marka', unit: null, better: null };
const AREA = { key: 'area', name: 'm²', unit: 'm²', better: 'higher' as const };

const item = (
  id: string,
  summary: CompareItem['summary'] = {},
  amountMinor: number | null = 100,
  columns: CompareItem['columns'] = [BRAND, YEAR, KM],
): CompareItem => ({
  id,
  slug: `ilan-${id}`,
  title: `İlan ${id}`,
  price: amountMinor === null ? null : { amountMinor, currency: 'TRY' },
  cover: null,
  place: ['Kadıköy'],
  summary,
  columns,
});

describe('readCompare', () => {
  it('bozuk veya beklenmeyen veri boş liste; en fazla üç', () => {
    expect(readCompare(null)).toEqual([]);
    expect(readCompare('{bozuk')).toEqual([]);
    expect(readCompare('{"id":"a"}')).toEqual([]);
    expect(readCompare(JSON.stringify([{ id: 1 }, 'x', null]))).toEqual([]);
    expect(readCompare(JSON.stringify([{ ...item('a'), cover: 'javascript:alert(1)' }]))).toEqual(
      [],
    );
    // Ayrıştırılan ama biçimi bozuk kayıt (eski sürüm, elle düzenleme) atlanır: tepsi çökmez.
    for (const broken of [
      { price: {} },
      { price: 5 },
      { price: { amountMinor: 1.5, currency: 'TRY' } },
      { columns: [{ key: 'km', name: { tr: 'KM' }, unit: null, better: null }] },
      { columns: [{ key: 'km', name: 'KM', unit: null, better: 'best' }] },
      { summary: { km: { value: 1 } } },
      { place: [1] },
    ]) {
      expect(readCompare(JSON.stringify([{ ...item('a'), ...broken }, item('b')]))).toEqual([
        item('b'),
      ]);
    }
    expect(compareStorageKey('TR')).toBe('argus_compare_v1_TR');
    const four = ['a', 'b', 'c', 'd'].map((id) => item(id));
    expect(readCompare(JSON.stringify(four)).map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('toggleCompare', () => {
  it('ekler, aynı ilanı çıkarır, dolu listeye dördüncüyü eklemez', () => {
    const two = toggleCompare(toggleCompare([], item('a')), item('b'));
    expect(two.map((i) => i.id)).toEqual(['a', 'b']);
    expect(toggleCompare(two, item('a')).map((i) => i.id)).toEqual(['b']);
    const full = toggleCompare(two, item('c'));
    expect(full).toHaveLength(COMPARE_MAX);
    expect(toggleCompare(full, item('d'))).toBe(full);
    expect(toggleCompare(full, item('c')).map((i) => i.id)).toEqual(['a', 'b']);
  });
});

describe('compareColumns / bestCells', () => {
  it('sütunlar ilk görünüş sırasıyla birleşir', () => {
    const house = item('h', {}, 1, [AREA]);
    expect(compareColumns([item('a'), house]).map((c) => c.key)).toEqual([
      'brand',
      'year',
      'km',
      'area',
    ]);
  });

  it('km düşük, yıl yüksek, fiyat düşük kazanır; eşitlikte ve yönsüz sütunda işaret yok', () => {
    const items = [
      item('a', { brand: 'Renault', year: 2015, km: 120_000 }, 500),
      item('b', { brand: 'BMW', year: 2020, km: 60_000 }, 900),
      item('c', { brand: 'Fiat', year: 2020, km: 200_000 }, null),
    ];
    expect(bestCells(items, compareColumns(items))).toEqual({ km: 'b', price: 'a' });
  });

  it('tek değerli sütunda karşılaştırma yok', () => {
    const items = [item('a', { km: 10 }), item('b', {})];
    expect(bestCells(items, [KM])).toEqual({});
  });
});
