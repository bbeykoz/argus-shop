import { withAttribute } from './active-filters';
import type { CategoryNode, SearchResult } from './listing-api';
import type { FilterAttribute, SearchState, Sort } from './search-url';

/** Oyunun alan anahtarı (dijital kökün ortak listesi; giydirme e1). */
export const GAME = 'game';
const SERVER = 'gameServer';
const DELIVERY = 'deliveryType';
const INSTANT = 'instant';
const ACCOUNT_TYPES: readonly string[] = ['digital.gameAccount', 'digital.randomAccounts'];
/** Süzgeç çiplerinde bir alandan en çok bu kadar değer. */
const MAX_CHIPS = 10;

/** Son dijital teslimler (`GET /v1/digital/recent-deliveries`). */
export interface RecentDelivery {
  readonly game: string | null;
  readonly category: string;
  readonly seconds: number;
  readonly deliveredAt: string;
}

export type DeliveryUnit = 'seconds' | 'minutes' | 'hours' | 'days';

/** Teslim süresi okunur birimle: 90 saniyeye, 90 dakikaya ve 48 saate kadar alt birim. */
export function deliveryParts(seconds: number): { unit: DeliveryUnit; value: number } {
  if (seconds < 90) return { unit: 'seconds', value: Math.max(1, Math.round(seconds)) };
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return { unit: 'minutes', value: minutes };
  const hours = Math.round(seconds / 3600);
  if (hours < 48) return { unit: 'hours', value: hours };
  return { unit: 'days', value: Math.round(seconds / 86_400) };
}

/**
 * Oyun sayfası (giydirme e2, ADR-0107): dijital bölümde yolda tek oyun yazılıysa oyunun değeri.
 * Aynı adlı alt kategori yolda önce geldiği için burada hiç oyun olmaz.
 */
export function gameInPath(
  chain: readonly FilterAttribute[],
  labels: readonly string[],
  state: SearchState,
): string | null {
  if (chain[0]?.key !== GAME || labels.length === 0) return null;
  return state.attributes[GAME]?.values?.[0] ?? null;
}

export interface TypeTile {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly slug: string;
  readonly count: number;
}

/**
 * Oyunun tür karoları: ilanı olan türler, ağaç sırasıyla. Hesap satışı yasak oyunda (market
 * ayarı) hesap türleri hiç gösterilmez. Açık olan tür ilanı kalmasa da durur.
 */
export function typeTiles(
  root: Pick<CategoryNode, 'children'>,
  counts: ReadonlyMap<string, number>,
  options: { readonly accountsBanned: boolean; readonly activeId: string },
): TypeTile[] {
  return root.children.flatMap(({ id, key, name, slug }) => {
    const count = counts.get(id) ?? 0;
    if (options.accountsBanned && ACCOUNT_TYPES.includes(key)) return [];
    return count > 0 || id === options.activeId ? [{ id, key, name, slug, count }] : [];
  });
}

export interface GameChip {
  readonly id: string;
  /** `flag`: çevirisi arayüzde; `option`: adı katalogdan. */
  readonly kind: 'flag' | 'option';
  readonly label: string;
  readonly count: number | null;
  readonly active: boolean;
  readonly next: SearchState;
}

/** Anında teslim süzgeci açık/kapalı. */
export function toggleInstant(
  state: SearchState,
  attributes: readonly FilterAttribute[],
): SearchState {
  const active = state.attributes[DELIVERY]?.values?.includes(INSTANT) ?? false;
  return withAttribute(state, attributes, DELIVERY, active ? {} : { values: [INSTANT] });
}

/**
 * Hızlı süzgeçler: anında teslim, güvenli ödeme, mağaza; ardından türün kendi alanı (PvP
 * sunucusu, hesap türü…) ilan sayılarıyla. Her çip bağlantıdır, diğer süzgeçler kalır.
 */
export function gameChips(
  state: SearchState,
  attributes: readonly FilterAttribute[],
  facets: SearchResult['facets'] | null,
): GameChip[] {
  const { page: _page, ...first } = state;
  const chips: GameChip[] = [];
  if (attributes.some((a) => a.key === DELIVERY)) {
    chips.push({
      id: INSTANT,
      kind: 'flag',
      label: INSTANT,
      count: null,
      active: state.attributes[DELIVERY]?.values?.includes(INSTANT) ?? false,
      next: toggleInstant(state, attributes),
    });
  }
  for (const flag of ['safePay', 'store'] as const) {
    const { [flag]: on, ...without } = first;
    chips.push({
      id: flag,
      kind: 'flag',
      label: flag,
      count: null,
      active: on === true,
      next: on ? without : { ...first, [flag]: true },
    });
  }
  const own = (facets?.attributes ?? [])
    .flatMap((facet) =>
      'buckets' in facet &&
      facet.type !== 'BOOLEAN' &&
      facet.key !== GAME &&
      facet.key !== DELIVERY &&
      facet.buckets.length > 0
        ? [facet]
        : [],
    )
    // PvP sunucusu türün diğer alanlarından önce gelir.
    .toSorted((a, b) => Number(b.key === SERVER) - Number(a.key === SERVER))[0];
  if (own) {
    const selected = state.attributes[own.key]?.values ?? [];
    for (const bucket of own.buckets.slice(0, MAX_CHIPS)) {
      const active = selected.includes(bucket.value);
      chips.push({
        id: `${own.key}:${bucket.value}`,
        kind: 'option',
        label: bucket.label ?? bucket.value,
        count: bucket.count,
        active,
        next: withAttribute(state, attributes, own.key, active ? {} : { values: [bucket.value] }),
      });
    }
  }
  return chips;
}

/** Sıralama bağlantıları; varsayılan sıra adrese yazılmaz. */
export function gameSorts(
  state: SearchState,
): { readonly sort: Sort; readonly active: boolean; readonly next: SearchState }[] {
  const { page: _page, sort: _sort, ...first } = state;
  const sorts: Sort[] = [
    ...(state.q ? (['recommended'] as const) : []),
    'newest',
    'priceAsc',
    'priceDesc',
  ];
  const current = state.sort && sorts.includes(state.sort) ? state.sort : sorts[0]!;
  return sorts.map((sort) => ({
    sort,
    active: sort === current,
    next: sort === sorts[0] ? first : { ...first, sort },
  }));
}
