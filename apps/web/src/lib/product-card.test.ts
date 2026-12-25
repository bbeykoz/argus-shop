import { describe, expect, it } from 'vitest';
import type { ListingCard } from './listing-api';
import { excerpt, hoverPhoto, otherListings, productChips, usesProductCard } from './product-card';

const CARD: ListingCard = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'mango-ceket',
  title: 'Mango ceket',
  status: 'ACTIVE',
  price: { amountMinor: 45_000, currency: 'TRY' },
  cover: '/c.jpg',
  place: [],
  safePayment: true,
  publishedAt: null,
};

const LABELS = { freeShipping: 'Kargo bedava', safePayment: 'Güvenli Öde' };

describe('ürün kartı', () => {
  it('ızgara şablonlu dünyanın kategorisinde ürün kartı, diğerlerinde klasik kart', () => {
    expect(usesProductCard('fashion.women')).toBe(true);
    expect(usesProductCard('secondHand')).toBe(true);
    expect(usesProductCard('cosmetics.makeup')).toBe(true);
    expect(usesProductCard('vehicles.cars')).toBe(false);
    expect(usesProductCard('digital.epin')).toBe(false);
    expect(usesProductCard(null)).toBe(false);
  });

  it('üzerine gelince ikinci (kapaktan farklı) fotoğraf; tek fotoğrafta yok', () => {
    expect(hoverPhoto({ ...CARD, photos: ['/c.jpg', '/2.jpg', '/3.jpg'] })).toBe('/2.jpg');
    expect(hoverPhoto({ ...CARD, photos: ['/c.jpg'] })).toBeNull();
    expect(hoverPhoto({ ...CARD, photos: undefined })).toBeNull();
    expect(hoverPhoto({ ...CARD, cover: null, photos: [] })).toBeNull();
  });

  it('çipler: durum, kargo bedava, güvenli öde; olmayan çip çizilmez', () => {
    expect(
      productChips({ ...CARD, freeShipping: true, facts: { condition: 'Az kullanılmış' } }, LABELS),
    ).toEqual([
      { key: 'condition', text: 'Az kullanılmış' },
      { key: 'freeShipping', text: 'Kargo bedava' },
      { key: 'safePayment', text: 'Güvenli Öde' },
    ]);
    expect(productChips({ ...CARD, safePayment: false }, LABELS)).toEqual([]);
  });

  it('özet: kelime sınırında keser, kısa metne dokunmaz, boşlukları toplar', () => {
    expect(excerpt('kısa   metin\n\nikinci', 50)).toBe('kısa metin ikinci');
    expect(excerpt('bir iki üç dört beş', 10)).toBe('bir iki…');
    expect(excerpt('   ', 10)).toBe('');
  });

  it('satıcının diğer ürünleri: bulunulan ilan çıkar, en fazla sınır kadar', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ ...CARD, id: `id-${i}` }));
    const others = otherListings(items, 'id-2', 8);
    expect(others).toHaveLength(8);
    expect(others.map((c) => c.id)).not.toContain('id-2');
    expect(otherListings([{ ...CARD, id: 'x' }], 'x', 8)).toEqual([]);
  });
});
