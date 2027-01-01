import { arrangeFavorites, dropRate, type FavoriteRow } from './favorite-view.js';

const row = (
  id: string,
  title: string,
  price: bigint | null,
  saved: bigint | null,
  extra: { status?: string; note?: string } = {},
): FavoriteRow => ({
  id,
  note: extra.note ?? null,
  priceAtSave: saved,
  listing: { title, status: extra.status ?? 'ACTIVE', priceMinor: price },
});

const rows = [
  row('bot', 'Deri bot', 80n, 100n, { note: 'Anneme hediye' }),
  row('araba', 'Temiz aile arabası', 500n, 500n),
  row('gitti', 'Gizli başlık', 10n, 20n, { status: 'PASSIVE', note: 'eski seçenek' }),
  row('bisiklet', 'Bisiklet', 40n, 100n),
  row('fiyatsiz', 'Fiyat sorunuz', null, null),
];
const ids = (view: Parameters<typeof arrangeFavorites>[1]) =>
  arrangeFavorites(rows, view).map((r) => r.id);

describe('arrangeFavorites', () => {
  it('başlıkta ve notta arar; yayından kalkanın başlığıyla bulunmaz', () => {
    expect(ids({ q: 'DERİ', sort: 'newest', show: 'all' })).toEqual(['bot']);
    expect(ids({ q: 'hediye', sort: 'newest', show: 'all' })).toEqual(['bot']);
    expect(ids({ q: 'gizli', sort: 'newest', show: 'all' })).toEqual([]);
    expect(ids({ q: 'eski', sort: 'newest', show: 'all' })).toEqual(['gitti']);
  });

  it('fiyatı düşenler ve yayından kalkanlar', () => {
    expect(ids({ sort: 'newest', show: 'dropped' })).toEqual(['bot', 'bisiklet']);
    expect(ids({ sort: 'newest', show: 'gone' })).toEqual(['gitti']);
  });

  it('fiyata ve düşüşe göre; fiyatsız ve yayında olmayan sonda', () => {
    expect(ids({ sort: 'priceAsc', show: 'all' })).toEqual([
      'bisiklet',
      'bot',
      'araba',
      'gitti',
      'fiyatsiz',
    ]);
    expect(ids({ sort: 'priceDesc', show: 'all' }).slice(0, 3)).toEqual([
      'araba',
      'bot',
      'bisiklet',
    ]);
    expect(ids({ sort: 'drop', show: 'all' })).toEqual([
      'bisiklet',
      'bot',
      'araba',
      'fiyatsiz',
      'gitti',
    ]);
  });

  it('düşüş oranı; artan ya da bilinmeyen fiyat 0', () => {
    expect(dropRate(rows[3]!)).toBe(0.6);
    expect(dropRate(row('x', 'x', 120n, 100n))).toBe(0);
    expect(dropRate(row('x', 'x', 1n, 0n))).toBe(0);
  });
});
