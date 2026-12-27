import type { estypes } from '@elastic/elasticsearch';
import type { PriceComparison, PriceNear, PriceScope } from '@argus/config';
import { attrField, type ListingDocument } from './search-document.js';

/**
 * "Bu fiyat iyi mi?" hesabı (rakip 1, ADR-0118): benzer ilanların sorgusu ve özeti. Sorgu saf
 * veriden kurulur, özet bellekte hesaplanır: satıcı başına sınır arama motorunda uygulanamaz.
 */
export type PricedDocument = Pick<
  ListingDocument,
  'id' | 'categoryId' | 'currency' | 'attrs' | 'placePath' | 'priceMinor' | 'sellerId'
>;
type PeerSource = Pick<ListingDocument, 'priceMinor' | 'sellerId' | 'attrs'>;

/** En yeni bu kadar benzer ilan okunur. */
export const PEER_LIMIT = 200;
const AREA = attrField('area', 'NUMBER')!;

const numberOf = (listing: PricedDocument, key: string): number | null => {
  const value = listing.attrs[attrField(key, 'NUMBER')!];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

function nearFilter(near: PriceNear, value: number): estypes.QueryDslQueryContainer {
  const by = near.ratio ? Math.abs(value) * near.by : near.by;
  return {
    range: { [`attrs.${attrField(near.key, 'NUMBER')}`]: { gte: value - by, lte: value + by } },
  };
}

/** Kapsamın benzer ilan sorgusu; ilanda gereken alan ya da yer yoksa null. */
export function buildPeerQuery(
  listing: PricedDocument,
  scope: PriceScope,
): Omit<estypes.SearchRequest, 'index'> | null {
  const filter: estypes.QueryDslQueryContainer[] = [
    { term: { categoryId: listing.categoryId } },
    { term: { currency: listing.currency } },
    { range: { priceMinor: { gt: 0 } } },
  ];
  for (const key of scope.same) {
    const field = attrField(key, 'SELECT')!;
    const value = listing.attrs[field];
    if (typeof value !== 'string') return null;
    filter.push({ term: { [`attrs.${field}`]: value } });
  }
  for (const near of scope.near) {
    const value = numberOf(listing, near.key);
    if (value === null) return null;
    filter.push(nearFilter(near, value));
  }
  if (scope.place) {
    const place = listing.placePath[scope.place === 'city' ? 0 : 1];
    if (!place) return null;
    filter.push({ term: { placePath: place } });
  }
  return {
    query: { bool: { filter, must_not: [{ term: { id: listing.id } }] } },
    sort: [{ publishedAt: 'desc' }],
    size: PEER_LIMIT,
    _source: ['priceMinor', 'sellerId', `attrs.${AREA}`],
    track_total_hits: false,
  };
}

/** Karşılaştırılan değer (alt birim): toplam fiyat ya da metrekare fiyatı; hesaplanamazsa null. */
export function comparedValue(listing: PeerSource, basis: PriceComparison['basis']): number | null {
  if (!listing.priceMinor || listing.priceMinor <= 0) return null;
  if (basis === 'TOTAL') return listing.priceMinor;
  const area = listing.attrs?.[AREA];
  return typeof area === 'number' && area > 0 ? listing.priceMinor / area : null;
}

/** Benzer ilanların değerleri, küçükten büyüğe; satıcı başına en yeni `maxPerSeller` ilan. */
export function peerValues(
  peers: readonly PeerSource[],
  basis: PriceComparison['basis'],
  maxPerSeller: number,
): number[] {
  const counted = new Map<string, number>();
  return peers
    .flatMap((peer) => {
      const value = comparedValue(peer, basis);
      const seen = counted.get(peer.sellerId) ?? 0;
      if (value === null || seen >= maxPerSeller) return [];
      counted.set(peer.sellerId, seen + 1);
      return [value];
    })
    .sort((a, b) => a - b);
}

/** Sıralı değerlerin yüzdeliği (doğrusal ara değer). */
export function quantile(sorted: readonly number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const low = Math.floor(at);
  const from = sorted[low]!;
  return from + ((sorted[low + 1] ?? from) - from) * (at - low);
}

/** Üç anlamlı basamak: "yaklaşık" tutar kuruşuna kadar yazılmaz. */
export function roundRough(minor: number): number {
  const digits = Math.floor(Math.log10(Math.max(1, minor)));
  const step = 10 ** Math.max(0, digits - 2);
  return Math.round(minor / step) * step;
}
