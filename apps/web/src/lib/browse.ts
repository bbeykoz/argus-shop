import type { Currency, Locale } from '@argus/types';
import { formatAmountInput, parseAmountInput } from '@argus/i18n/client';
import { BROWSE_SORTS, isUuid, type BrowseFilters, type BrowseSort } from './listing-api';

type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Kategori sayfasının adres çubuğundaki filtreler: `?yer=&min=&max=&sirala=` yerine dilden
 * bağımsız kısa adlar (`place`, `min`, `max`, `sort`). Tutarlar kullanıcının yazdığı biçimde
 * (yerel ondalık ayırıcı) okunur, kuruşa çevrilir; geçersiz değer yok sayılır.
 */
export function parseBrowseParams(
  params: SearchParams,
  currency: Currency,
  locale: Locale,
): BrowseFilters & { readonly cursor?: string } {
  const place = first(params.place);
  const cursor = first(params.cursor);
  const sort = first(params.sort);
  const amount = (value: string | undefined) => {
    if (!value) return undefined;
    const minor = parseAmountInput(value, currency, locale);
    return minor === null || minor < 0 ? undefined : minor;
  };
  const priceMin = amount(first(params.min));
  const priceMax = amount(first(params.max));
  return {
    ...(isUuid(place) ? { placeId: place } : {}),
    ...(priceMin !== undefined ? { priceMin } : {}),
    ...(priceMax !== undefined ? { priceMax } : {}),
    ...((BROWSE_SORTS as readonly unknown[]).includes(sort) ? { sort: sort as BrowseSort } : {}),
    ...(isUuid(cursor) ? { cursor } : {}),
  };
}

/** API sorgusu (`/v1/listings?...`). */
export function browseQuery(
  categoryId: string | undefined,
  filters: BrowseFilters & { readonly cursor?: string },
): string {
  const query = new URLSearchParams();
  if (categoryId) query.set('category', categoryId);
  if (filters.placeId) query.set('place', filters.placeId);
  if (filters.priceMin !== undefined) query.set('priceMin', String(filters.priceMin));
  if (filters.priceMax !== undefined) query.set('priceMax', String(filters.priceMax));
  if (filters.sort) query.set('sort', filters.sort);
  if (filters.cursor) query.set('cursor', filters.cursor);
  return query.toString();
}

/** Sayfa adresinin sorgu parçası (kayıtlı aramadan sayfaya dönüş, sonraki sayfa). */
export function browseHref(
  filters: BrowseFilters & { readonly cursor?: string },
  currency: Currency,
  locale: Locale,
): Record<string, string> {
  return {
    ...(filters.placeId ? { place: filters.placeId } : {}),
    ...(filters.priceMin !== undefined
      ? { min: formatAmountInput(filters.priceMin, currency, locale) }
      : {}),
    ...(filters.priceMax !== undefined
      ? { max: formatAmountInput(filters.priceMax, currency, locale) }
      : {}),
    ...(filters.sort ? { sort: filters.sort } : {}),
    ...(filters.cursor ? { cursor: filters.cursor } : {}),
  };
}
