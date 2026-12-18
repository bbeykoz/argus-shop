import { localizedUrl } from '@argus/config';
import {
  LEGAL_SLUGS,
  listingSlugParam,
  type LegalDocumentType,
  type Locale,
  type Market,
} from '@argus/types';

/**
 * Derleme anında gömülen ortam değişkenleri. Expo yalnızca `process.env.EXPO_PUBLIC_*`
 * erişimlerini açıkça yazıldığında gömer; bu yüzden her biri tek tek okunur.
 * Android emülatöründe yerel API için `http://10.0.2.2:4000` kullanılır (README).
 */
export interface MobileEnv {
  readonly apiUrl: string;
  readonly siteUrls: Readonly<Record<Market, string>>;
}

export interface RawMobileEnv {
  readonly apiUrl?: string | undefined;
  readonly siteUrlTr?: string | undefined;
  readonly siteUrlBg?: string | undefined;
}

const trimSlash = (value: string) => value.replace(/\/+$/, '');

export function parseEnv(raw: RawMobileEnv): MobileEnv {
  return {
    apiUrl: trimSlash(raw.apiUrl || 'http://localhost:4000'),
    siteUrls: {
      TR: trimSlash(raw.siteUrlTr || 'http://tr.localhost:3000'),
      BG: trimSlash(raw.siteUrlBg || 'http://bg.localhost:3000'),
    },
  };
}

export const env: MobileEnv = parseEnv({
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  siteUrlTr: process.env.EXPO_PUBLIC_SITE_URL_TR,
  siteUrlBg: process.env.EXPO_PUBLIC_SITE_URL_BG,
});

/** Sitedeki yasal metnin adresi (uygulama içi tarayıcıda açılır). */
export function legalUrl(
  source: MobileEnv,
  market: Market,
  locale: Locale,
  type: LegalDocumentType,
): string {
  return localizedUrl(source.siteUrls[market], locale, 'legalDocument', undefined, {
    slug: LEGAL_SLUGS[type],
  });
}

/** İlanın sitedeki adresi (paylaş ve "Sitede aç"). */
export function listingUrl(
  source: MobileEnv,
  market: Market,
  locale: Locale,
  listing: { readonly id: string; readonly slug: string },
): string {
  return localizedUrl(source.siteUrls[market], locale, 'listing', undefined, {
    slug: listingSlugParam(listing.slug, listing.id),
  });
}
