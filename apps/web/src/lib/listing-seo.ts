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
  listing: Pick<ListingView, 'title' | 'description' | 'price' | 'status' | 'seller' | 'category'>,
  photos: readonly Pick<PhotoView, 'large'>[],
  url: string,
): Record<string, unknown> {
  const offer = listing.price
    ? {
        '@type': 'Offer',
        url,
        price: decimalAmount(listing.price),
        priceCurrency: listing.price.currency,
        availability:
          AVAILABILITY[listing.status as keyof typeof AVAILABILITY] ??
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

/**
 * "Güvenli Öde ile Satın Al" düğmesi: satıcı istemişse, ödeme altyapısı açıksa ve alıcı aynı
 * marketteyse (sınır ötesi satış ileriki faz, CLAUDE.md 6.1). Satıcı kendi ilanında görmez.
 */
export function canSafePay(input: {
  readonly safePayment: boolean;
  readonly status: string;
  readonly paymentsEnabled: boolean;
  readonly listingMarket: string;
  readonly viewerMarket: string;
  readonly isOwner: boolean;
}): boolean {
  return (
    input.safePayment &&
    input.status === 'ACTIVE' &&
    input.paymentsEnabled &&
    input.listingMarket === input.viewerMarket &&
    !input.isOwner
  );
}
