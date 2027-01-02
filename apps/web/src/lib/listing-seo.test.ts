import { describe, expect, it } from 'vitest';
import {
  alternateLanguages,
  canSafePay,
  listingJsonLd,
  metaDescription,
  serializeJsonLd,
} from './listing-seo';

const listing = {
  title: 'Kırmızı bisiklet',
  description: 'Az kullanıldı.\n\nKask hediye </script><script>alert(1)</script>',
  price: { amountMinor: 1_250_050, currency: 'TRY' as const },
  status: 'ACTIVE' as const,
  seller: {
    id: 'tr_x',
    displayName: 'Ayşe',
    avatarUrl: null,
    type: 'INDIVIDUAL' as const,
    memberSince: '2026-01-01',
    badges: [],
    trustScore: 40,
  },
  category: {
    id: 'c',
    listingType: 'PHYSICAL' as const,
    path: [
      { id: 'a', key: 'sport', name: 'Spor', slug: 'spor' },
      { id: 'b', key: 'bicycle', name: 'Bisiklet', slug: 'bisiklet' },
    ],
  },
};

describe('ilan SEO', () => {
  it('açıklama tek satır ve kelime sınırında kısalır', () => {
    expect(metaDescription('  kısa\n metin ')).toBe('kısa metin');
    expect(metaDescription('bir iki üç dört beş', 12)).toBe('bir iki üç…');
    expect(metaDescription('abcdefghijklmnop', 8)).toBe('abcdefg…');
  });

  it('hreflang: her dil ve varsayılan', () => {
    expect(
      alternateLanguages('https://argus.bg', 'bg', (l) => (l === 'en' ? null : `/${l}/x`)),
    ).toEqual({
      tr: 'https://argus.bg/tr/x',
      bg: 'https://argus.bg/bg/x',
      'x-default': 'https://argus.bg/bg/x',
    });
  });

  it('Product/Offer; fiyat ondalık metin, satılan ilan tükendi', () => {
    const ld = listingJsonLd(
      listing,
      [{ large: 'https://cdn/1.webp' }],
      'https://argus.com.tr/tr/ilan/x',
    );
    expect(ld).toMatchObject({
      '@type': 'Product',
      name: 'Kırmızı bisiklet',
      category: 'Spor > Bisiklet',
      image: ['https://cdn/1.webp'],
      offers: {
        price: '12500.50',
        priceCurrency: 'TRY',
        availability: 'https://schema.org/InStock',
        seller: { name: 'Ayşe' },
      },
    });
    expect(listingJsonLd({ ...listing, status: 'SOLD' }, [], 'u').offers).toMatchObject({
      availability: 'https://schema.org/SoldOut',
    });
    // Stoğu biten mağaza ürünü yayında kalır ama satılmaz (giydirme d3).
    const stock = (max: number) => ({ ...listing, stock: { max, left: max } });
    expect(listingJsonLd(stock(0), [], 'u').offers).toMatchObject({
      availability: 'https://schema.org/OutOfStock',
    });
    expect(listingJsonLd(stock(2), [], 'u').offers).toMatchObject({
      availability: 'https://schema.org/InStock',
    });
    // Satıcı tatilde (ADR-0136).
    expect(
      listingJsonLd({ ...listing, awayUntil: '2027-01-10T00:00:00.000Z' }, [], 'u').offers,
    ).toMatchObject({ availability: 'https://schema.org/OutOfStock' });
    // Pahalı beden (ADR-0152): tek fiyat değil aralık.
    const item = (id: string, amountMinor: number) => ({
      id,
      size: id,
      color: '',
      price: { amountMinor, currency: 'TRY' as const },
      max: 1,
      left: 1,
    });
    const sized = (...items: ReturnType<typeof item>[]) =>
      listingJsonLd({ ...listing, variants: { axes: [], items, photos: {} } }, [], 'u').offers;
    expect(sized(item('s', 1_250_050), item('m', 1_300_050))).toMatchObject({
      '@type': 'AggregateOffer',
      lowPrice: '12500.50',
      highPrice: '13000.50',
      offerCount: 2,
    });
    expect(sized(item('s', 1_250_050))).toMatchObject({ '@type': 'Offer', price: '12500.50' });
    const free = listingJsonLd({ ...listing, price: null }, [], 'u');
    expect(free).not.toHaveProperty('offers');
    expect(free).not.toHaveProperty('image');
  });

  it('JSON-LD betik bloğunu kapatamaz', () => {
    const text = serializeJsonLd(listingJsonLd(listing, [], 'u'));
    expect(text).not.toContain('</script>');
    expect(text).toContain('\\u003c/script>');
    expect(JSON.parse(text).description).toContain('</script>');
    expect(serializeJsonLd('a\u2028b')).toBe('"a\\u2028b"');
  });
});

describe('Güvenli Öde düğmesi', () => {
  const base = {
    safePayment: true,
    status: 'ACTIVE',
    paymentsEnabled: true,
    listingMarket: 'TR',
    viewerMarket: 'TR',
    isOwner: false,
  };
  it('yalnızca aynı markette, ödeme açıkken ve satıcı olmayana', () => {
    expect(canSafePay(base)).toBe(true);
    expect(canSafePay({ ...base, viewerMarket: 'BG' })).toBe(false);
    expect(canSafePay({ ...base, paymentsEnabled: false })).toBe(false);
    expect(canSafePay({ ...base, safePayment: false })).toBe(false);
    expect(canSafePay({ ...base, status: 'SOLD' })).toBe(false);
    expect(canSafePay({ ...base, isOwner: true })).toBe(false);
  });
});
