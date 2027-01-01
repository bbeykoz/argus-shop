/**
 * Ana sayfada "gösterme" denen ürünler ve markalar (ADR-0150). Yalnızca bu tarayıcının çerezinde
 * durur; arama ve kategori sayfalarını etkilemez, orada kişi ne aradığını kendisi seçer.
 */
export const HIDDEN_COOKIE = 'argus_hidden';
const YEAR = 365 * 24 * 60 * 60;
/** Çerez küçük kalsın: dolunca en eski kayıt düşer. */
export const MAX_HIDDEN_LISTINGS = 60;
export const MAX_HIDDEN_BRANDS = 20;
/** Gizlenen varken rafın boş kalmaması için fazladan istenen ilan. */
export const SPARE_CARDS = 12;

export interface Hidden {
  /** İlan kimliğinin son on iki hanesi. */
  readonly listings: readonly string[];
  readonly brands: readonly string[];
}
export const NOTHING: Hidden = { listings: [], brands: [] };

export interface HideTarget {
  readonly id: string;
  readonly brand?: string | undefined;
}

const shortId = (id: string) => id.slice(-12);
const SHORT_ID = /^[0-9a-f]{12}$/;
const fold = (brand: string) => brand.trim().toLowerCase();

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
};

/** `a1b2….c3d4…~mango,zara`; marka adı adres biçiminde kodlanır. */
export function parseHidden(value: string | undefined): Hidden {
  if (!value) return NOTHING;
  const [listings = '', brands = ''] = value.split('~');
  return {
    listings: listings
      .split('.')
      .filter((id) => SHORT_ID.test(id))
      .slice(-MAX_HIDDEN_LISTINGS),
    brands: brands
      .split(',')
      .map(decode)
      .filter((brand) => brand !== '' && brand.length <= 60)
      .slice(-MAX_HIDDEN_BRANDS),
  };
}

const serialize = ({ listings, brands }: Hidden) =>
  listings.length + brands.length === 0
    ? ''
    : `${listings.join('.')}~${brands.map(encodeURIComponent).join(',')}`;

export function hiddenCookie(hidden: Hidden): string {
  const value = serialize(hidden);
  return `${HIDDEN_COOKIE}=${value}; Path=/; Max-Age=${value ? YEAR : 0}; SameSite=Lax`;
}

/** `document.cookie` içindeki ham değer. */
export const hiddenInCookies = (cookies: string): string =>
  cookies
    .split('; ')
    .find((part) => part.startsWith(`${HIDDEN_COOKIE}=`))
    ?.slice(HIDDEN_COOKIE.length + 1) ?? '';

const add = (list: readonly string[], value: string, max: number) =>
  [...list.filter((item) => item !== value), value].slice(-max);

export const hideListing = (hidden: Hidden, id: string): Hidden => ({
  ...hidden,
  listings: add(hidden.listings, shortId(id), MAX_HIDDEN_LISTINGS),
});
export const hideBrand = (hidden: Hidden, brand: string): Hidden => ({
  ...hidden,
  brands: add(hidden.brands, fold(brand), MAX_HIDDEN_BRANDS),
});
/** İlanı ve markasını yeniden gösterir ("geri al"). */
export const showAgain = (hidden: Hidden, { id, brand }: HideTarget): Hidden => ({
  listings: hidden.listings.filter((item) => item !== shortId(id)),
  brands: brand ? hidden.brands.filter((item) => item !== fold(brand)) : hidden.brands,
});

export const isHidden = (hidden: Hidden, { id, brand }: HideTarget): boolean =>
  hidden.listings.includes(shortId(id)) ||
  (brand !== undefined && hidden.brands.includes(fold(brand)));

/** Gizlenenler çıkarılır, kalanlardan `count` kadarı gösterilir. */
export const visibleCards = <
  T extends { readonly id: string; readonly facts?: { readonly brand?: string } },
>(
  cards: readonly T[],
  hidden: Hidden,
  count = cards.length,
): T[] =>
  cards
    .filter((card) => !isHidden(hidden, { id: card.id, brand: card.facts?.brand }))
    .slice(0, count);
