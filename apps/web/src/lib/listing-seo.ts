import { decimalAmount, LOCALES, type Locale } from '@argus/types';
import type { ListingView, PhotoView } from './listing-api';

/** Arama sonucu açıklaması: tek satır, en fazla `max` karakter, kelime sınırında. */
export function metaDescription(text: string, max = 160): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * hreflang bağlantıları: her dil ve `x-default` (marketin varsayılan dili). `path` dile göre
 * çevrilmiş yolu verir (dil öneki dahil).
 */
export function alternateLanguages(
  baseUrl: string,
  defaultLocale: Locale,
  path: (locale: Locale) => string | null,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const locale of LOCALES) {
    const value = path(locale);
    if (value) result[locale] = `${baseUrl}${value}`;
  }
  const fallback = result[defaultLocale];
  if (fallback) result['x-default'] = fallback;
  return result;
}

const AVAILABILITY = {
  ACTIVE: 'https://schema.org/InStock',
  SOLD: 'https://schema.org/SoldOut',
} as const;

/**
 * schema.org Product + Offer (arama motorları). Fiyatsız ilanda teklif yoktur. Satıcı adı
 * profildeki görünen addır (kişisel veri değil, kullanıcının herkese açık seçimi).
 */
export function listingJsonLd(
  listing: Pick<ListingView, 'title' | 'description' | 'price' | 'status' | 'seller' | 'category'> &
    Partial<Pick<ListingView, 'stock' | 'awayUntil' | 'variants'>>,
  photos: readonly Pick<PhotoView, 'large'>[],
  url: string,
): Record<string, unknown> {
  const prices = (listing.variants?.items ?? []).flatMap(({ price }) => price?.amountMinor ?? []);
  const top = Math.max(listing.price?.amountMinor ?? 0, ...prices);
  const offer = listing.price
    ? {
        // Bedenlerin fiyatı farklıysa arama motoruna aralık verilir (ADR-0152).
        ...(top > listing.price.amountMinor
          ? {
              '@type': 'AggregateOffer',
              lowPrice: decimalAmount(listing.price),
              highPrice: decimalAmount({ ...listing.price, amountMinor: top }),
              offerCount: prices.length,
            }
          : { '@type': 'Offer', price: decimalAmount(listing.price) }),
        url,
        priceCurrency: listing.price.currency,
        // Stoğu biten ürün ve tatildeki satıcının ilanı yayında kalır ama satılmaz.
        availability:
          (listing.stock?.max === 0 || listing.awayUntil
            ? undefined
            : AVAILABILITY[listing.status as keyof typeof AVAILABILITY]) ??
          'https://schema.org/OutOfStock',
        seller: { '@type': 'Person', name: listing.seller.displayName },
      }
    : undefined;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: listing.title,
    description: metaDescription(listing.description, 500),
    url,
    category: listing.category.path.map((c) => c.name).join(' > '),
    ...(photos.length > 0 ? { image: photos.slice(0, 5).map((p) => p.large) } : {}),
    ...(offer ? { offers: offer } : {}),
  };
}

/**
 * `<script type="application/ld+json">` içeriği: `<` kaçışlanır; ilan metnindeki
 * `</script>` etiketi bloğu kapatamaz (XSS).
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export { canSafePay } from '@argus/types';
